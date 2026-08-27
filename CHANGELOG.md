# Changelog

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

---

# Changelog

## 0.1.0 — 2026-08-27

**First public release (finalized from three internal debug sessions)**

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