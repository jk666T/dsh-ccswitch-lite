/**
 * dsh-ccswitch-lite — host half.
 *
 * Reads the CC Switch SQLite database (read-only), translates each configured
 * provider into an llm-pi-ai provider profile, stores each key through the
 * harness credential service (the same store the web Models page writes, a
 * credential ref name like `DHSH_CCSWITCH_KEY_CCS_*`) with a live
 * `process.env` copy for spawned children, and merges the profiles into the
 * `llm-pi-ai` settings namespace. The official llm-pi-ai adapter reacts to
 * that settings write on its own: it rebuilds the provider routes,
 * re-registers adapters, and updates the configurable-provider directory —
 * no wire protocol is implemented here.
 *
 * Two runtime generations are supported side by side: the rc.1 desktop
 * runtime exposes the settings-file API (`settings.get`/`register`,
 * persisted into `$DSH_HOME/settings.yaml`), while rc.2 replaced it with
 * SettingsForms (`settings.describe()`, persisted into the profile's
 * `cordis.patch.yml`). The plugin probes for `settings.get` at apply time
 * and picks the matching wait/read helpers — the write shape,
 * `settings.mutate(NS, ops)`, is the same in both.
 *
 * A watcher on the database directory re-syncs on change (debounced), so
 * switching providers inside CC Switch reaches the next DSH request without a
 * restart.
 */
import { existsSync } from "node:fs";
import { watch as fsWatch, watchFile as fsWatchFile, unwatchFile as fsUnwatchFile } from "node:fs";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { homedir } from "node:os";

const name = "dsh-ccswitch-lite";
const inject = ["llm", "settings"];

/** Settings namespace the official pi-ai adapter manages. */
const NS = "llm-pi-ai";
/** Prefix for credential refs (and env var names) that carry translated keys. */
const KEY_PREFIX = "DHSH_CCSWITCH_KEY_";
/** Prefix for provider route slugs this plugin owns (easy to identify/clean). */
const SLUG_PREFIX = "ccs-";

/** How long to wait for the llm-pi-ai settings namespace to register. */
const NS_AVAILABILITY_TIMEOUT_MS = 10_000;
/** Debounce between database-change-triggered re-syncs. */
const SYNC_DEBOUNCE_MS = 500;

