import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Trash2,
  Brain,
  Wrench,
  Sparkles,
  Copy,
  Check,
  Radio,
  Square,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import ModelSelector from './ModelSelector';

function formatInline(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-[#e6f9ff]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-[#041d2b] border border-[#5ce1ff]/25 font-mono-hud text-[12px] text-[#8ef2ff]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="my-2 rounded border border-[#5ce1ff]/25 bg-[#01090f] overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1 bg-[#031622] border-b border-[#5ce1ff]/20 text-[10px] font-mono-hud text-[#7ab8cc]">
        <span>{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[#8ef2ff] hover:text-white cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
          {copied ? 'COPIED' : 'COPY'}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-xs font-mono-hud text-[#d4f5ff] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function MarkdownContent({ content }) {
  const segments = String(content || '').split(/(```[\s\S]*?```)/g);
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {segments.map((seg, idx) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const inner = seg.slice(3, -3);
          const nlIdx = inner.indexOf('\n');
          const lang = nlIdx >= 0 ? inner.slice(0, nlIdx).trim() : '';
          const code = nlIdx >= 0 ? inner.slice(nlIdx + 1) : inner;
          return <CodeBlock key={idx} lang={lang} code={code} />;
        }

        const lines = seg.split('\n');
        return (
          <div key={idx} className="space-y-1">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lIdx} className="h-1.5" />;
              if (/^#{1,3}\s+/.test(trimmed)) {
                return (
                  <div
                    key={lIdx}
                    className="font-orbitron text-xs tracking-wider text-[#9ef2ff] pt-1"
                  >
                    {formatInline(trimmed.replace(/^#{1,3}\s+/, ''))}
                  </div>
                );
              }
              if (/^[-*]\s+/.test(trimmed)) {
                return (
                  <div key={lIdx} className="flex gap-2 pl-1">
                    <span className="text-[#6ce5ff]">•</span>
                    <span>{formatInline(trimmed.replace(/^[-*]\s+/, ''))}</span>
                  </div>
                );
              }
              return <p key={lIdx}>{formatInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

const QUICK_PROMPTS = [
  { label: 'Code with Claude', text: 'Use Claude Code to ' },
  { label: 'Open Browser', text: 'Open https://github.com in the browser and summarize what you see.' },
  { label: 'Launch App', text: 'Open VS Code for me.' },
  { label: 'Run Parallel Tasks', text: 'Run two parallel background tasks: 1) ' },
];

export default function ChatPanel({
  messages,
  onSendMessage,
  onClearHistory,
  sending,
  settings,
  models,
  voices,
  opencodeStatus,
  wakeStatus,
  onToggleWake,
  onStopWakeSpeaking,
  onClearWakeTranscript,
  onUpdateSettings,
  onRefreshModels,
  refreshingModels,
  voiceState,
  onToggleMic,
  onSpeakText,
}) {
  const [input, setInput] = useState('');
  const [showTranscript, setShowTranscript] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const clean = input.trim();
    if (!clean || sending) return;
    setInput('');
    onSendMessage(clean);
  };

  const rollingEntries = wakeStatus?.rollingTranscript || [];

  return (
    <div className="flex-1 flex flex-col max-w-6xl w-full mx-auto px-3 sm:px-6 py-3 gap-3 overflow-hidden">
      {/* Universal Model Selector (OpenCode + Gemini API dropdowns) */}
      <ModelSelector
        settings={settings}
        models={models}
        opencodeStatus={opencodeStatus}
        onUpdateSettings={onUpdateSettings}
        onRefreshModels={onRefreshModels}
        refreshing={refreshingModels}
      />

      {/* Always-On Wake Word & Rolling Transcript Bar */}
      <div className="rounded border border-[#5ce1ff]/25 bg-[#020f18]/85 px-3 py-1.5 text-[11px] font-mono-hud">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Radio
              className={`w-3.5 h-3.5 shrink-0 ${
                wakeStatus?.enabled
                  ? wakeStatus?.state === 'speaking'
                    ? 'text-emerald-400 animate-pulse'
                    : 'text-[#6ce5ff] animate-pulse'
                  : 'text-[#6daec2]/50'
              }`}
            />
            <span className="text-[10px] font-orbitron tracking-[0.14em] text-[#9de8ff] whitespace-nowrap">
              WAKE ("JARVIS"):
            </span>
            <button
              type="button"
              onClick={onToggleWake}
              className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer transition-all ${
                wakeStatus?.enabled
                  ? 'border-[#6ce5ff]/60 bg-[#05293b] text-[#9ef5ff]'
                  : 'border-[#5ce1ff]/20 bg-[#03121c] text-[#7ab8cc]'
              }`}
            >
              {wakeStatus?.enabled ? (wakeStatus?.state || 'LISTENING').toUpperCase() : 'OFF'}
            </button>
            {wakeStatus?.device && (
              <span className="hidden md:inline text-[10px] text-[#6daec2]/75 truncate max-w-[200px]">
                {wakeStatus.device}
              </span>
            )}
            {wakeStatus?.state === 'speaking' && (
              <button
                type="button"
                onClick={onStopWakeSpeaking}
                className="px-2 py-0.5 rounded border border-rose-400/50 bg-rose-950/50 text-rose-200 text-[10px] flex items-center gap-1 cursor-pointer"
              >
                <Square className="w-2.5 h-2.5" /> STOP
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              className="flex items-center gap-1 text-[10px] text-[#8ad8ee] hover:text-white cursor-pointer"
            >
              <span>ROLLING TRANSCRIPT ({rollingEntries.length})</span>
              {showTranscript ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
            {rollingEntries.length > 0 && (
              <button
                type="button"
                onClick={onClearWakeTranscript}
                className="text-[10px] text-[#7ab8cc]/75 hover:text-rose-300 cursor-pointer"
              >
                CLEAR
              </button>
            )}
          </div>
        </div>

        {showTranscript && (
          <div className="mt-2 pt-2 border-t border-[#5ce1ff]/15 flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {rollingEntries.length === 0 ? (
              <span className="text-[10px] text-[#6daec2]/65">
                Listening continuously for ambient context. Say "Jarvis" anytime to jump in.
              </span>
            ) : (
              rollingEntries.map((item) => (
                <span
                  key={item.id}
                  className={`px-2 py-0.5 rounded border text-[10px] ${
                    item.triggered
                      ? 'border-[#6ce5ff]/55 bg-[#06293a] text-[#b8f4ff]'
                      : 'border-[#5ce1ff]/20 bg-[#03141f] text-[#8ad8ee]/85'
                  }`}
                >
                  <strong className="uppercase mr-1 text-[9px] text-[#6ce5ff]">
                    {item.role}:
                  </strong>
                  {item.text}
                </span>
              ))
            )}
          </div>
        )}
      </div>

      {/* Voice & Obsidian Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-mono-hud text-[#7ab8cc]">
        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={() => onUpdateSettings({ voiceAutoSpeak: !settings?.voiceAutoSpeak })}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#5ce1ff]/25 bg-[#03121c]/70 hover:border-[#6ce5ff]/60 text-[#9de8ff] cursor-pointer"
          >
            {settings?.voiceAutoSpeak ? (
              <Volume2 className="w-3.5 h-3.5 text-[#6ce5ff]" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-[#7ab8cc]/60" />
            )}
            AUTO-SPEAK: {settings?.voiceAutoSpeak ? 'ON' : 'OFF'}
          </button>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#7ab8cc]/75">VOICE:</span>
            <select
              value={settings?.voiceId || 'onwK4e9ZLuTAKqWW03F9'}
              onChange={(e) => onUpdateSettings({ voiceId: e.target.value })}
              className="bg-[#03131d] border border-[#5ce1ff]/25 rounded px-2 py-0.5 text-[11px] text-[#c8f3ff] focus:outline-none focus:border-[#6ce5ff]"
            >
              {(voices || []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.accent})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#7ab8cc]/75">CADENCE:</span>
            <select
              value={settings?.voicePreset || 'natural'}
              onChange={(e) => onUpdateSettings({ voicePreset: e.target.value })}
              className="bg-[#03131d] border border-[#5ce1ff]/25 rounded px-2 py-0.5 text-[11px] text-[#c8f3ff] focus:outline-none focus:border-[#6ce5ff]"
            >
              <option value="natural">Natural (Dynamic)</option>
              <option value="cinematic">Cinematic (Dramatic)</option>
              <option value="crisp">Crisp (Concise)</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#7ab8cc]/75">
              PACE {Number(settings?.voiceSpeed ?? 1.06).toFixed(2)}x:
            </span>
            <input
              type="range"
              min="0.75"
              max="1.20"
              step="0.02"
              value={settings?.voiceSpeed ?? 1.06}
              onChange={(e) => onUpdateSettings({ voiceSpeed: Number(e.target.value) })}
              className="w-20 accent-[#5ce1ff] cursor-pointer"
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1 text-[10px] text-emerald-300/80">
            <Brain className="w-3.5 h-3.5" />
            OBSIDIAN MEMORY ACTIVE
          </span>
          {messages.length > 0 && (
            <button
              onClick={onClearHistory}
              className="flex items-center gap-1 px-2 py-1 rounded border border-rose-400/30 text-rose-300/80 hover:bg-rose-500/10 cursor-pointer text-[10px]"
            >
              <Trash2 className="w-3 h-3" />
              CLEAR
            </button>
          )}
        </div>
      </div>

      {/* Chat Messages Area */}
      <div className="flex-1 hud-panel rounded-md p-4 overflow-y-auto space-y-4 min-h-[260px]">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-10">
            <div className="font-orbitron text-lg tracking-[0.25em] text-[#8ef2ff] mb-2">
              AT YOUR SERVICE, SIR.
            </div>
            <p className="text-sm text-[#7ab8cc]/80 max-w-md">
              All systems operational. Select an OpenCode model or a Gemini API model above, or
              leave routing on Auto. Conversations are continuously archived in your Obsidian memory
              vault.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] sm:max-w-[78%] rounded-md px-4 py-2.5 text-sm leading-relaxed ${
                    isUser
                      ? 'bg-[#072b3d]/80 border border-[#6ce5ff]/40 text-[#e4f9ff] whitespace-pre-wrap'
                      : 'bg-[#02111a]/90 border border-[#5ce1ff]/20 text-[#cceeff]'
                  }`}
                >
                  {isUser ? msg.content : <MarkdownContent content={msg.content} />}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-mono-hud text-[#6daec2]/75">
                  <span>{isUser ? 'USER' : 'J.A.R.V.I.S.'}</span>
                  {msg.model && (
                    <span className="px-1.5 py-0.5 rounded bg-[#041a26] border border-[#5ce1ff]/20 text-[#8ad8ee]">
                      {msg.provider} · {msg.model}
                    </span>
                  )}
                  {Array.isArray(msg.activeSkills) &&
                    msg.activeSkills.map((sk) => (
                      <span
                        key={sk.id || sk.slug}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-400/30 text-amber-200"
                      >
                        <Sparkles className="w-2.5 h-2.5" />/{sk.slug}
                      </span>
                    ))}
                  {Array.isArray(msg.toolCalls) &&
                    msg.toolCalls.map((tc, i) => (
                      <span
                        key={`${tc.name}-${i}`}
                        title={tc.preview}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-400/30 text-emerald-200"
                      >
                        <Wrench className="w-2.5 h-2.5" />
                        {tc.server}:{tc.name}
                      </span>
                    ))}
                  {msg.latencyMs && <span>{msg.latencyMs}ms</span>}
                  {!isUser && (
                    <button
                      onClick={() => onSpeakText(msg.content)}
                      title="Speak with ElevenLabs"
                      className="text-[#6ce5ff] hover:text-white cursor-pointer"
                    >
                      <Volume2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {msg.fallbackNotice && (
                  <div className="mt-0.5 text-[10px] text-amber-300/80 font-mono-hud">
                    {msg.fallbackNotice}
                  </div>
                )}
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs font-orbitron tracking-[0.2em] text-[#6ce5ff] animate-pulse">
            J.A.R.V.I.S. IS ANALYZING...
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Quick Capability Chips */}
      <div className="flex flex-wrap items-center gap-1.5 px-1">
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp.label}
            type="button"
            onClick={() => setInput(qp.text)}
            className="px-2.5 py-1 rounded-full border border-[#5ce1ff]/20 bg-[#03121b]/70 hover:border-[#6ce5ff]/55 text-[10px] font-mono-hud text-[#8ad8ee] hover:text-[#d6f6ff] transition-all cursor-pointer"
          >
            + {qp.label}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleMic}
          title="Dictate via Voice"
          className={`p-3 rounded-md border transition-all cursor-pointer ${
            voiceState === 'listening'
              ? 'border-[#6ce5ff] bg-[#00b4e6]/25 text-white shadow-[0_0_16px_rgba(92,225,255,0.5)]'
              : 'border-[#5ce1ff]/30 bg-[#03131d] text-[#8ad8ee] hover:border-[#6ce5ff]'
          }`}
        >
          {voiceState === 'listening' ? (
            <MicOff className="w-4 h-4" />
          ) : (
            <Mic className="w-4 h-4" />
          )}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Address J.A.R.V.I.S. (Enter to transmit)..."
          className="flex-1 bg-[#03121b] border border-[#5ce1ff]/30 rounded-md px-4 py-2.5 text-sm text-[#dcf6ff] placeholder-[#5e96aa]/60 focus:outline-none focus:border-[#6ce5ff]"
        />

        <button
          type="submit"
          disabled={!input.trim() || sending}
          className="px-4 py-2.5 rounded-md border border-[#6ce5ff]/60 bg-[#062a3d] hover:bg-[#093d57] text-[#b8f4ff] font-orbitron text-xs tracking-[0.16em] flex items-center gap-2 transition-all cursor-pointer disabled:opacity-45"
        >
          <Send className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">SEND</span>
        </button>
      </form>
    </div>
  );
}
