import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  Mic,
  MicOff,
  Volume2,
  Trash2,
  Brain,
  Wrench,
  Sparkles,
  Copy,
  Check,
  Radio,
  Square,
  Plus,
} from 'lucide-react';
import ModelSelector from './ModelSelector';

function JarvisStarburst({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <g stroke="#d97757" strokeWidth="2.1" strokeLinecap="round">
        <line x1="12" y1="2.5" x2="12" y2="21.5" />
        <line x1="2.5" y1="12" x2="21.5" y2="12" />
        <line x1="5.2" y1="5.2" x2="18.8" y2="18.8" />
        <line x1="18.8" y1="5.2" x2="5.2" y2="18.8" />
        <line x1="8.2" y1="3.4" x2="15.8" y2="20.6" />
        <line x1="20.6" y1="8.2" x2="3.4" y2="15.8" />
      </g>
    </svg>
  );
}

function formatInline(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-[#2d2d2b] border border-white/10 font-mono text-[12.5px] text-[#f0a58d]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="my-3 rounded-xl border border-white/10 bg-[#161615] overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-1.5 bg-[#1e1e1d] border-b border-white/[0.06] text-[11px] font-mono text-[#9b9b99]">
        <span>{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 text-[#b4b4b2] hover:text-white cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-[12.5px] font-mono text-[#e5e5e3] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function MarkdownContent({ content }) {
  const segments = String(content || '').split(/(```[\s\S]*?```)/g);
  return (
    <div className="space-y-2.5">
      {segments.map((seg, idx) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const inner = seg.slice(3, -3);
          const nl = inner.indexOf('\n');
          const lang = nl > -1 ? inner.slice(0, nl).trim() : '';
          const code = nl > -1 ? inner.slice(nl + 1) : inner;
          return <CodeBlock key={idx} lang={lang} code={code} />;
        }

        const lines = seg.split('\n');
        return (
          <div key={idx} className="space-y-1.5">
            {lines.map((line, li) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={li} className="h-1" />;
              if (/^###\s+/.test(trimmed)) {
                return (
                  <h4 key={li} className="text-[14px] font-semibold text-white pt-1">
                    {formatInline(trimmed.replace(/^###\s+/, ''))}
                  </h4>
                );
              }
              if (/^##\s+/.test(trimmed)) {
                return (
                  <h3 key={li} className="text-[15.5px] font-semibold text-white pt-1.5">
                    {formatInline(trimmed.replace(/^##\s+/, ''))}
                  </h3>
                );
              }
              if (/^[-*•]\s+/.test(trimmed)) {
                return (
                  <div key={li} className="flex items-start gap-2 pl-1">
                    <span className="text-[#d97757] mt-[2px]">•</span>
                    <span>{formatInline(trimmed.replace(/^[-*•]\s+/, ''))}</span>
                  </div>
                );
              }
              if (/^\d+\.\s+/.test(trimmed)) {
                const m = trimmed.match(/^(\d+\.)\s+(.*)$/);
                return (
                  <div key={li} className="flex items-start gap-2 pl-1">
                    <span className="font-mono text-xs text-[#d97757] mt-[2px]">{m[1]}</span>
                    <span>{formatInline(m[2])}</span>
                  </div>
                );
              }
              return <p key={li}>{formatInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

const QUICK_PROMPTS = [
  {
    label: 'Code with Claude',
    text: 'Use Claude Code in the background to inspect this project and summarize improvements.',
  },
  {
    label: 'Open Browser',
    text: 'Open https://github.com/mark816p/Ultimate-Jarvis in the controlled browser and summarize it.',
  },
  {
    label: 'Connect MCP',
    text: 'List my MCP servers or connect me to an active MCP integration.',
  },
  {
    label: 'Run Parallel Tasks',
    text: 'Run two parallel background AI tasks: one comparing Redis vs SQLite caching, and one drafting a 5-point productivity checklist.',
  },
];

export default function ChatPanel({
  messages,
  conversations = [],
  activeConversationId = 'main',
  onSwitchConversation,
  onCreateConversation,
  onDeleteConversation,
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
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const quickRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    if (!showQuickMenu) return;
    const onDocClick = (e) => {
      if (quickRef.current && !quickRef.current.contains(e.target)) {
        setShowQuickMenu(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [showQuickMenu]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const clean = input.trim();
    if (!clean || sending) return;
    setInput('');
    onSendMessage(clean);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const rollingEntries = wakeStatus?.rollingTranscript || [];

  const renderComposer = (centered = false) => (
    <form
      onSubmit={handleSubmit}
      className={`workspace-composer w-full px-4 pt-3.5 pb-2.5 transition-all ${
        centered ? 'max-w-[680px]' : 'max-w-3xl mx-auto'
      }`}
    >
      <textarea
        rows={centered ? 2 : 1}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="How can I help you today?"
        className="w-full bg-transparent text-[15px] text-[#ececec] placeholder-[#8e8e8b] resize-none focus:outline-none leading-relaxed max-h-40"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        {/* Left Composer Controls */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div ref={quickRef} className="relative">
            <button
              type="button"
              onClick={() => setShowQuickMenu((v) => !v)}
              title="Quick capabilities"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#b4b4b2] hover:text-white hover:bg-[#353533] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            {showQuickMenu && (
              <div
                className={`absolute left-0 z-40 w-56 rounded-xl bg-[#262625] border border-white/[0.12] shadow-2xl p-1.5 space-y-0.5 ${
                  centered ? 'top-full mt-2' : 'bottom-full mb-2'
                }`}
              >
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp.label}
                    type="button"
                    onClick={() => {
                      setInput(qp.text);
                      setShowQuickMenu(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[#d4d4d2] hover:bg-[#353533] hover:text-white cursor-pointer"
                  >
                    {qp.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center bg-[#212120] border border-white/[0.06] rounded-lg p-0.5 text-[11px]">
            {[
              { id: 'auto', label: 'Auto' },
              { id: 'opencode', label: 'OpenCode' },
              { id: 'gemini', label: 'Gemini' },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => onUpdateSettings({ provider: mode.id })}
                className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                  (settings?.provider || 'auto') === mode.id
                    ? 'bg-[#353533] text-[#ececec] font-medium'
                    : 'text-[#8e8e8b] hover:text-[#d4d4d2]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] transition-colors cursor-pointer ${
              showTranscript
                ? 'bg-[#353533] text-[#ececec]'
                : 'text-[#9b9b99] hover:text-[#ececec] hover:bg-[#353533]'
            }`}
            title="Show/hide headless wake word rolling transcript"
          >
            <Radio
              className={`w-3 h-3 ${
                wakeStatus?.enabled ? 'text-emerald-400' : 'text-[#7c7c7a]'
              }`}
            />
            <span className="hidden sm:inline">Transcript ({rollingEntries.length})</span>
          </button>
        </div>

        {/* Right Composer Controls: Model Picker, Mic, Send */}
        <div className="flex items-center gap-1.5">
          <ModelSelector
            settings={settings}
            models={models}
            voices={voices}
            opencodeStatus={opencodeStatus}
            onUpdateSettings={onUpdateSettings}
            onRefreshModels={onRefreshModels}
            refreshing={refreshingModels}
            popoverPlacement={centered ? 'bottom' : 'top'}
          />

          <button
            type="button"
            onClick={onToggleMic}
            title="Dictate via Voice"
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              voiceState === 'listening'
                ? 'bg-[#d97757]/25 text-[#f0a58d] ring-1 ring-[#d97757]'
                : 'text-[#b4b4b2] hover:text-white hover:bg-[#353533]'
            }`}
          >
            {voiceState === 'listening' ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <button
            type="submit"
            disabled={!input.trim() || sending}
            aria-label="Send message"
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
              input.trim() && !sending
                ? 'bg-[#d97757] hover:bg-[#e28567] text-white'
                : 'bg-[#353533] text-[#7c7c7a] cursor-not-allowed'
            }`}
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </div>
      </div>
    </form>
  );

  const renderRollingDrawer = (maxWidthClass) =>
    showTranscript && (
      <div
        className={`${maxWidthClass} w-full mx-auto rounded-xl bg-[#1b1b1a] border border-white/[0.08] px-3.5 py-2.5 text-xs space-y-2`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#b4b4b2]">
            <Radio
              className={`w-3.5 h-3.5 ${
                wakeStatus?.enabled ? 'text-emerald-400 animate-pulse' : 'text-[#7c7c7a]'
              }`}
            />
            <span>
              Always-On Wake ("Jarvis"):{' '}
              <strong className="text-[#ececec]">
                {wakeStatus?.enabled ? (wakeStatus?.state || 'listening') : 'off'}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleWake}
              className="px-2 py-0.5 rounded bg-[#2b2b2a] hover:bg-[#353533] text-[11px] text-[#ececec] cursor-pointer"
            >
              {wakeStatus?.enabled ? 'Disable' : 'Enable'}
            </button>
            {rollingEntries.length > 0 && (
              <button
                type="button"
                onClick={onClearWakeTranscript}
                className="text-[11px] text-[#9b9b99] hover:text-rose-300 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto workspace-scroll">
          {rollingEntries.length === 0 ? (
            <span className="text-[11px] text-[#7c7c7a]">
              Listening continuously for ambient context. Say "Jarvis" anytime to jump in.
            </span>
          ) : (
            rollingEntries.map((item) => (
              <span
                key={item.id}
                className={`px-2 py-0.5 rounded-md border text-[11px] ${
                  item.triggered
                    ? 'border-[#d97757]/50 bg-[#d97757]/15 text-[#f4d3c8]'
                    : 'border-white/[0.08] bg-[#252524] text-[#b4b4b2]'
                }`}
              >
                <strong className="uppercase mr-1 text-[10px] text-[#d97757]">
                  {item.role}:
                </strong>
                {item.text}
              </span>
            ))
          )}
        </div>
      </div>
    );

  // --- Empty State (Claude / ChatGPT Centered Greeting) ---
  if (messages.length === 0 && !sending) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-4 py-8 overflow-y-auto workspace-scroll">
        <div className="w-full max-w-[680px] flex flex-col items-center gap-6 -mt-8">
          <div className="flex items-center gap-3.5 text-center">
            <JarvisStarburst className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
            <h1 className="font-serif-display text-3xl sm:text-[42px] font-normal tracking-tight text-[#ececec]">
              At your service, Sir
            </h1>
          </div>

          {renderComposer(true)}
          {renderRollingDrawer('max-w-[680px]')}

          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-[#8e8e8b]">
            <span className="inline-flex items-center gap-1">
              <Brain className="w-3.5 h-3.5 text-emerald-400" />
              Obsidian Memory Active
            </span>
            <span>·</span>
            <span>Say "Jarvis" anytime to speak or control the app</span>
          </div>

          {conversations.length > 1 && (
            <div className="flex items-center gap-2 text-xs text-[#9b9b99]">
              <span>Thread:</span>
              <select
                value={activeConversationId}
                onChange={(e) => onSwitchConversation?.(e.target.value)}
                className="bg-[#282827] border border-white/[0.1] rounded-lg px-2.5 py-1 text-xs text-[#ececec] focus:outline-none focus:border-[#d97757]"
              >
                {conversations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.messageCount})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- Active Conversation State ---
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Subtle Top Utility Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-2.5 border-b border-white/[0.06] text-xs text-[#9b9b99]">
        <div className="flex items-center gap-2.5 min-w-0">
          <select
            value={activeConversationId}
            onChange={(e) => onSwitchConversation?.(e.target.value)}
            aria-label="Persistent conversation thread"
            className="bg-[#282827] border border-white/[0.1] rounded-lg px-2.5 py-1 text-xs font-medium text-[#ececec] focus:outline-none focus:border-[#d97757] max-w-[240px]"
          >
            {conversations.length === 0 ? (
              <option value={activeConversationId}>Main Conversation</option>
            ) : (
              conversations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.messageCount})
                </option>
              ))
            )}
          </select>
          {onCreateConversation && (
            <button
              type="button"
              onClick={onCreateConversation}
              title="New persistent conversation thread"
              className="px-2 py-1 rounded-lg bg-[#282827] hover:bg-[#353533] border border-white/[0.08] text-[11px] text-[#f0a58d] inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              New
            </button>
          )}
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-emerald-400/90">
            <Brain className="w-3 h-3" />
            Persistent + Obsidian
          </span>
          {wakeStatus?.state === 'speaking' && (
            <button
              type="button"
              onClick={onStopWakeSpeaking}
              className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[11px] flex items-center gap-1 cursor-pointer"
            >
              <Square className="w-2.5 h-2.5" /> Stop Voice
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {conversations.length > 1 && onDeleteConversation && (
            <button
              type="button"
              onClick={() => onDeleteConversation(activeConversationId)}
              className="px-2 py-1 rounded-lg hover:bg-[#2b2b2a] text-[#9b9b99] hover:text-rose-300 transition-colors cursor-pointer text-[11px]"
            >
              Delete thread
            </button>
          )}
          <button
            type="button"
            onClick={onClearHistory}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#2b2b2a] text-[#9b9b99] hover:text-rose-300 transition-colors cursor-pointer text-[11px]"
          >
            <Trash2 className="w-3 h-3" />
            Clear chat
          </button>
        </div>
      </div>

      {/* Scrollable Message Thread */}
      <div className="flex-1 overflow-y-auto workspace-scroll px-4 sm:px-6 py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            if (isUser) {
              return (
                <div key={msg.id} className="flex flex-col items-end">
                  <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl bg-[#2f2f2d] px-4 py-2.5 text-[14.5px] text-[#ececec] leading-relaxed whitespace-pre-wrap">
                    {msg.content}
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-full bg-[#2a2a28] border border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
                  <JarvisStarburst className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="text-[14.5px] text-[#e5e5e3] leading-relaxed">
                    <MarkdownContent content={msg.content} />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-[#8e8e8b]">
                    {msg.model && (
                      <span className="px-2 py-0.5 rounded-md bg-[#282827] border border-white/[0.07] text-[#b4b4b2] font-mono text-[10.5px]">
                        {msg.provider} · {msg.model}
                      </span>
                    )}
                    {Array.isArray(msg.activeSkills) &&
                      msg.activeSkills.map((sk) => (
                        <span
                          key={sk.id || sk.slug}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-400/25 text-amber-200 text-[10.5px]"
                        >
                          <Sparkles className="w-2.5 h-2.5" />/{sk.slug}
                        </span>
                      ))}
                    {Array.isArray(msg.toolCalls) &&
                      msg.toolCalls.map((tc, i) => (
                        <span
                          key={`${tc.name}-${i}`}
                          title={tc.preview}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-400/25 text-emerald-300 text-[10.5px]"
                        >
                          <Wrench className="w-2.5 h-2.5" />
                          {tc.server}:{tc.name}
                        </span>
                      ))}
                    {msg.latencyMs != null && msg.latencyMs > 0 && <span>{msg.latencyMs}ms</span>}
                    <button
                      type="button"
                      onClick={() => onSpeakText(msg.content)}
                      title="Speak with ElevenLabs"
                      className="text-[#9b9b99] hover:text-[#ececec] cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {msg.fallbackNotice && (
                    <div className="text-[11px] text-amber-300/80">{msg.fallbackNotice}</div>
                  )}
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex items-center gap-3 text-sm text-[#b4b4b2]">
              <div className="w-7 h-7 rounded-full bg-[#2a2a28] border border-white/[0.08] flex items-center justify-center">
                <JarvisStarburst className="w-4 h-4 animate-spin" />
              </div>
              <span>Thinking...</span>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      {/* Bottom Sticky Composer */}
      <div className="px-4 sm:px-6 pb-4 pt-2 space-y-2">
        {renderRollingDrawer('max-w-3xl')}
        {renderComposer(false)}
      </div>
    </div>
  );
}
