# Ultimate-Jarvis

A full-stack **J.A.R.V.I.S.** AI Assistant featuring a 1:1 cyan-on-black HUD, dual-tier **Gemini API + OpenCode** routing, **always-on headless wake word (`"Jarvis"`) with rolling-transcript conversation jumping**, **Claude Code CLI** coding via OpenCode, **Windows App & Playwright Browser Control**, **concurrent multi-tasking**, natural **ElevenLabs** voice synthesis, **Obsidian** persistent memory, **MCP servers**, and modular **`SKILL.md` skills**.

## Highlights
- **1:1 Interactive HUD**: Audio-reactive SVG Arc Reactor, 35-bar cyan waveform, live host CPU/RAM/NET telemetry, and responsive multi-view layout.
- **Always-On Headless Wake Word & Conversation Jumping**: Continuously listens in the background via `ffmpeg` + VAD with a 3-minute rolling transcript ring buffer — say `"Jarvis"` mid-conversation (even with no browser tab open) and J.A.R.V.I.S. jumps right into the ongoing topic and responds via `ffplay`.
- **Dual-Tier Model Matrix**: Small tasks & STT via Gemini API; heavy tasks & coding via OpenCode (`https://opencode.ai/zen/v1`), synced across Chat, Voice UI, and Claude Code.
- **Natural Voice Pipeline**: `MediaRecorder` + Web Audio VAD + backend Gemini STT paired with ElevenLabs `eleven_multilingual_v2` prosody presets and adjustable pace (`0.75x`–`1.20x`).
- **App & Browser Control**: Launch/list/close Windows apps and navigate/click/type/read/scroll in Chrome/Edge via `playwright-core`.
- **Claude Code + Concurrent Multi-Tasking**: Dispatch multiple parallel Claude Code and AI tasks with live streaming logs in the **ACTIVE** tab.
- **Obsidian Memory, MCP & Skills**: Auto-curated Markdown memory vault (`obsidian-vault/`), stdio/HTTP MCP server support, and `SKILL.md` workflows.

## Quick Start

```powershell
# 1. Configure environment variables
cp .env.example .env

# 2. Install dependencies & build UI
npm install
npm run build

# 3. Launch J.A.R.V.I.S. (requires ffmpeg/ffplay on PATH for headless wake word)
npm start
# Or use the PowerShell launcher:
.\start-jarvis.ps1
```

Open **http://localhost:3456**.

## Documentation
- [Full Technical & User Documentary](DOCUMENTATION.md)
- [Agent & Developer Guide (AGY.md)](AGY.md)
