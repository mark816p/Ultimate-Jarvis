# Ultimate-Jarvis — Complete Technical & User Documentary

**Ultimate-Jarvis** is a full-stack, voice-first, desktop-capable personal AI operating interface modeled after J.A.R.V.I.S., featuring a 1:1 cyan-on-black HUD, dual-tier model routing (**Gemini API** + **OmniRoute / Antigravity CLI**), natural **ElevenLabs** speech synthesis, **Obsidian** long-term memory, **Windows app & browser automation**, **Claude Code CLI** integration, **concurrent background task execution**, **MCP servers**, and modular **`SKILL.md` skills**.

---

## 1. System Architecture

```mermaid
flowchart TB
    UI["React + Vite HUD (TopHudBar, ArcReactor, Chat, Active Tasks, Tasks, Stats, Memory, Tools)"]
    API["Express Server (:3456) + SSE (/api/events)"]
    UI <-->|REST + SSE| API

    API --> LLM["llmService.js (Dual-Tier Router + Tool Loop)"]
    API --> STT["sttService.js (Gemini Multimodal STT)"]
    API --> TTS["ttsService.js (ElevenLabs v2 + Prosody)"]
    API --> OBS["obsidianMemory.js (Obsidian Vault)"]
    API --> SCHED["taskScheduler.js (Tasks & Schedules)"]
    API --> TEL["telemetry.js (CPU / RAM / NET / Usage)"]
    API --> ACT["activeTasksManager.js (Concurrent Task Pool)"]

    LLM -->|Small / Direct| GEM["Gemini API"]
    LLM -->|Heavy / AGY| OMNI["OmniRoute (:20128) + omnirouteManager"]
    LLM -->|jarvis__*| NAT["nativeTools.js"]
    LLM -->|mcp__*| MCP["mcpManager.js (stdio & HTTP)"]
    LLM -->|SKILL.md| SKL["skillsManager.js"]

    NAT --> APP["appControlService.js (Windows Apps)"]
    NAT --> BRW["browserControlService.js (Playwright Chrome/Edge)"]
    NAT --> CC["claudeCodeService.js (Claude Code CLI via OmniRoute)"]
    CC --> ACT
    CC --> OMNI
```

---

## 2. Core Features

### 2.1 1:1 J.A.R.V.I.S. HUD
- **Top HUD Bar**: Chamfered `J.A.R.V.I.S` emblem, live status trapezoid (`SYSTEM ONLINE`, `VOICE LISTENING`, `TRANSCRIBING AUDIO`, `PROCESSING QUERY`, `VOICE ACTIVE`, `OMNIROUTE WARMING`), compact view switcher (`HUD`, `CHAT`, `ACTIVE`, `TASKS`, `STATS`, `MEMORY`, `TOOLS`), live active-task counter badge, Shutdown button, and live date/clock.
- **Center Core**: Multi-ring SVG `ArcReactor` rotating smoothly and scaling dynamically with real-time Web Audio frequency energy during both microphone recording and J.A.R.V.I.S. speech playback.
- **Bottom Telemetry Bar**: Real host `CPU %`, `RAM %`, and `NET KB/s` metrics, a 35-bar symmetrical cyan audio waveform visualizer, and live OmniRoute connectivity indicator.

### 2.2 Dual-Tier Intelligence & Universal Model Matrix
- **Gemini API (Small / Direct Tier)**: Handles lightweight queries, background Obsidian fact extraction, and audio transcription (`gemini-flash-lite-latest` with automatic fallback to `gemini-flash-latest`). Model list is cached for 5 minutes (bypassable via the Refresh button).
- **OmniRoute (Heavy / Antigravity CLI Tier)**: Automatically launches `omniroute serve --no-open` on port `20128` at startup if not already running, waits for `/api/monitoring/health` readiness, and terminates **only** the OmniRoute process it started on exit (`startedByUs === true`).
- **Universal Model Selector** (`ModelSelector.jsx`): Separate dropdowns for **OmniRoute** (grouped into *Antigravity CLI (`agy`)*, *OmniRoute Combos & Auto*, and *Other OmniRoute Providers*, with `-disabled` entries filtered out) and **Gemini API**, plus an **Auto Route** mode. Selections apply universally across **Chat**, **Voice UI**, and **Claude Code**.

