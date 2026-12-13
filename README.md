# Ultimate-Jarvis

A full-stack **J.A.R.V.I.S.** AI Assistant featuring a 1:1 cyan-on-black HUD, dual-tier **Gemini API + OpenCode** routing, **always-on headless wake word (`"Jarvis"`) with rolling-transcript conversation jumping**, **Claude Code CLI** coding via OpenCode, **Windows App & Playwright Browser Control**, **concurrent multi-tasking**, natural **ElevenLabs** voice synthesis, **Obsidian** persistent memory, **MCP servers**, and modular **`SKILL.md` skills**.

## Highlights
- **OpenBot Full Workspace Parity (v2.9.0)**: Dedicated per-agent & Shared workspaces (`team__share_file`), crash-safe persistent FIFO task queue, Human-in-the-Loop Approval Inbox (`safe` / `strict` / `auto`), per-thread context auto-compacting, hot-swappable per-agent provider/model switcher, and built-in Agent/Skill Marketplace + GitHub `SKILL.md` URL importer — with **Chat**, **Manager**, and **Voice ORB** synchronized in real time.
- **Unified Top Bar & Dual Theme**: Seamless 60fps transitions from the 1:1 cyan-on-black Arc Reactor HUD Orb to Warm Dark Claude/ChatGPT workspace tabs (`Chat`, `Active Tasks`, `Tasks`, `Stats`, `Memory`, `Tools`).
- **Instant Hybrid Voice + Reflexes (v2.7.0)**:
  - Instant `"Hey Jarvis"` wake-word detection via **openWakeWord** (`onnx`) paired with a **webrtcvad** endpointing frontend (300ms hangover, zero RMS-noise stalls).
  - Browser-side **Silero VAD v5** (`@ricky0123/vad-web` AudioWorklet) + raw 16kHz PCM `/api/stt` upload + parallel Web Speech interim streaming.
  - **Streaming Sentence-Level TTS**: `/api/chat/stream` tokens chunked at sentence boundaries directly into an eager ElevenLabs `eleven_flash_v2_5` prefetch queue / single `ffplay` pipe, backed by fast `gemini-flash-lite-latest` voice routing.
  - Python voice dependencies are listed in `server/requirements-voice.txt` (`pip install -r server/requirements-voice.txt`).
- **Always-On Headless Wake Word & Conversation Jumping**: Continuously listens in the background via `ffmpeg` + VAD with a 45s fresh rolling transcript window and phonetic `"Jarvis"` hotword correction.
- **Every-Turn Obsidian Memory**: Immediate synchronous writes to `Memory/Conversation-Memory.md` and `Daily/YYYY-MM-DD.md` plus async curation into `Memory/Facts.md`, `Profile/User-Profile.md`, and `Knowledge/*.md`.
- **Desktop & Knowledge Tools**: Live weather (`jarvis__get_weather`), Wikipedia/DDG info (`jarvis__web_search_info`), real system diagnostics (`jarvis__system_diagnostics`), clipboard (`jarvis__clipboard_manage`), Windows apps, Playwright browser, Claude Code, MCP, and local Ollama auto-discovery.

## Quick Start

```powershell
# 1. Configure environment variables
cp .env.example .env

# 2. Install dependencies & build UI
npm install
npm run build

# 3. Launch J.A.R.V.I.S. as a native desktop app (Tauri v2 + WebView2, no Electron; requires Rust cargo & ffmpeg/ffplay)
npm run desktop
# Or build the desktop executable explicitly:
npm run desktop:build
# Or use the PowerShell launcher:
.\start-jarvis.ps1
```

Or run the headless backend only with `npm start` and open **http://localhost:3456**.

## Documentation
- [Full Technical & User Documentary](DOCUMENTATION.md)
- [Agent & Developer Guide (AGY.md)](AGY.md)
