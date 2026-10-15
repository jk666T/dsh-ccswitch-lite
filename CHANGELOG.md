# Changelog

## 0.2.0 — 2026-10-15

**适配 DeepSeek Harness 0.2.0-rc.2(双运行时并存)**

- 适配 rc.2 的 peerDependencies 兼容检查:`@deepseek-ai/dsh-llm` peer 升至
  `^0.2.0-rc.2`——此前插件会被 rc.2 app-boot 静默跳过。rc.1 桌面运行时
  不做该检查,不受影响。
- 适配 rc.2 的 settings 体系重构(settings-file → SettingsForms,写入
  profile 的 `cordis.patch.yml`):host half 现按能力探测双轨运行——
  有 `settings.get`(rc.1)走原路径;否则(rc.2)等待并读取
  `settings.describe()` 里的 `llm-pi-ai` 表单描述符。写入形态
  `settings.mutate("llm-pi-ai", ops)` 两代一致,凭据注入 / env 附带 /
  DB 监听 / 孤儿清理全部不变。
- 命名空间等待超时不再静默:超时会抛错并经日志可见(warn)。
- 已验证:rc.2 web profile 端到端冒烟(首次同步写入 5 个 provider 与
  凭据;`dsh --profile web --dump-config` 不再跳过本插件)。

---

# Changelog (English)

## 0.2.0 — 2026-10-15

**Adapt to DeepSeek Harness 0.2.0-rc.2 (two runtime generations side by side)**

- Adapt to the rc.2 peerDependencies compatibility check: `@deepseek-ai/dsh-llm`
  peer bumped to `^0.2.0-rc.2` — rc.2 app-boot previously skipped the plugin
  silently. The rc.1 desktop runtime performs no such check and is unaffected.
- Adapt to the rc.2 settings overhaul (settings-file → SettingsForms, persisted
  into the profile's `cordis.patch.yml`): the host half now probes capabilities
  and runs dual-track — with `settings.get` (rc.1) it takes the original path;
  otherwise (rc.2) it waits for and reads the `llm-pi-ai` form descriptor from
  `settings.describe()`. The write shape `settings.mutate("llm-pi-ai", ops)` is
  identical in both; credential injection / env mirroring / DB watching /
  orphan cleanup are unchanged.
- Namespace-wait timeouts are no longer silent: they throw and surface as a
  visible warning in the log.
- Verified: end-to-end smoke on the rc.2 web profile (first sync wrote 5
  providers and credentials; `dsh --profile web --dump-config` no longer skips
  the plugin).

## 0.1.0 — 2026-08-27

**首个公开版(由内部三轮排障定稿)**

- 修复旧 `dsh-ccswitch` 的 404 根因:不再自研 wire 协议,全委托官方 `llm-pi-ai` 适配器。
- 凭据注入修复:key 写入 Harness 官方凭据存储 + 运行进程 `process.env`
  (`llm-pi-ai.resolveApiKey` 只读凭据服务与启动期不可变环境)。
- 孤儿清理:重同步 / 卸载自动清除失效 `ccs-*` provider 与凭据,不残留孤儿密钥。
- 搜索版模型选择器(priority `-2`,可压过 reasoning-slider 的 `-1`)。
- `fs.watch` 500ms 防抖自动重同步;跨平台 DB 路径探测;支持
  `CC_SWITCH_HOME` / `CC_SWITCH_DIR` 环境变量。
- 已验证:desktop 与 web 双 profile 四张检查表全部通过。

### 0.1.0 (English)

- Verified: all four checklist items passed on both desktop and web profiles.

- Fixed the 404 root cause inherited from the old `dsh-ccswitch`: no more
  self-implemented wire protocol; everything delegates to the official
  `llm-pi-ai` adapter.
- Credential-injection fix: keys go to the Harness official credential store +
  running process `process.env` (`llm-pi-ai.resolveApiKey` only reads the
  credential service and the launch-time immutable environment).
- Orphan cleanup: re-sync / uninstall clears stale `ccs-*` providers and
  credentials, no leaked keys.
- Searchable model picker (priority `-2`, beats reasoning-slider's `-1`).
- `fs.watch` 500ms-debounced auto re-sync; cross-platform CC Switch DB path
  probing; `CC_SWITCH_HOME` / `CC_SWITCH_DIR` support.
- Verified: all four checklist items passed on both desktop and web profiles.