### 2.3 Voice Pipeline (Zero-Error STT + Expressive TTS)
- **Speech-to-Text (`sttService.js` + `useVoiceEngine.js`)**: Uses browser `MediaRecorder` + Web Audio Voice Activity Detection (1.6s silence auto-stop) and sends captured audio to `POST /api/stt` (Gemini multimodal audio transcription), completely eliminating Web Speech API `network` errors.
- **Text-to-Speech (`ttsService.js`)**: Uses ElevenLabs `eleven_multilingual_v2` with selectable British voices (**Daniel**, **George**, **Brian**), 3 delivery presets (**Natural**, **Cinematic**, **Crisp**), adjustable speed (`0.75x`–`1.20x`), and `shapeProsodyForJarvis()` phrasing that introduces natural micro-pauses ("speed bumps") and breath inflection around transitions, colons, lists, and paragraph breaks.

### 2.4 Desktop App & Browser Automation
- **Windows App Control (`appControlService.js`)**: Open (`jarvis__open_app`), list (`jarvis__list_running_apps`), and safely close (`jarvis__close_app`) installed Windows apps (Chrome, Edge, VS Code, Notepad, Calculator, Explorer, Windows Terminal, Obsidian, Spotify, Discord, or any Start Menu app via `Get-StartApps`).
- **Browser Control (`browserControlService.js`)**: Powered by `playwright-core` driving local Chrome (with automatic fallback to Microsoft Edge): navigate (`jarvis__browser_open`), click (`jarvis__browser_click`), type/search (`jarvis__browser_type`), read page text & links (`jarvis__browser_read_page`), scroll (`jarvis__browser_scroll`), and close (`jarvis__browser_close`).

### 2.5 Claude Code via OmniRoute & Concurrent Multi-Tasking
- **Claude Code Integration (`claudeCodeService.js`)**: Runs `claude -p <prompt> --model <selectedOmnirouteModel> --dangerously-skip-permissions` with `ANTHROPIC_BASE_URL` pointed at OmniRoute (`http://127.0.0.1:20128`) and `ANTHROPIC_AUTH_TOKEN` set to your OmniRoute key.
- **Concurrent Task Pool (`activeTasksManager.js` & `ActiveTasksPage.jsx`)**: Run multiple **Claude Code** tasks and **Parallel AI** tasks simultaneously. Watch live streaming logs, elapsed timers, model tags, and cancel individual running tasks in the **ACTIVE** tab (with a pulsing live count badge in the header).

### 2.6 Obsidian Persistent Memory
- Maintains a structured Obsidian vault in `obsidian-vault/` (`JARVIS-Index.md`, `Profile/User-Profile.md`, `Memory/Facts.md`, `Tasks/Tasks.md`, `Daily/YYYY-MM-DD.md`, `Knowledge/`).
- Strictly grounded in real user statements; never invents sci-fi telemetry or unverified personal facts.
- Includes a full Markdown viewer/editor and search UI in the **MEMORY** tab.

### 2.7 MCP Servers & Skills
- **MCP (`mcpManager.js`)**: Connect `stdio` or `StreamableHTTP` MCP servers, discover tools automatically, test tools with JSON arguments in **TOOLS**, and let J.A.R.V.I.S. call them natively during chat or voice conversations.
- **Skills (`skillsManager.js`)**: Discovers workspace skills (`skills/*/SKILL.md`) and local system skills (`~/.agents/skills`, `~/.gemini/config/skills`). Supports pinning, enabling/disabling, `/slug` invocation, keyword matching, and live editing.

