# Ultimate-Jarvis — Complete Technical & User Documentary

**Ultimate-Jarvis** is a full-stack, voice-first, desktop-capable personal AI operating interface modeled after J.A.R.V.I.S., featuring a 1:1 cyan-on-black HUD, dual-tier model routing (**Gemini API** + **OpenCode**), **always-on headless wake word (`"Jarvis"`) with rolling-transcript conversation jumping**, natural **ElevenLabs** speech synthesis, **Obsidian** long-term memory, **Windows app & browser automation**, **Claude Code CLI** integration, **concurrent background task execution**, **MCP servers**, and modular **`SKILL.md` skills**.

---

## 1. System Architecture

```mermaid
flowchart TB
    UI["React + Vite HUD (TopHudBar, ArcReactor, Chat, Active Tasks, Tasks, Stats, Memory, Tools)"]
    API["Express Server (:3456) + SSE (/api/events)"]
    UI <-->|REST + SSE| API

    API --> WAKE["wakeWordService.js (ffmpeg DirectShow VAD + Rolling Transcript + ffplay)"]
    API --> LLM["llmService.js (Dual-Tier Router + Tool Loop)"]
    API --> STT["sttService.js (Gemini Multimodal STT)"]
    API --> TTS["ttsService.js (ElevenLabs v2 + Prosody)"]
    API --> OBS["obsidianMemory.js (Obsidian Vault)"]
    API --> SCHED["taskScheduler.js (Tasks & Schedules)"]
    API --> TEL["telemetry.js (CPU / RAM / NET / Usage)"]
    API --> ACT["activeTasksManager.js (Concurrent Task Pool)"]

    WAKE --> STT
    WAKE --> LLM
    WAKE --> TTS

    LLM -->|Small / Direct| GEM["Gemini API"]
    LLM -->|Heavy / Cloud| OC["OpenCode (opencode.ai/zen/v1)"]
    LLM -->|jarvis__*| NAT["nativeTools.js"]
    LLM -->|mcp__*| MCP["mcpManager.js (stdio & HTTP)"]
    LLM -->|SKILL.md| SKL["skillsManager.js"]

    NAT --> APP["appControlService.js (Windows Apps)"]
    NAT --> BRW["browserControlService.js (Playwright Chrome/Edge)"]
    NAT --> CC["claudeCodeService.js (Claude Code CLI via OpenCode)"]
    CC --> ACT
    CC --> OC
```

---

## 2. Core Features

### 2.1 1:1 J.A.R.V.I.S. HUD
- **Top HUD Bar**: Chamfered `J.A.R.V.I.S` emblem, live status trapezoid (`SYSTEM ONLINE`, `VOICE LISTENING`, `WAKE VOICE ACTIVE`, `TRANSCRIBING AUDIO`, `PROCESSING QUERY`, `VOICE ACTIVE`), compact view switcher (`HUD`, `CHAT`, `ACTIVE`, `TASKS`, `STATS`, `MEMORY`, `TOOLS`), live active-task counter badge, Shutdown button, and live date/clock.
- **Center Core**: Multi-ring SVG `ArcReactor` rotating smoothly and scaling dynamically with real-time Web Audio frequency energy during microphone recording and J.A.R.V.I.S. speech playback.
- **Bottom Telemetry Bar**: Real host `CPU %`, `RAM %`, and `NET KB/s` metrics, a 35-bar symmetrical cyan audio waveform visualizer, and live OpenCode + Wake Word connectivity indicator.

### 2.2 Always-On Headless Wake Word & Conversation Jumping
- **Headless Capture (`wakeWordService.js`)**: Runs directly inside the Node.js server using `ffmpeg` DirectShow (`audio=<device>`) at 16kHz mono PCM, requiring **no browser tab open**.
- **Energy VAD & Rolling Transcript**: Segments spoken phrases with a 400ms pre-roll and 1.1s silence hangover, transcribes via `sttService.js`, and maintains a **3-minute rolling transcript ring buffer** (up to 30 entries) in memory, streamed live over SSE (`wake_transcript`, `wake_status`).
- **Mid-Conversation Jumping**: When you say `"Jarvis"` (or `"Hey Jarvis"`) during an ongoing conversation, J.A.R.V.I.S. injects the preceding ambient rolling transcript into the LLM prompt so it immediately understands the context, replies aloud via `ffplay` (`ttsService.js`), logs the turn to `chat-history.json`, and opens a configurable follow-up window (`12s` default) so follow-up remarks don't need `"Jarvis"` repeated.
- **Echo Suppression & Voice Stop**: Automatically mutes VAD during `ffplay` playback (+600ms cooldown) and immediately halts playback on `"Jarvis stop"` / `"stop speaking"`.

