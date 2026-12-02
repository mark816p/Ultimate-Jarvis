import React, { useState, useRef, useEffect } from 'react';
import { Send, Mic, MicOff, Volume2, VolumeX, Trash2, Brain, Wrench, Sparkles } from 'lucide-react';
import ModelSelector from './ModelSelector';

export default function ChatPanel({
  messages,
  onSendMessage,
  onClearHistory,
  sending,
  settings,
  models,
  voices,
  omnirouteStatus,
  onUpdateSettings,
  onRefreshModels,
  refreshingModels,
  voiceState,
  onToggleMic,
  onSpeakText,
}) {
  const [input, setInput] = useState('');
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

  return (
    <div className="flex-1 flex flex-col max-w-6xl w-full mx-auto px-3 sm:px-6 py-3 gap-3 overflow-hidden">
      {/* Universal Model Selector (OmniRoute + Gemini API dropdowns) */}
      <ModelSelector
        settings={settings}
        models={models}
        omnirouteStatus={omnirouteStatus}
        onUpdateSettings={onUpdateSettings}
        onRefreshModels={onRefreshModels}
        refreshing={refreshingModels}
      />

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
              All systems operational. Select an Antigravity CLI model via OmniRoute or a Gemini API
              model above, or leave routing on Auto. Conversations are continuously archived in your
              Obsidian memory vault.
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
                  className={`max-w-[88%] sm:max-w-[78%] rounded-md px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? 'bg-[#072b3d]/80 border border-[#6ce5ff]/40 text-[#e4f9ff]'
                      : 'bg-[#02111a]/90 border border-[#5ce1ff]/20 text-[#cceeff]'
                  }`}
                >
                  {msg.content}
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
