# dsh-ccswitch-lite

在 [DeepSeek Harness](https://github.com/deepseek-ai/dsh)(DSH)里直接使用
[CC Switch](https://cc-switch.cn)已配置好的供应商——baseURL / 协议 / 模型 /
API key——**无需在 DSH 里重复填 key**,并给模型选择器加上**按名称搜索**。
macOS / Windows / Linux 通用。

> 背景:原 `dsh-ccswitch` 插件对 `app_type='claude'` 一律硬编码
> `anthropic-messages`,且把完整 OpenAI URL 原样拼进去,请求打到
> `…/chat/completions/v1/messages` → **404**。本插件不再自研任何 wire 协议,
> 只做「读 → 翻译 → 注入」,真正的通信全部委托官方 `llm-pi-ai` 适配器。

---

## 特性

- **自动同步**:只读 CC Switch 数据库,把每个启用的供应商翻译成
  `llm-pi-ai` provider(带 `apiKeyEnv` 引用名)。
- **搜索版模型选择器**:替换模型选择器为带搜索框的版本(priority `-2`,
  可压过 reasoning-slider 的 `-1`,两者同窗时以搜索优先)。
- **切供应商零重启**:`fs.watch` 监听数据库目录变化,500ms 防抖自动重同步,
  模型列表即时刷新。
- **Key 安全**:key 只进 Harness 官方凭据存储(`$DSH_HOME/.credentials.yaml`,
  0600)+ 运行进程 `process.env`;**不写入任何设置文档、不落盘明文**;
  供应商被移除后对应凭据自动清除,不残留孤儿密钥。
- **跨平台**:自动探测多平台 CC Switch 数据库候选路径,支持
  `CC_SWITCH_HOME` / `CC_SWITCH_DIR` 环境变量。

## 工作原理

```
用户在 DSH 聊天(桌面窗体 或 3080 web 窗体)
  → llm-pi-ai(官方适配器,负责全部 wire 协议)
      ↑ 读 llm-pi-ai.providers(apiKeyEnv 引用凭据)+ 共享凭据存储解析 key
  → 插件 host half (index.js):
      定位 CC Switch DB(只读)→ 翻译每个可用供应商为 provider profile
      → ctx.credentials.set(ref, key) + process.env 附带 + settings 写 providers
      → fs.watch 监听 DB 目录,切供应商自动重同步(500ms 防抖)
  → 插件 client half (client.js):
      slots.inject("conversation.input.model", priority -2)
      → 带搜索框的模型选择器(与默认/reasoning-slider 共享 modelDirectories 数据源)
```

### 协议映射

| CC Switch `meta.apiFormat` | 生成的 provider | baseURL 处理 |
|---|---|---|
| `openai_chat` | `openai-completions` | 去掉末尾 `/chat/completions`,只留 `/v1`(SDK 自拼) |
| `anthropic` | `anthropic-messages` | 原样保留 |
| 其他 | URL 嗅探兜底 | — |

### Profile 形态

每个同步出的 provider 命名以 `ccs-` 前缀,形如:

```
{ displayName, api, baseURL, models:[{id, name}], apiKeyEnv }
```

`apiKeyEnv` 引用名为 `DHSH_CCSWITCH_KEY_<SLUG>`(slug 大写、`-`→`_`)。

## 安装

> 插件尚未发布到 npm。两种安装方式效果相同:**方式 A** 从 GitHub 直接下载
> (推荐),**方式 B** 适合改源码的本地开发。`dsh plugin add` 会把剩余参数
> 转发给 pnpm,因此支持 pnpm 的 `github:` 简写。

```bash
# 方式 A:从 GitHub 直接下载安装(= pnpm add github:...)
dsh plugin --profile web add github:jk666T/dsh-ccswitch-lite

# 桌面窗体也要用搜索选择器?一并装进 desktop profile:
dsh plugin --profile desktop add github:jk666T/dsh-ccswitch-lite
```

```bash
# 方式 B:clone 后按路径安装(本地开发 / 改源码,pnpm link)
git clone https://github.com/jk666T/dsh-ccswitch-lite.git
dsh plugin --profile web add ./dsh-ccswitch-lite
dsh plugin --profile desktop add ./dsh-ccswitch-lite
```

安装后**重启对应窗体**(桌面 App 或浏览器打开的 web 窗体)生效。

> 注:方式 A 会在 profile 的 `node_modules` 里下载一份真正的包(非符号链接),
> 更新插件需重新 `add` 或升级来源;方式 B 直接指向本地目录,改源码即时生效。

依赖 peer:`@deepseek-ai/cordis` ≥ 4.0.0-rc.8、`@deepseek-ai/dsh-llm` ≥
0.2.0-rc.2(通常随 DSH 自带,无需手动装)。

> **版本兼容(0.2.0 起)**:插件按能力探测双轨运行,同时支持两代 DSH
> 运行时——rc.1(桌面 app 内嵌,settings 写 `$DSH_HOME/settings.yaml`)与
> rc.2(npm CLI 0.2.0-rc.2 起,settings 经 SettingsForms 写 profile 的
> `cordis.patch.yml`)。旧版 0.1.0 在 DSH 0.2.0-rc.2 及以上会被
> peerDependencies 检查跳过,请升级到 0.2.0。

> 注:web 窗体与桌面窗体是**两套独立的 client roster**。只装 web profile 时
> 桌面窗体看不到搜索选择器;两个窗体都要用,就两个 profile 都 add。

## 验证

1. 打开模型选择器:应看到 CC Switch 启用供应商的模型分组
   (例如 `SiliconFlow en copy` → `deepseek-ai/DeepSeek-V4-Flash`)。
2. 在搜索框输入关键字,按名称过滤模型(如输入 `GPT` 只剩 openai-codex 组)。
3. 发起一次对话:请求应打到协议的**正确路径**
   (`https://api.siliconflow.cn/v1/chat/completions`)。上游返回
   **503 繁忙 = 协议已对、模型已受理**(属上游过载,不是插件失败);
   仍 **404 = 协议/路径还有问题**。
4. 在 CC Switch 切换供应商 → DSH 模型列表应约 500ms 内自动刷新,无需重启。

## 回滚

```bash
dsh plugin --profile <web|desktop> remove dsh-ccswitch-lite
```

`remove`/卸载钩子会清除本会话写入的凭据条目;跨重启残留的
`ccs-*` provider/凭据会在下次同步时自动清理;也可在 DSH Models 页手动删除。

## 限制与边界

- **只读** CC Switch 数据库;不写回、不改其配置。
- key 只进官方凭据存储与进程 env,不落盘明文、不留孤儿密钥。
- 不实现 Anthropic/OpenAI wire 协议,全委托 `llm-pi-ai` 官方适配器。
- 与 reasoning-slider 同窗时搜索版选择器优先(priority `-2 < -1`),
  effort 滑杆将不显示。
- 数据库读取优先进程内 `node:sqlite`;Electron 运行时若缺模块则回退调用系统
  `node`(需在 PATH);两者都失败时本次同步跳过并写日志。
- CC Switch 本地代理端口冲突(如 15720)等**次生问题不在插件范围**。

## 许可证

[MIT](./LICENSE) © 2026 jk666T

## 免责声明

本项目为独立社区工具,与 DeepSeek、CC Switch 及其开发者无任何隶属或背书关系。
使用中产生的 API 调用费用与数据安全责任由使用者自行承担。

---

# English

**dsh-ccswitch-lite** — import CC Switch providers (baseURL / protocol / models /
API key) into DeepSeek Harness's `llm-pi-ai` provider system automatically, and
replace the model picker with a searchable by-name selector. Cross-platform
(macOS / Windows / Linux). No need to re-enter keys in DSH.

> Background: the original `dsh-ccswitch` hardcoded `anthropic-messages` for
> `app_type='claude'` and appended the full OpenAI URL, hitting
> `…/chat/completions/v1/messages` → **404**. This plugin implements no wire
> protocol itself: it only reads → translates → injects. All actual
> communication is delegated to the official `llm-pi-ai` adapter.

## Features

- **Auto-sync**: read-only access to the CC Switch database; every enabled
  provider becomes an `llm-pi-ai` provider entry with an `apiKeyEnv` reference.
- **Searchable model picker**: replaces the model selector with a search-box
  version (priority `-2`, beats reasoning-slider's `-1` when both are in the
  same window).
- **Zero-restart vendor switching**: `fs.watch` on the DB directory triggers an
  auto re-sync (500ms debounce); the model list refreshes immediately.
- **Key safety**: keys only go to the official credential store
  (`$DSH_HOME/.credentials.yaml`, 0600) plus `process.env`; never plain-text in
  config files; removed providers have their credentials cleaned up — no orphan
  keys.
- **Cross-platform**: probes platform candidate paths for the CC Switch DB and
  honors `CC_SWITCH_HOME` / `CC_SWITCH_DIR`.

## How it works

```
User chats in DSH (desktop window or 3080 web window)
  → llm-pi-ai (official adapter, owns all wire protocols)
      ↑ reads llm-pi-ai.providers (apiKeyEnv → credentials) to resolve keys
  → plugin host half (index.js):
      locates CC Switch DB (read-only) → translates providers → 
      ctx.credentials.set(ref,key) + process.env + writes settings providers
      fs.watch on DB dir → auto re-sync on vendor switch (500ms debounce)
  → plugin client half (client.js):
      slots.inject("conversation.input.model", priority -2)
      → searchable model picker (same modelDirectories source as defaults)
```

### Protocol mapping

| CC Switch `meta.apiFormat` | generated provider | baseURL handling |
|---|---|---|
| `openai_chat` | `openai-completions` | strip trailing `/chat/completions`, keep `/v1` |
| `anthropic` | `anthropic-messages` | kept as-is |
| other | URL sniffing fallback | — |

### Provider shape

Providers are named with a `ccs-` prefix:
`{ displayName, api, baseURL, models:[{id,name}], apiKeyEnv }`, where
`apiKeyEnv` is `DHSH_CCSWITCH_KEY_<SLUG>` (slug upper-cased, `-`→`_`).

## Install

> Not published to npm yet. Two equivalent ways: **Option A** downloads
> directly from GitHub (recommended); **Option B** is for local dev / editing
> the source. `dsh plugin add` forwards the rest of the args to pnpm, so
> pnpm's `github:` shorthand is supported.

```bash
# Option A: download and install directly from GitHub (= pnpm add github:...)
dsh plugin --profile web add github:jk666T/dsh-ccswitch-lite

# Also want the searchable picker in the desktop window?
dsh plugin --profile desktop add github:jk666T/dsh-ccswitch-lite
```

```bash
# Option B: clone then add by path (local dev / editing source, pnpm link)
git clone https://github.com/jk666T/dsh-ccswitch-lite.git
dsh plugin --profile web add ./dsh-ccswitch-lite
dsh plugin --profile desktop add ./dsh-ccswitch-lite
```

**Restart the affected window** after install (desktop app or the 3080 web
window).

> Note: Option A downloads a real copy into the profile's `node_modules`
> (not a symlink); updating the plugin means re-`add` or changing the source.
> Option B points directly at your local directory, so source edits take
> effect immediately.

Peer deps: `@deepseek-ai/cordis` ≥ 4.0.0-rc.8, `@deepseek-ai/dsh-llm`
≥ 0.2.0-rc.2 (normally bundled with DSH).

> **Version compatibility (0.2.0+)**: the plugin probes capabilities and runs
> dual-track, supporting both DSH runtime generations side by side — rc.1
> (embedded in the desktop app, settings persisted into
> `$DSH_HOME/settings.yaml`) and rc.2 (npm CLI 0.2.0-rc.2+, settings persisted
> via SettingsForms into the profile's `cordis.patch.yml`). Version 0.1.0 is
> skipped by the peerDependencies check on DSH 0.2.0-rc.2 and above; upgrade
> to 0.2.0.

> Note: the web window and the desktop window use **separate client rosters**.
> Installing into the web profile alone does not affect the desktop window; add
> to both profiles if you want both.

## Verification

1. Open the model picker: you should see a group per enabled CC Switch vendor
   (e.g. `SiliconFlow en copy` → `deepseek-ai/DeepSeek-V4-Flash`).
2. Type in the search box to filter models by name (e.g. `GPT` → only the
   openai-codex group remains).
3. Send a message: the request must hit the protocol's correct path
   (`https://api.siliconflow.cn/v1/chat/completions`). An upstream **503 busy =
   protocol OK, model accepted** (upstream overload, not a plugin failure);
   a **404 = protocol/path is still wrong**.
4. Switch vendor in CC Switch → the DSH model list auto-refreshes within ~500ms
   without a restart.

## Rollback

```bash
dsh plugin --profile <web|desktop> remove dsh-ccswitch-lite
```

The remove/reload hook cleans up credentials written by this session; leftover
`ccs-*` providers/credentials are cleaned on the next sync, or you can delete
them manually on the DSH Models page.

## Limitations

- **Read-only** against the CC Switch database; never writes back to it.
- Keys only go to the official credential store and process env; no plain text
  on disk, no orphan keys.
- Implements no Anthropic/OpenAI wire protocol; all delegated to `llm-pi-ai`.
- When reasoning-slider is in the same window, the searchable picker wins
  (priority `-2 < -1`); the effort slider is not shown.
- DB reads prefer `node:sqlite` in-process; falls back to system `node` (must
  be on PATH) when running inside Electron without the module; if both fail the
  sync is skipped for that cycle (logged).
- CC Switch local-proxy port conflicts (e.g. 15720) are **out of scope**.

## License

[MIT](./LICENSE) © 2026 jk666T

## Disclaimer

This project is an independent community tool; it is not affiliated with or
endorsed by DeepSeek or CC Switch. Users are responsible for any API costs and
data security.