### 2.3 Dual-Tier Intelligence & Universal Model Matrix
- **Gemini API (Small / Direct Tier)**: Handles lightweight queries, background Obsidian fact extraction, and audio transcription (`gemini-flash-lite-latest` with automatic fallback to `gemini-flash-latest`). Model list is cached for 5 minutes (bypassable via the Refresh button).
- **OpenCode (Heavy / Cloud Tier)**: Connects directly to `https://opencode.ai/zen/v1` using `OPENCODE_API_KEY`, grouping models into *OpenCode Free Models*, *Claude & Flagship*, and *Other OpenCode Models* (5-minute cache). Automatically falls back to Gemini API if an OpenCode model returns an error or quota limit.
- **Universal Model Selector** (`ModelSelector.jsx`): Separate dropdowns for **OpenCode** and **Gemini API**, plus an **Auto Route** mode. Selections apply universally across **Chat**, **Voice UI**, **Wake Word**, and **Claude Code**.

### 2.4 Voice Pipeline (Zero-Error STT + Expressive TTS)
- **Speech-to-Text (`sttService.js` + `useVoiceEngine.js`)**: Uses browser `MediaRecorder` + Web Audio Voice Activity Detection (1.6s silence auto-stop) and sends captured audio to `POST /api/stt` (Gemini multimodal audio transcription), completely eliminating Web Speech API `network` errors.
- **Text-to-Speech (`ttsService.js`)**: Uses ElevenLabs `eleven_multilingual_v2` with selectable British voices (**Daniel**, **George**, **Brian**), 3 delivery presets (**Natural**, **Cinematic**, **Crisp**), adjustable speed (`0.75x`–`1.20x`), and `shapeProsodyForJarvis()` phrasing.

### 2.5 Desktop App & Browser Automation
- **Windows App Control (`appControlService.js`)**: Open (`jarvis__open_app`), list (`jarvis__list_running_apps`), and safely close (`jarvis__close_app`) installed Windows apps.
- **Browser Control (`browserControlService.js`)**: Powered by `playwright-core` driving local Chrome (with automatic fallback to Microsoft Edge): navigate (`jarvis__browser_open`), click (`jarvis__browser_click`), type/search (`jarvis__browser_type`), read page text & links (`jarvis__browser_read_page`), scroll (`jarvis__browser_scroll`), and close (`jarvis__browser_close`).

### 2.6 Claude Code via OpenCode & Concurrent Multi-Tasking
- **Claude Code Integration (`claudeCodeService.js`)**: Runs `claude -p --model <selectedOpencodeModel> --dangerously-skip-permissions --output-format text` via stdin with `ANTHROPIC_BASE_URL` pointed at `OPENCODE_BASE_URL` and `ANTHROPIC_AUTH_TOKEN` set to `OPENCODE_API_KEY`.
- **Concurrent Task Pool (`activeTasksManager.js` & `ActiveTasksPage.jsx`)**: Run multiple **Claude Code** tasks and **Parallel AI** tasks simultaneously with live streaming logs and cancel controls in the **ACTIVE** tab.

### 2.7 Obsidian Persistent Memory, MCP Servers, Skills, Tasks & Statistics
- **Obsidian Vault (`obsidian-vault/`)**: Auto-curated Markdown notes (`JARVIS-Index.md`, `Profile/User-Profile.md`, `Memory/Facts.md`, `Tasks/Tasks.md`, `Daily/YYYY-MM-DD.md`, `Knowledge/`).
- **MCP & Skills**: Stdio/HTTP MCP servers (`mcpManager.js`) and `SKILL.md` workflows (`skillsManager.js`).
- **Tasks & Statistics**: Persistent to-dos, 15s scheduled automation loop, and live Gemini vs. OpenCode telemetry in **STATS**.