### 2.8 Tasks, Scheduled Automations & Statistics
- **TASKS**: Manage directive to-dos (mirrored to `obsidian-vault/Tasks/Tasks.md`) and interval/daily/one-time scheduled AI prompts executed automatically every 15 seconds.
- **STATS**: Tracks total requests, voice vs. chat vs. scheduled counts, tokens, average latency, Gemini vs. OmniRoute split, 24-hour activity timeline, live CPU/RAM sparklines, and recent transmission logs.

---

## 3. REST & SSE API Reference

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/telemetry` | `GET` | Live CPU, RAM, NET KB/s, OmniRoute status, active settings |
| `/api/events` | `GET` | SSE stream (`omniroute_status`, `schedule_ran`, `memory_updated`, `mcp_updated`, `skills_updated`, `active_task_updated`, `active_task_log`) |
| `/api/models` | `GET` | Live Gemini + OmniRoute models (`?refresh=1` bypasses Gemini cache) |
| `/api/settings` | `GET` / `PUT` | Read or update universal provider, model, voice, speed, preset, vault path |
| `/api/chat` | `POST` | Chat/voice completion with Obsidian memory, Skills, MCP & Native tools |
| `/api/chat/history` | `GET` / `DELETE` | Read or clear saved chat history |
| `/api/stt` | `POST` | Transcribe base64 audio via Gemini multimodal |
| `/api/tts` | `POST` | Synthesize ElevenLabs `audio/mpeg` with prosody & speed |
| `/api/active-tasks` | `GET` | List concurrent running and finished tasks |
| `/api/active-tasks/claude-code` | `POST` | Launch a Claude Code task via OmniRoute |
| `/api/active-tasks/ai` | `POST` | Launch a parallel background AI task |
| `/api/active-tasks/:id/cancel` | `POST` | Cancel a running task and terminate its child process |
| `/api/active-tasks/finished` | `DELETE` | Clear completed/cancelled/failed tasks |
| `/api/control/app/open` | `POST` | Launch a desktop application |
| `/api/control/app/list` | `GET` | List open desktop applications |
| `/api/control/app/close` | `POST` | Close a running desktop application |
| `/api/control/browser/open` | `POST` | Navigate controlled Chrome/Edge browser to URL |
| `/api/control/browser/close` | `POST` | Close controlled browser |
| `/api/tasks` & `/api/schedules` | `GET/POST/PUT/DELETE` | Manage directive tasks & scheduled automations |
| `/api/memory/*` | `GET/POST/PUT/DELETE` | List, search, read, create, edit Obsidian Markdown notes |
| `/api/mcp/*` | `GET/POST/PUT/DELETE` | Register, connect, disconnect, and invoke MCP servers/tools |
| `/api/skills/*` | `GET/POST/PUT/DELETE` | List, toggle, pin, create, edit `SKILL.md` skills |
| `/api/stats` | `GET` | Full usage statistics and system history |
| `/api/system/shutdown` | `POST` | Gracefully cancel active tasks, close browser/MCP, stop owned OmniRoute, exit |

---

## 4. Configuration (`.env`)

Copy `.env.example` to `.env` and set:
- `PORT=3456`
- `GEMINI_API_KEY=...`
- `OMNIROUTE_API_KEY=...`
- `OMNIROUTE_URL=http://127.0.0.1:20128`
- `OMNIROUTE_PORT=20128`
- `ELEVENLABS_API_KEY=...`
- `ELEVENLABS_VOICE_ID=onwK4e9ZLuTAKqWW03F9`
- `OBSIDIAN_VAULT_PATH=./obsidian-vault`

---

## 5. Troubleshooting

- **OmniRoute shows `WARMING`**: OmniRoute takes ~20–35 seconds on cold start before `/api/monitoring/health` responds `200`. J.A.R.V.I.S. automatically falls back to Gemini API during warm-up and auto-refreshes the model list via SSE once ready.
- **Browser control fails to open Chrome**: `browserControlService.js` automatically falls back to Microsoft Edge (`channel: 'msedge'`) if Chrome is not found.
- **Claude Code model not found**: Ensure your selected OmniRoute model in the universal Chat dropdown is active in OmniRoute (`http://127.0.0.1:20128`).
