/**
 * dsh-ccswitch-lite — browser half.
 *
 * Replaces the default model-choice slot with a searchable variant sharing the
 * same `modelDirectories` data source (and therefore the same providers,
 * including the ones the host half imported from CC Switch). Registered at a
 * lower priority than the stock picker — and than `reasoning-slider`, when the
 * two are installed together — so the search-first picker always wins.
 */
window.__ModuleLoader__.load({
	id: "dsh-ccswitch-lite",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		const React = require("react");

		// Package-owned stylesheet, mirroring the shipped client-bundle pattern.
		if (typeof document !== "undefined" && document.querySelector('style[data-plugin-css="dsh-ccswitch-lite"]') === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-ccswitch-lite";
			tag.dataset.pluginCss = "dsh-ccswitch-lite";
			tag.textContent = `
      .ccs-root { min-width: 0; position: relative; }
      .ccs-trigger { min-width: 0; max-width: 220px; height: 28px; color: var(--dsw-alias-label-secondary); cursor: pointer; background: 0 0; border: none; border-radius: 24px; outline: none; align-items: center; gap: 4px; padding: 0 4px 0 8px; font-size: 13px; font-weight: 500; line-height: 20px; display: flex; }
      .ccs-trigger:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
      .ccs-trigger:focus-visible { box-shadow: 0 0 0 2px var(--dsw-alias-border-l3); }
      .ccs-trigger:disabled { color: var(--dsw-alias-label-dimmed); cursor: default; }
      .ccs-triggerLabel { text-overflow: ellipsis; white-space: nowrap; min-width: 0; overflow: hidden; flex: 1; }
      .ccs-chevron { color: var(--dsw-alias-label-caption); flex: none; transition: transform .12s; }
      .ccs-chevronOpen { transform: rotate(180deg); }
      .ccs-menu { z-index: 20; border: 1px solid var(--dsw-alias-border-inverted); background: var(--dsw-specific-menu); width: min(260px, 100vw - 32px); max-height: min(460px, 100vh - 96px); box-shadow: var(--dsw-shadow-lv3); color: var(--dsw-alias-label-primary); border-radius: 12px; flex-direction: column; padding: 4px; display: flex; position: absolute; bottom: calc(100% + 8px); right: -30px; overflow: hidden; }
      .ccs-searchPad { padding: 2px 4px 8px; flex: none; }
      .ccs-search { width: 100%; height: 28px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; outline: none; padding: 0 9px; font-size: 13px; line-height: 20px; box-sizing: border-box; }
      .ccs-search:focus { border-color: var(--dsw-alias-border-l3); }
      .ccs-search::placeholder { color: var(--dsw-alias-label-tertiary); }
      .ccs-status, .ccs-empty { color: var(--dsw-alias-label-tertiary); padding: 10px; font-size: 13px; line-height: 20px; }
      .ccs-error { background: var(--dsw-alias-interactive-bg-hover-danger); color: var(--dsw-alias-state-error-primary); border-radius: 8px; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 4px; padding: 7px 8px; font-size: 12px; line-height: 18px; display: flex; }
      .ccs-retry { color: inherit; font: inherit; cursor: pointer; background: 0 0; border: none; flex: none; padding: 0; font-weight: 600; }
      .ccs-groups { min-height: 0; max-height: 200px; overflow-y: auto; }
      .ccs-group + .ccs-group { margin-top: 4px; }
      .ccs-groupTitle { z-index: 1; background: var(--dsw-specific-menu); color: var(--dsw-alias-label-tertiary); padding: 5px 8px 3px; font-size: 12px; font-weight: 500; line-height: 18px; position: sticky; top: 0; }
      .ccs-option { width: 100%; min-height: 38px; color: inherit; text-align: left; cursor: pointer; background: 0 0; border: none; border-radius: 10px; outline: none; align-items: center; gap: 8px; padding: 6px 8px; display: flex; }
      .ccs-option:hover:not(:disabled), .ccs-option:focus-visible { background: var(--dsw-alias-interactive-bg-hover); }
      .ccs-option:disabled { color: var(--dsw-alias-label-dimmed); cursor: default; }
      .ccs-optionCopy { flex-direction: column; flex: 1; min-width: 0; display: flex; }
      .ccs-modelName { color: inherit; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 500; line-height: 20px; overflow: hidden; }
      .ccs-description { color: var(--dsw-alias-label-tertiary); text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 18px; overflow: hidden; }
      .ccs-check { color: var(--dsw-alias-label-primary); flex: 0 0 18px; place-items: center; display: grid; }
    `;
			document.head.appendChild(tag);
		}

		const I18N = {
			zh: {
				model: "选择模型",
				search: "搜索模型…",
				loading: "正在刷新模型列表…",
				retry: "重试",
				failed: "模型操作失败：",
				empty: "没有可用的模型。",
				noMatch: "没有匹配的模型。"
			},
			en: {
				model: "Choose model",
				search: "Search models…",
				loading: "Refreshing models…",
				retry: "Retry",
				failed: "Model operation failed: ",
				empty: "No models available.",
				noMatch: "No matching models."
			}
		};
		const isZh = typeof navigator !== "undefined" && /^zh\b/i.test(navigator.language || "");
		const i18n = isZh ? I18N.zh : I18N.en;

		const chevron = React.createElement("svg", { className: "ccs-chevron", viewBox: "0 0 24 24", width: 14, height: 14, fill: "none", stroke: "currentColor", strokeWidth: 2.5, strokeLinecap: "round", strokeLinejoin: "round" }, React.createElement("path", { d: "M6 9l6 6 6-6" }));
		const checkIcon = React.createElement("svg", { viewBox: "0 0 24 24", width: 16, height: 16, fill: "none", stroke: "currentColor", strokeWidth: 2.5, strokeLinecap: "round", strokeLinejoin: "round" }, React.createElement("path", { d: "M20 6L9 17l-5-5" }));

		function apply(ctx) {
			const slots = ctx.get("slots");
			if (slots === undefined) return;
			const modelDirectories = ctx.get("modelDirectories") ?? ctx.get("models");
			if (modelDirectories === undefined) return;
			const sessions = ctx.get("sessions");
			slots.inject("conversation.input.model", () => slots.register(
				{ name: "conversation.input.model", priority: -2 },
				(props) => {
					const sessionId = props.sessionId;
					const available = sessions === undefined || sessions.subagentAddress === undefined ? true : sessions.subagentAddress(sessionId) === undefined;
					const directory = modelDirectories.directoryFor(sessionId);
					const [state, setState] = React.useState(() => directory.store.getSnapshot());
					React.useEffect(() => directory.store.subscribe(() => setState(directory.store.getSnapshot())), []);
					const [open, setOpen] = React.useState(false);
					const [query, setQuery] = React.useState("");
					const rootRef = React.useRef(null);
					const triggerRef = React.useRef(null);
					const searchRef = React.useRef(null);
					const reload = () => { directory.load(); };
					React.useEffect(() => { if (available) reload(); }, [available]);
					React.useEffect(() => {
						const stop = ctx.on("connection/reset", () => {
							if (typeof directory.resetConnected === "function") directory.resetConnected();
							reload();
						});
						return stop;
					}, []);
					React.useEffect(() => {
						if (!open) return;
						const closeOutside = (event) => { if (!rootRef.current || !rootRef.current.contains(event.target)) setOpen(false); };
						document.addEventListener("mousedown", closeOutside);
						return () => document.removeEventListener("mousedown", closeOutside);
					}, [open]);
					React.useEffect(() => {
						if (open && searchRef.current) searchRef.current.focus();
					}, [open]);
					const busy = state.status === "selecting";
					const show = () => { setOpen(true); reload(); };
					const close = (restoreFocus) => {
						setOpen(false);
						if (restoreFocus) queueMicrotask(() => { if (triggerRef.current) triggerRef.current.focus(); });
					};
					const onRootKeyDown = (e) => {
						if (e.key === "Escape" && open) {
							e.preventDefault();
							close(true);
						}
					};
					const onRootBlur = (event) => {
						if (event.relatedTarget instanceof Node && rootRef.current && rootRef.current.contains(event.relatedTarget)) return;
						close();
					};
					const current = state.current;
					const groups = state.groups || [];
					const needle = query.trim().toLowerCase();
					const visibleGroups = needle.length === 0 ? groups : groups.map((group) => {
						const models = group.models.filter((model) =>
							(model.name || "").toLowerCase().includes(needle) || (model.id || "").toLowerCase().includes(needle));
						return models.length > 0 ? { ...group, models } : null;
					}).filter(Boolean);
					let currentChoice = null;
					for (const group of groups) for (const model of group.models) {
						if (current && current.provider === group.id && current.model === model.id) currentChoice = { group, model };
					}
					const modelLabel = currentChoice ? currentChoice.model.name : i18n.model;
					const choose = (selection) => {
						if (current && current.provider === selection.provider && current.model === selection.model) {
							close();
							return;
						}
						directory.select({ provider: selection.provider, model: selection.model }).catch(() => {});
					};
					if (!available) return null;
					const sections = visibleGroups.map((group) => {
						const options = group.models.map((model) => {
							const selected = current !== null && current.provider === group.id && current.model === model.id;
							return React.createElement("button", {
								key: model.id,
								type: "button",
								role: "menuitemradio",
								"aria-checked": selected,
								className: "ccs-option",
								title: model.name,
								disabled: busy,
								onClick: () => choose({ provider: group.id, model: model.id })
							},
								React.createElement("span", { className: "ccs-optionCopy" },
									React.createElement("span", { className: "ccs-modelName" }, model.name),
									model.description !== undefined ? React.createElement("span", { className: "ccs-description" }, model.description) : null),
								React.createElement("span", { className: "ccs-check" }, selected ? checkIcon : null));
						});
						return React.createElement("section", { key: group.id, role: "group", "aria-labelledby": "ccg-" + group.id, className: "ccs-group" },
							React.createElement("div", { className: "ccs-groupTitle", id: "ccg-" + group.id }, group.name),
							options);
					});
					const loadingEl = state.status === "loading" ? React.createElement("div", { className: "ccs-status" }, i18n.loading) : null;
					const errorEl = state.error !== null ? React.createElement("div", { className: "ccs-error" },
						React.createElement("span", null, i18n.failed + state.error),
						React.createElement("button", { type: "button", className: "ccs-retry", onClick: reload }, i18n.retry)) : null;
					const emptyEl = state.status === "ready" && groups.length === 0 ? React.createElement("div", { className: "ccs-empty" }, i18n.empty) : null;
					const noMatchEl = needle.length > 0 && groups.length > 0 && visibleGroups.length === 0 ? React.createElement("div", { className: "ccs-empty" }, i18n.noMatch) : null;
					return React.createElement("div", {
						ref: rootRef,
						className: "ccs-root",
						onKeyDown: onRootKeyDown,
						onBlur: onRootBlur
					},
						React.createElement("button", {
							ref: triggerRef,
							type: "button",
							className: "ccs-trigger",
							"aria-haspopup": "menu",
							"aria-expanded": open,
							title: modelLabel,
							disabled: props.locked === true,
							onClick: () => { if (open) close(); else show(); }
						},
							React.createElement("span", { className: "ccs-triggerLabel" }, modelLabel),
							chevron),
						open ? React.createElement("div", { className: "ccs-menu", role: "menu", "aria-label": i18n.model },
							React.createElement("div", { className: "ccs-searchPad" },
								React.createElement("input", {
									ref: searchRef,
									type: "text",
									className: "ccs-search",
									placeholder: i18n.search,
									"aria-label": i18n.search,
									value: query,
									onChange: (event) => setQuery(event.target.value)
								})),
							loadingEl,
							errorEl,
							React.createElement("div", { className: "ccs-groups" }, sections),
							emptyEl,
							noMatchEl) : null);
				}
			));
		}
		exports.apply = apply;
		return module.exports;
	}
});