---

## 3. REST & SSE API Reference

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/telemetry` | `GET` | Live CPU, RAM, NET KB/s, OpenCode status, Wake Word status, active settings |
| `/api/events` | `GET` | SSE stream (`opencode_status`, `wake_status`, `wake_transcript`, `chat_updated`, `schedule_ran`, `memory_updated`, `mcp_updated`, `skills_updated`, `active_task_updated`, `active_task_log`) |
| `/api/models` | `GET` | Live Gemini + OpenCode models (`?refresh=1` bypasses caches) |
| `/api/settings` | `GET` / `PUT` | Read or update universal provider, model, voice, wake word, vault path |
| `/api/wake/status` | `GET` | Headless wake word status, detected audio devices, rolling transcript |
| `/api/wake/toggle` | `POST` | Enable/disable always-on headless wake word listener |
| `/api/wake/stop-speaking` | `POST` | Stop active `ffplay` speech output |
| `/api/wake/clear-transcript` | `POST` | Clear the 3-minute rolling transcript buffer |
| `/api/wake/simulate` | `POST` | Simulate an ambient or wake utterance through the conversation-jumping pipeline |
| `/api/chat` | `POST` | Chat/voice completion with Obsidian memory, Skills, MCP & Native tools |
| `/api/chat/history` | `GET` / `DELETE` | Read or clear saved chat history |
| `/api/stt` | `POST` | Transcribe base64 audio via Gemini multimodal |
| `/api/tts` | `POST` | Synthesize ElevenLabs `audio/mpeg` with prosody & speed |
| `/api/active-tasks` | `GET` | List concurrent running and finished tasks |
| `/api/active-tasks/claude-code` | `POST` | Launch a Claude Code task via OpenCode |
| `/api/active-tasks/ai` | `POST` | Launch a parallel background AI task |
| `/api/active-tasks/:id/cancel` | `POST` | Cancel a running task and terminate its child process |
| `/api/active-tasks/finished` | `DELETE` | Clear completed/cancelled/failed tasks |
| `/api/control/app/*` | `GET/POST` | Launch, list, or close Windows desktop applications |
| `/api/control/browser/*` | `POST` | Open/close controlled Chrome/Edge browser |
| `/api/tasks` & `/api/schedules` | `GET/POST/PUT/DELETE` | Manage directive tasks & scheduled automations |
| `/api/memory/*` | `GET/POST/PUT/DELETE` | List, search, read, create, edit Obsidian Markdown notes |
| `/api/mcp/*` | `GET/POST/PUT/DELETE` | Register, connect, disconnect, and invoke MCP servers/tools |
| `/api/skills/*` | `GET/POST/PUT/DELETE` | List, toggle, pin, create, edit `SKILL.md` skills |
| `/api/stats` | `GET` | Full usage statistics and system history |
| `/api/system/shutdown` | `POST` | Gracefully stop wake word listener, active tasks, browser/MCP, and exit |

---

## 4. Configuration (`.env`)

Copy `.env.example` to `.env` (never commit `.env` to Git) and set:
- `PORT=3456`
- `GEMINI_API_KEY=...`
- `OPENCODE_API_KEY=...`
- `OPENCODE_BASE_URL=https://opencode.ai/zen/v1`
- `ELEVENLABS_API_KEY=...`
- `ELEVENLABS_VOICE_ID=onwK4e9ZLuTAKqWW03F9`
- `OBSIDIAN_VAULT_PATH=./obsidian-vault`

---

## 5. Troubleshooting

- **Wake Word shows `error` or `No microphone input device detected`**: Ensure `ffmpeg` and `ffplay` are installed and on your system `PATH`, and check Windows Settings → Privacy & security → Microphone access for desktop apps.
- **OpenCode model returns quota/billing error**: J.A.R.V.I.S. automatically falls back to Gemini API and surfaces a subtle notice in chat; switch to a free OpenCode model or top up OpenCode credits as needed.
- **Browser control fails to open Chrome**: `browserControlService.js` automatically falls back to Microsoft Edge (`channel: 'msedge'`) if Chrome is not found.
