# Antigravity Viewer

A zero-dependency local web viewer for **Antigravity CLI** conversation transcripts (`transcript_full.jsonl` / `transcript.jsonl`), built with pure Node.js ESM + vanilla ES Modules.

零外部依赖的 **Antigravity CLI** 本地对话日志可视化与工程复盘工具（纯 Node.js 内置模块 + 原生 ES Modules，无需 `npm install` 任何第三方依赖，支持 `npx` 一行启动）。

---

## Features / 核心特性

- **Zero-Install `npx` Experience**：无任何第三方 `dependencies`，`npx antigravity-viewer` 秒开即用。
- **Auto Session Discovery & Switching**：自动扫描 `~/.gemini/antigravity-cli/brain/` 下的所有会话，支持在页面顶部下拉框一键切换最近对话。
- **Replay View (对话回放)**：
  - 按 `CHECKPOINT` 自动切分章节与 `Turn`，支持章节目录检索与快速定位。
  - 将模型 `tool_calls` 与后续 `GENERIC` 工具返回 1:1 配对聚合，自动提取执行耗时与退出码。
  - 专项卡片渲染：`edit_file` 行级 Diff、`update_steps` 任务进度条、`run_command` 终端输出、`exit_plan_mode` 规划/执行交接分割线。
  - 内置附件图片缩略图与全屏 Lightbox 放大预览（自动映射同级 `media/` 与 `.user_uploaded/`）。
- **Token Telemetry (Token 遥测)**：上下文膨胀与 Checkpoint 压缩锯齿图（支持区间缩放与点击直达对应步骤）、双模型对比、每日活跃与消耗趋势。
- **Execution Analytics (执行分析)**：日期 × 24 小时活跃热力图、工具调用频次与 P50/P95 耗时统计、错误与中断异常快速定位。
- **Codebase Evolution (代码演化)**：高频目录/文件读写改统计、`+/-` 行数变更估算、单文件时间轴追踪抽屉。
- **Global Search, Theme & Bilingual UI**：`/` 全局搜索并高亮跳转，支持暗色/亮色主题与中/英文（`中 / EN`）界面一键实时切换。

---

## Requirements / 环境要求

- **Node.js 18+** (built-in modules only, zero third-party packages)

---

## Quick Start / 快速开始

```bash
# 1. Auto-discover local sessions in ~/.gemini/antigravity-cli/brain/
npx antigravity-viewer

# Or run directly from GitHub before publishing to npm:
npx github:nachr-x/antigravity-viewer

# 2. Open a specific transcript file directly
npx antigravity-viewer /path/to/transcript_full.jsonl

# 3. Listen on all interfaces (LAN access) without auto-opening a browser
npx antigravity-viewer --host 0.0.0.0 --port 8765 --no-open
```

### Local Development / 本地源码运行

```bash
git clone https://github.com/nachr-x/antigravity-viewer.git
cd antigravity-viewer
node bin/cli.js
```

---

## CLI Options / 命令行参数

| Flag | Default | Description |
|---|---|---|
| `transcript` (positional) | `None` | Optional path to a specific `transcript_full.jsonl` or `transcript.jsonl` |
| `--brain-dir <dir>` | `~/.gemini/antigravity-cli/brain` (or `$ANTIGRAVITY_BRAIN_DIR`) | Directory to auto-discover conversation sessions |
| `--host <host>` | `127.0.0.1` | Bind host (`0.0.0.0` for LAN access) |
| `-p`, `--port <port>` | `8765` | Bind port |
| `--tz-offset <hours>` | Auto-detected | Display timezone offset in hours (e.g. `8`, `-5`) |
| `--no-open` | `false` | Do not automatically launch the system browser |
| `-v`, `--version` | — | Print version and exit |
| `-h`, `--help` | — | Show help message and exit |

---

## Keyboard Shortcuts / 快捷键

- `/`：聚焦全局搜索框
- `Esc`：关闭图片 Lightbox 或搜索结果浮层
- `[` / `]`：在「对话回放」视图中切换上一章 / 下一章

---

## Security & Privacy / 安全与隐私说明

- **100% Local**：所有解析、搜索与图表计算均在本地运行，不向任何外部服务器发送日志内容。
- **HTML Escaping**：所有对话文本、命令参数与输出在渲染前均进行严格的 HTML 转义。
- **Media & Static Path Isolation**：媒体接口仅通过预索引的 `(step_index, idx)` 映射读取并校验路径位于对应会话的 `media/` 或 `.user_uploaded/` 目录内，阻止路径穿越。

---

## Architecture / 项目结构

```text
antigravity-viewer/
├── package.json              # Zero-dependency ESM CLI package manifest
├── bin/cli.js                # CLI entrypoint & argument parser
├── lib/
│   ├── parser.js             # JSONL ETL, session discovery, chapter pairing, analytics & search
│   └── server.js             # Node http.Server, LRU SessionManager, gzip API & static server
└── static/
    ├── index.html            # App shell & Lightbox modal
    ├── styles.css            # Dark/light theme variables & component styles
    ├── i18n.js               # Bilingual zh/en dictionary & DOM helpers
    ├── app.js                # Session switcher, global search, routing & shortcuts
    └── components/
        ├── markdown.js       # Safe Markdown & LCS line-diff renderer
        ├── replay.js         # View 1: Conversation & tool-call replay
        ├── telemetry.js      # View 2: Context sawtooth & token telemetry
        ├── execution.js      # View 3: Activity heatmap, tool latency & anomalies
        └── codebase.js       # View 4: File hotspots & touch timeline drawer
```

## License

[MIT](LICENSE)
