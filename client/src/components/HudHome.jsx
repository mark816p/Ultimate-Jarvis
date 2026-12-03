import React from 'react';
import { Mic, MicOff, MessageSquare } from 'lucide-react';
import ArcReactor from './ArcReactor';

/**
 * 1:1 JARVIS Main HUD matching the reference image with:
 * - "MAKE YOUR OWN" removed and seamlessly blended
 * - "BUILT BY YOU, POWERED BY INTELLIGENCE." removed and seamlessly blended
 */
export default function HudHome({
  voiceState,
  transcript,
  replyText,
  voiceError,
  audioLevel,
  onToggleMic,
  onOpenChat,
  opencodeStatus,
  wakeStatus,
  onToggleWake,
}) {
  const isListening = voiceState === 'listening';
  const isSpeaking = voiceState === 'speaking';
  const isTranscribing = voiceState === 'transcribing';
  const isProcessing = voiceState === 'processing';

  let voiceModuleLabel = 'ACTIVE';
  if (isListening) voiceModuleLabel = 'LISTENING';
  else if (isTranscribing) voiceModuleLabel = 'TRANSCRIBING';
  else if (isProcessing) voiceModuleLabel = 'ANALYZING';
  else if (isSpeaking) voiceModuleLabel = 'SPEAKING';

  return (
    <div className="relative flex-1 flex items-center justify-center px-4 sm:px-10 py-6 lg:py-4 overflow-y-auto lg:overflow-hidden">
      {/* Left & Right Framing Bracket Rails (1:1) */}
      <div className="pointer-events-none hidden sm:block absolute left-5 top-4 bottom-4 w-4 border-l border-t border-b border-[#5ce1ff]/25" />
      <div className="pointer-events-none hidden sm:block absolute right-5 top-4 bottom-4 w-4 border-r border-t border-b border-[#5ce1ff]/25" />

      <div className="w-full max-w-[1360px] grid grid-cols-1 lg:grid-cols-12 items-center gap-8 lg:gap-4">
        {/* LEFT COLUMN: JARVIS + Divider + VOICE ASSISTANT + Mic Button */}
        <div className="lg:col-span-4 flex flex-col items-center lg:items-start justify-center lg:pl-10 z-10">
          {/* Bold spaced JARVIS title — cleanly blended without "MAKE YOUR OWN" above */}
          <h1 className="font-orbitron text-4xl sm:text-5xl xl:text-[56px] font-medium tracking-[0.28em] text-[#8beeff] hud-text-glow leading-none select-none">
            JARVIS
          </h1>

          {/* Thin cyan horizontal line with glowing right dot */}
          <div className="w-full max-w-[330px] flex items-center my-4">
            <div className="flex-1 h-px bg-gradient-to-r from-[#6ce5ff]/80 via-[#6ce5ff]/55 to-[#6ce5ff]/85" />
            <span className="h-[5px] w-[5px] rounded-full bg-[#8ef2ff] shadow-[0_0_8px_#6ce5ff]" />
          </div>

          {/* VOICE ASSISTANT subtitle */}
          <div className="font-rajdhani text-sm sm:text-base tracking-[0.42em] text-[#c2f0ff]/85 uppercase select-none">
            VOICE ASSISTANT
          </div>

          {/* Circular Microphone Button — cleanly blended without "BUILT BY YOU..." text */}
          <div className="mt-7 flex items-center gap-4">
            <button
              onClick={onToggleMic}
              aria-label="Toggle voice assistant microphone"
              className={`relative w-14 h-14 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                isListening
                  ? 'border border-[#6ce5ff] bg-[#00b4e6]/25 shadow-[0_0_26px_rgba(92,225,255,0.65)] scale-105'
                  : isSpeaking
                  ? 'border border-emerald-400/80 bg-emerald-500/15 shadow-[0_0_22px_rgba(52,211,153,0.45)]'
                  : 'border border-[#5ce1ff]/45 bg-[#041520]/80 hover:border-[#7ae9ff] hover:shadow-[0_0_20px_rgba(92,225,255,0.38)]'
              }`}
            >
              <span className="absolute inset-1 rounded-full border border-[#5ce1ff]/25 pointer-events-none" />
              {isListening && (
                <span className="absolute -inset-2 rounded-full border border-[#6ce5ff]/50 animate-ping pointer-events-none" />
              )}
              {isListening ? (
                <MicOff className="w-5 h-5 text-[#9ef5ff]" />
              ) : (
                <Mic className="w-5 h-5 text-[#88ecff]" />
              )}
            </button>

            <button
              onClick={onOpenChat}
              className="flex items-center gap-2 px-3.5 py-2 rounded-full border border-[#5ce1ff]/25 bg-[#03121c]/65 text-[11px] font-orbitron tracking-[0.18em] text-[#8ad8ee] hover:border-[#6ce5ff]/60 hover:text-[#c7f5ff] transition-all cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              OPEN CHAT
            </button>
          </div>

          {/* Subtle transient live caption when interacting */}
          {(transcript || replyText || voiceError) && (
            <div className="mt-5 w-full max-w-[360px] rounded border border-[#5ce1ff]/20 bg-[#020d14]/85 px-3.5 py-2.5 text-xs leading-relaxed">
              {voiceError ? (
                <p className="text-rose-300">{voiceError}</p>
              ) : (
                <>
                  {transcript && (
                    <p className="text-[#7ec9de]/80">
                      <span className="font-orbitron text-[9px] tracking-widest text-[#6ce5ff] mr-2">
                        YOU:
                      </span>
                      {transcript}
                    </p>
                  )}
                  {replyText && (
                    <p className="text-[#d6f6ff] mt-1 line-clamp-3">
                      <span className="font-orbitron text-[9px] tracking-widest text-[#6ce5ff] mr-2">
                        JARVIS:
                      </span>
                      {replyText}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* CENTER COLUMN: Concentric Arc Reactor */}
        <div className="lg:col-span-4 flex items-center justify-center z-10">
          <ArcReactor
            voiceState={voiceState}
            audioLevel={audioLevel}
            onClick={onToggleMic}
          />
        </div>

        {/* RIGHT COLUMN: SYSTEM STATUS Panel (1:1) */}
        <div className="lg:col-span-4 flex items-center justify-center lg:justify-end lg:pr-10 z-10">
          <div className="relative w-full max-w-[295px] hud-panel rounded-[3px] px-5 py-4">
            {/* Corner Accent Ticks */}
            <span className="pointer-events-none absolute -top-px -left-px w-2.5 h-2.5 border-t border-l border-[#8ef2ff]" />
            <span className="pointer-events-none absolute -bottom-px -right-px w-2.5 h-2.5 border-b border-r border-[#8ef2ff]" />

            {/* Top-right 3 dots */}
            <div className="flex items-center justify-between mb-3.5">
              <span className="font-orbitron text-[10px] tracking-[0.22em] text-[#8ad8ee]/85">
                SYSTEM STATUS
              </span>
              <div className="flex items-center gap-1">
                <span className="w-[3px] h-[3px] bg-[#7ae9ff]/80" />
                <span className="w-[3px] h-[3px] bg-[#7ae9ff]/55" />
                <span className="w-[3px] h-[3px] bg-[#7ae9ff]/35" />
              </div>
            </div>

            <div className="space-y-2.5 text-[11px] font-mono-hud tracking-[0.12em]">
              <div className="flex items-center justify-between">
                <span className="text-[#7bbad0]/75">POWER CORE</span>
                <span className="text-[#c8f4ff]">100%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#7bbad0]/75">SYSTEMS</span>
                <span className="text-[#8ef2ff]">
                  {opencodeStatus?.status === 'ready' ? 'ONLINE' : 'STANDBY'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#7bbad0]/75">NETWORK</span>
                <span className="text-[#c8f4ff]">SECURE</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#7bbad0]/75">VOICE MODULE</span>
                <span
                  className={
                    isListening || isSpeaking ? 'text-[#8ef2ff] animate-pulse' : 'text-[#c8f4ff]'
                  }
                >
                  {voiceModuleLabel}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1.5 border-t border-[#5ce1ff]/15">
                <span className="text-[#7bbad0]/75">WAKE ("JARVIS")</span>
                <button
                  type="button"
                  onClick={onToggleWake}
                  title="Toggle Always-On Headless Wake Word"
                  className={`px-2 py-0.5 rounded border text-[10px] tracking-[0.14em] cursor-pointer transition-all ${
                    wakeStatus?.enabled
                      ? 'border-[#6ce5ff]/60 bg-[#05293b]/80 text-[#9ef5ff]'
                      : 'border-[#5ce1ff]/20 bg-[#020d15]/60 text-[#7ab8cc]/70'
                  }`}
                >
                  {wakeStatus?.enabled
                    ? (wakeStatus?.state || 'LISTENING').toUpperCase()
                    : 'OFF'}
                </button>
              </div>
              {wakeStatus?.rollingTranscript?.length > 0 && (
                <div className="text-[9px] text-[#7ec9de]/70 truncate pt-0.5">
                  HEARD: "{wakeStatus.rollingTranscript[wakeStatus.rollingTranscript.length - 1].text}"
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