/** @returns a lowercase hyphenated slug, empty when nothing useful remains. */
function slugify(raw) {
	return String(raw).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/**
 * The credential-ref (and env-var) name for a provider slug. The harness
 * credential grammar allows only letter/digit/underscore, so hyphens map to
 * underscores: `ccs-siliconflow-en-copy` → `DHSH_CCSWITCH_KEY_CCS_SILICONFLOW_EN_COPY`.
 */
function refForSlug(slug) {
	return KEY_PREFIX + slug.toUpperCase().replace(/-/g, "_");
}

/** Store a value in the harness credential service when it is mounted; never throws. */
async function safeSetCredential(credentials, ref, value, logger, tag) {
	if (credentials === void 0) return;
	try {
		await credentials.set(ref, value);
	} catch (error) {
		logger.warn(`${tag} storing credential ${ref} refused: ${error && error.message}`);
	}
}

/** Clear a value from the harness credential service when it is mounted; never throws. */
async function safeUnsetCredential(credentials, ref, logger, tag) {
	if (credentials === void 0) return;
	try {
		await credentials.unset(ref);
	} catch (error) {
		logger.warn(`${tag} clearing credential ${ref} refused: ${error && error.message}`);
	}
}

/** Locate the directory that holds `cc-switch.db`, or `undefined`. */
function locateDatabaseDir() {
	const home = homedir();
	const candidates = [
		process.env.CC_SWITCH_HOME,
		process.env.CC_SWITCH_DIR,
		join(home, ".cc-switch")
	];
	if (process.env.APPDATA) candidates.push(join(process.env.APPDATA, "cc-switch"));
	if (process.platform === "darwin") {
		candidates.push(join(home, "Library", "Application Support", "cc-switch"));
		candidates.push(join(home, "Library", "Application Support", "com.ccswitch.app"));
	}
	if (process.platform === "linux") {
		candidates.push(join(home, ".local", "share", "cc-switch"));
		candidates.push(join(home, ".config", "cc-switch"));
	}
	for (const candidate of candidates) {
		if (typeof candidate !== "string" || candidate.length === 0) continue;
		if (existsSync(join(candidate, "cc-switch.db"))) return candidate;
	}
	return undefined;
}

/** JSON-parse with a defensive default; CC Switch column data is untyped. */
function safeParse(raw) {
	if (raw == null) return {};
	if (typeof raw !== "string") return raw && typeof raw === "object" ? raw : {};
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}

/** Inline script used by the spawn fallback; prints provider JSON on stdout. */
const DB_READ_SCRIPT = `
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync(process.argv[1], { readOnly: true });
const providers = db.prepare("SELECT id, name, settings_config, meta, is_current FROM providers WHERE app_type = 'claude'").all();
const endpoints = db.prepare("SELECT provider_id, url FROM provider_endpoints WHERE app_type = 'claude'").all();
db.close();
console.log(JSON.stringify({ providers, endpoints }));
`;

/**
 * Read the `claude` provider rows and their endpoints.
 * Prefers in-process `node:sqlite`; falls back to spawning the system `node`
 * (which has `node:sqlite`) when the Electron runtime lacks the module.
 * @returns `{ rows, endpoints }` where `endpoints` maps provider_id -> urls[].
 */
async function readClaudeProviders(dbPath) {
	// Prefer in-process `node:sqlite`. The static import is deliberately avoided:
	// Electron runtimes older than Node 22.5 do not ship the module, and a static
	// import would take the whole host plugin down, not just this read.
	let DatabaseSync;
	try {
		({ DatabaseSync } = await import("node:sqlite"));
	} catch {
		DatabaseSync = undefined;
	}
	if (DatabaseSync !== void 0) {
		try {
			const db = new DatabaseSync(dbPath, { readOnly: true });
			try {
				const rows = db.prepare("SELECT id, name, settings_config, meta, is_current FROM providers WHERE app_type = 'claude'").all();
				const endpoints = db.prepare("SELECT provider_id, url FROM provider_endpoints WHERE app_type = 'claude'").all();
				return { rows, endpoints };
			} finally {
				db.close();
			}
		} catch (error) {
			process.emitWarning("dsh-ccswitch-lite: in-process sqlite read failed; falling back to system node", { code: "ccswitch-lite-sqlite" });
			// fall through to spawn
		}
	}
	const result = await new Promise((resolve, reject) => {
		execFile("node", ["-e", DB_READ_SCRIPT, dbPath], { windowsHide: true, timeout: 15_000 }, (error, stdout) => {
			if (error) return reject(error);
			try {
				resolve(JSON.parse(stdout));
			} catch (parseError) {
				reject(parseError);
			}
		});
	});
	return { rows: result.providers ?? [], endpoints: result.endpoints ?? [] };
}

/**
 * Sniff the protocol from a base URL when `meta.apiFormat` is missing.
 * @returns "openai-completions", "anthropic-messages", or undefined.
 */
function sniffApi(baseURL) {
	if (/\/anthropic([/?#]|$)/.test(baseURL)) return "anthropic-messages";
	if (/\/chat\/completions\/?$|\/v1\/?$|\/responses/.test(baseURL)) return "openai-completions";
	return undefined;
}

/** Extract a non-empty key from the provider env, honoring meta.apiKeyField. */
function pickKey(env, meta) {
	const field = meta.apiKeyField;
	if (typeof field === "string" && typeof env[field] === "string" && env[field].trim().length > 0) {
		return env[field].trim();
	}
	for (const candidate of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"]) {
		const value = env[candidate];
		if (typeof value === "string" && value.trim().length > 0) return value.trim();
	}
	return undefined;
}

/** Collect model ids from `*_MODEL` env vars (excluding `*_MODEL_NAME`). */
function collectModels(env) {
	const seen = new Set();
	const models = [];
	for (const [key, raw] of Object.entries(env)) {
		if (!/_MODEL$/.test(key) || /_NAME$/.test(key)) continue;
		const id = typeof raw === "string" ? raw.trim() : undefined;
		if (!id || seen.has(id)) continue;
		seen.add(id);
		models.push({ id, name: id });
	}
	return models;
}

/**
 * Translate one CC Switch provider row into an llm-pi-ai profile,
 * or `undefined` when it is not serviceable.
 */
function translateProvider(row, urls) {
	const env = safeParse(row.settings_config).env ?? {};
	const meta = safeParse(row.meta);
	let baseURL = typeof env.ANTHROPIC_BASE_URL === "string" ? env.ANTHROPIC_BASE_URL.trim() : undefined;
	if (!baseURL && urls.length > 0) baseURL = urls[0];
	if (!baseURL) return undefined;

	const api = (meta.apiFormat ?? sniffApi(baseURL));
	let apiName;
	if (api === "openai_chat" || api === "openai-completions") apiName = "openai-completions";
	else if (api === "anthropic" || api === "anthropic-messages") apiName = "anthropic-messages";
	else return undefined;
	apiName = apiName;

	const key = pickKey(env, meta);
	if (!key) return undefined;

	if (apiName === "openai-completions") {
		baseURL = String(baseURL).replace(/\/chat\/completions\/?$/, "");
		try {
			const parsed = new URL(baseURL);
			if (parsed.pathname === "" || parsed.pathname === "/") baseURL = baseURL.replace(/\/+$/, "") + "/v1";
		} catch {
			/* keep unparsed url */
		}
	}

	const models = collectModels(env);
	if (models.length === 0) return undefined;

	return {
		displayName: String(row.name ?? row.id),
		api: apiName,
		baseURL,
		models,
		key
	};
}

/** Build the merge/unset op list for `settings.mutate`. */
function buildOps(owned, profiles) {
	const ops = [];
	for (const [slug, profile] of Object.entries(profiles)) {
		ops.push({ op: "set", path: ["providers", slug], value: profile });
	}
	for (const slug of owned) {
		if (!(slug in profiles)) ops.push({ op: "unset", path: ["providers", slug] });
	}
	return ops;
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * rc.1 (settings-file): wait until the `llm-pi-ai` namespace registers.
 * `settings.get(NS)` returns undefined until the official adapter installs
 * its settings section, and the plugin must not write before it exists.
 */
async function waitForNamespaceLegacy(settings, logger, tag) {
	const deadline = Date.now() + NS_AVAILABILITY_TIMEOUT_MS;
	while (settings.get(NS) === undefined) {
		if (Date.now() > deadline) {
			logger.warn(`${tag} llm-pi-ai settings never became available; skipping provider write`);
			throw new Error("llm-pi-ai settings namespace unavailable");
		}
		await delay(250);
	}
}

/**
 * rc.2 (SettingsForms): wait until `llm-pi-ai` shows up as a form
 * descriptor. The adapter's profile entry must be active for `describe()`
 * to include it, and its providers node is volatile, so the descriptor's
 * `value.providers` is the live provider record.
 */
async function waitForNamespaceForms(settings, logger, tag) {
	const deadline = Date.now() + NS_AVAILABILITY_TIMEOUT_MS;
	while (describeNamespaceForms(settings) === undefined) {
		if (Date.now() > deadline) {
			logger.warn(`${tag} llm-pi-ai settings form never became available; skipping provider write`);
			throw new Error("llm-pi-ai settings form unavailable");
		}
		await delay(250);
	}
}

/** rc.2: the live `llm-pi-ai` form descriptor, or undefined. */
function describeNamespaceForms(settings) {
	try {
		return typeof settings.describe === "function"
			? settings.describe().find((descriptor) => descriptor.ns === NS)
			: undefined;
	} catch {
		return undefined;
	}
}

/** rc.2: the live providers record from the `llm-pi-ai` form. */
function readProvidersForms(settings) {
	const value = describeNamespaceForms(settings)?.value;
	return value && typeof value === "object" ? value.providers : undefined;
}

function apply(ctx) {
	const settings = ctx.settings;
	const logger = ctx.logger;
	const tag = `[${name}]`;

	/** Slugs this plugin has pushed into settings this session. */
	let owned = new Set();
	/** Credential refs this plugin has stored this session. */
	let ownedRefs = new Set();
	/** Whether a re-sync is already queued (debounce). */
	let syncQueued = false;
	/** Set once the watcher fallbacks are installed, to dispose on teardown. */
	const activeWatchers = [];

	async function sync() {
		const dir = locateDatabaseDir();
		if (!dir) {
			logger.warn(`${tag} cc-switch.db not found; checked CC_SWITCH_HOME/CC_SWITCH_DIR, ~/.cc-switch and per-platform dirs`);
			return;
		}
		let data;
		try {
			data = await readClaudeProviders(join(dir, "cc-switch.db"));
		} catch (error) {
			logger.warn(`${tag} reading cc-switch.db failed: ${error && error.message}`);
			return;
		}
		const endpointsByProvider = {};
		for (const endpoint of data.endpoints) {
			(endpointsByProvider[endpoint.provider_id] ??= []).push(endpoint.url);
		}
		// Current provider first, then the rest as configured.
		const rows = [...data.rows].sort((a, b) => (b.is_current ? 1 : 0) - (a.is_current ? 1 : 0));
		const credentials = ctx.get("credentials");
		const profiles = {};
		const used = new Set();
		let serial = 0;
		for (const row of rows) {
			const translated = translateProvider(row, endpointsByProvider[row.id] ?? []);
			if (!translated) continue;
			let slug = SLUG_PREFIX + slugify(translated.displayName);
			if (used.has(slug)) {
				serial += 1;
				slug = `${slug}-${serial}`;
			}
			used.add(slug);
			const envName = refForSlug(slug);
			process.env[envName] = translated.key;
			await safeSetCredential(credentials, envName, translated.key, logger, tag);
			profiles[slug] = {
				displayName: translated.displayName,
				api: translated.api,
				baseURL: translated.baseURL,
				models: translated.models,
				apiKeyEnv: envName
			};
		}
		// Drop credentials this session stored but this sync no longer produces.
		const newRefs = new Set(Object.keys(profiles).map(refForSlug));
		for (const envName of ownedRefs) {
			if (newRefs.has(envName)) continue;
			await safeUnsetCredential(credentials, envName, logger, tag);
			delete process.env[envName];
		}
		const ops = buildOps(owned, profiles);
		owned = new Set(Object.keys(profiles));
		ownedRefs = newRefs;
		if (ops.length === 0) return;
		await writeOps(ops, owned);
	}

	async function writeOps(ops, newSlugs) {
		// rc.1 settings-file exposes get/register; rc.2 SettingsForms does not.
		// The write shape (mutate(NS, ops)) is identical in both.
		const legacyTrack = typeof settings.get === "function";
		if (legacyTrack) await waitForNamespaceLegacy(settings, logger, tag);
		else await waitForNamespaceForms(settings, logger, tag);
		// Stale `ccs-*` providers left behind by an earlier session are not in
		// `newSlugs`; drop their settings entries and store their credentials out
		// too, so a CC Switch provider that was removed while DSH was closed
		// leaves nothing behind.
		const currentProviders = (legacyTrack ? settings.get(NS)?.providers : readProvidersForms(settings)) ?? {};
		if (currentProviders && typeof currentProviders === "object") {
			const credentials = ctx.get("credentials");
			for (const slug of Object.keys(currentProviders)) {
				if (!slug.startsWith(SLUG_PREFIX) || (newSlugs && newSlugs.has(slug))) continue;
				const envName = refForSlug(slug);
				await safeUnsetCredential(credentials, envName, logger, tag);
				delete process.env[envName];
				ops.push({ op: "unset", path: ["providers", slug] });
			}
		}
		try {
			await settings.mutate(NS, ops);
			logger.info(`${tag} synced ${ops.filter((op) => op.op === "set").length} providers into ${NS}`);
		} catch (error) {
			logger.warn(`${tag} llm-pi-ai settings write refused: ${error && error.message}`);
		}
	}

	function scheduleSync() {
		if (syncQueued) return;
		syncQueued = true;
		setTimeout(() => {
			syncQueued = false;
			sync().catch((error) => logger.warn(`${tag} resync failed: ${error && error.message}`));
		}, SYNC_DEBOUNCE_MS);
	}

	ctx.effect(() => {
		sync().catch((error) => logger.warn(`${tag} initial sync failed: ${error && error.message}`));
		const dir = locateDatabaseDir();
		if (!dir) return;
		const dbPath = join(dir, "cc-switch.db");
		let watcherInstalled = false;
		try {
			const watcher = fsWatch(dir, { persistent: false }, (eventType, changed) => {
				const name = Buffer.isBuffer(changed) ? changed.toString("utf8") : changed;
				if (name === void 0 || name === "cc-switch.db" || name.endsWith(".db")) scheduleSync();
			});
			watcher.on("error", () => {});
			activeWatchers.push(() => watcher.close());
			watcherInstalled = true;
		} catch {
			/* fall through to watchFile */
		}
		if (!watcherInstalled) {
			try {
				const listener = () => scheduleSync();
				fsWatchFile(dbPath, { interval: 1500 }, listener);
				activeWatchers.push(() => fsUnwatchFile(dbPath, listener));
			} catch {
				logger.warn(`${tag} no db watcher available; re-sync on CC Switch change will be manual (restart DSH)`);
			}
		}
		return () => {
			for (const dispose of activeWatchers) {
				try { dispose(); } catch { /* best-effort teardown */ }
			}
			activeWatchers.length = 0;
			// Tear-down cleanup: drop the credentials this session injected. A
			// fresh apply re-syncs them immediately; not clearing them would only
			// orphan secrets in the credential store when the plugin is removed.
			const credentials = ctx.get("credentials");
			for (const envName of ownedRefs) {
				if (credentials !== void 0) {
					try { credentials.unset(envName); } catch { /* best-effort teardown */ }
				}
				delete process.env[envName];
			}
			ownedRefs = new Set();
		};
	});
}

export { apply, inject, name };