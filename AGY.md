# AGY.md — Agent & Developer Guide for Ultimate-Jarvis

This file defines architecture conventions, invariants, and workflows for AI agents (Antigravity / Claude Code / Gemini) operating on the **Ultimate-Jarvis** repository.

---

## 1. Repository Overview

- **Stack**: Node.js (ESM) + Express backend (`server/`) and React 19 + Vite + Tailwind CSS v4 frontend (`client/`), built into `dist/` and served on `http://localhost:3456`.
- **Primary Goals**:
  - Maintain the **1:1 JARVIS HUD** aesthetic (`#000000` canvas, `#5ce1ff` cyan vector geometry, Orbitron + Rajdhani + Share Tech Mono).
  - Route small/direct queries & STT through **Gemini API** and heavy coding/reasoning through **OpenCode** (`https://opencode.ai/zen/v1`, plus **Claude Code CLI** routed via OpenCode).
  - Run an **Always-On Headless Wake Word** (`wakeWordService.js`) using `ffmpeg` DirectShow capture + energy VAD + 3-minute rolling transcript + `ffplay` host playback so `"Jarvis"` works mid-conversation with no browser tab open.
  - Persist long-term user facts, daily logs, and tasks in a local **Obsidian Vault** (`obsidian-vault/`).
  - Support **Voice I/O** (MediaRecorder + Gemini STT + ElevenLabs `eleven_multilingual_v2` TTS), **App & Browser Control** (`playwright-core` + Windows PowerShell), **Concurrent Multi-Tasking** (`activeTasksManager.js`), **MCP Servers**, and **`SKILL.md` Skills**.

---

## 2. Directory Structure

```text
Ultimate Jarvis/
├── client/
│   ├── index.html
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx                     # Root state, SSE sync, routing
│       ├── index.css                   # HUD theme, glow utilities, animations
│       ├── hooks/useVoiceEngine.js     # MediaRecorder + WebAudio VAD + STT + ElevenLabs playback
│       └── components/
│           ├── TopHudBar.jsx           # Top chamfered badge, status trapezoid, nav rail, clock
│           ├── ArcReactor.jsx          # Concentric SVG reactor with audioLevel reactivity
│           ├── BottomHudBar.jsx        # CPU/RAM/NET, 35-bar waveform, CONNECTED panel
│           ├── HudHome.jsx             # 1:1 Primary HUD view (DO NOT alter composition)
│           ├── ModelSelector.jsx       # Universal OpenCode + Gemini API dropdowns
│           ├── ChatPanel.jsx           # Markdown chat, wake transcript bar, voice cadence/pace
│           ├── ActiveTasksPage.jsx     # Concurrent tasks monitor, Claude Code & app/browser launcher
│           ├── TasksPage.jsx           # Directive tasks & scheduled automations
│           ├── StatisticsPage.jsx      # KPI cards, routing split, 24h chart, live sparklines
│           ├── MemoryPage.jsx          # Obsidian vault browser & Markdown editor
│           └── McpSkillsPage.jsx       # MCP servers & SKILL.md manager
├── server/
│   ├── index.js                        # Express API, SSE stream, graceful exit hooks
│   ├── config.js                       # Env config, JARVIS system prompt, runtime settings
│   ├── events.js                       # SSE client registry & broadcaster
│   ├── wakeWordService.js              # Headless ffmpeg VAD, rolling transcript, conversation jumping, ffplay
│   ├── llmService.js                   # Dual-tier Gemini/OpenCode router, 5-min model cache, tool loop
│   ├── sttService.js                   # Gemini multimodal audio transcription
│   ├── ttsService.js                   # ElevenLabs multilingual v2 + prosody shaping + speed control
│   ├── obsidianMemory.js               # Vault initialization, context builder, fact extraction
│   ├── taskScheduler.js                # Persistent tasks & 15s cron/interval loop
│   ├── telemetry.js                    # Host CPU/RAM/Network sampler & API usage stats
│   ├── mcpManager.js                   # @modelcontextprotocol/sdk stdio + StreamableHTTP client
│   ├── skillsManager.js                # Workspace & local SKILL.md discovery + matching
│   ├── activeTasksManager.js           # Concurrent background tasks registry + SSE log streaming
│   ├── appControlService.js            # Windows app launch, list, safe close
│   ├── browserControlService.js        # Playwright-core Chrome/Edge session automation
│   ├── claudeCodeService.js            # Claude Code CLI runner routed through OpenCode
│   └── nativeTools.js                  # Built-in `jarvis__*` tool declarations & dispatcher
├── skills/                             # Built-in & user-created SKILL.md directories
├── obsidian-vault/                     # Obsidian-compatible Markdown memory vault
├── start-jarvis.ps1                    # Windows build-if-missing + launch script
├── AGY.md                              # This file
├── DOCUMENTATION.md                    # Complete user & technical documentary
└── README.md                           # Quick start & feature summary
```

---

## 3. Critical Design Invariants (Do Not Break)

1. **1:1 HUD Dashboard Integrity**:
   - Never add `"MAKE YOUR OWN"` or `"BUILT BY YOU, POWERED BY INTELLIGENCE."` back into `HudHome.jsx`.
   - Keep `HudHome.jsx`, `ArcReactor.jsx`, `TopHudBar.jsx`, and `BottomHudBar.jsx` faithful to the black/cyan HUD composition.
2. **Headless Wake Word & Echo Suppression**:
   - `wakeWordService.js` must mute VAD during `ffplay` playback plus a 600ms echo cooldown so JARVIS never triggers itself.
   - Always terminate `ffmpeg` and `ffplay` child processes in `gracefulExit()`.
3. **Universal Model Synchronization**:
   - `settings.provider`, `settings.opencodeModel`, and `settings.geminiModel` stored in `data/settings.json` are universal across **Chat**, **Voice UI**, **Wake Word**, and **Claude Code** (`claudeCodeService.js` defaults to `settings.opencodeModel`).
   - OpenCode failures automatically fall back to Gemini API so voice/wake interactions never silently die.
4. **Grounded Obsidian Memory & Secret Hygiene**:
   - `llmService.js` enforces real-world grounding rules: J.A.R.V.I.S. must never invent fictional sci-fi telemetry or fabricate user facts absent from `obsidian-vault/`.
   - Never commit `.env`, `data/`, or `obsidian-vault/Daily/` to Git, and never place API keys in tracked files.
5. **Dual Tooling Schema Compatibility**:
   - Both `nativeTools.js` (`jarvis__*`) and `mcpManager.js` (`mcp__*`) share `{ fnName, serverId, serverName, toolName, description, inputSchema }`.
   - Always pass schemas through `sanitizeSchemaForGemini()` before sending `functionDeclarations` to Gemini (never insert `type`/`properties` inside a `properties` key-value map).

---

## 4. Development & Verification Commands

```powershell
# Install dependencies
npm install

# Build production React bundle into dist/
npm run build

# Start backend + static SPA (starts headless wake word listener if enabled)
npm start

# Dev client (with API proxy to :3456)
npm run dev:client
```

### Git Workflow
- Repository: `https://github.com/mark816p/Ultimate-Jarvis`
- Always run `git status --short` before committing to ensure `.env`, `data/`, `node_modules/`, `dist/`, and `obsidian-vault/Daily/` remain untracked/ignored.
- Tag releases cleanly (`v1.0.0`, `v2.0.0`, `v2.1.0`, ...).
