import React, { useEffect, useState } from 'react';
import { Power } from 'lucide-react';

const NAV_ITEMS = [
  { id: 'hud', label: 'HUD' },
  { id: 'chat', label: 'CHAT' },
  { id: 'active', label: 'ACTIVE' },
  { id: 'tasks', label: 'TASKS' },
  { id: 'stats', label: 'STATS' },
  { id: 'memory', label: 'MEMORY' },
  { id: 'tools', label: 'TOOLS' },
];

export default function TopHudBar({
  activeTab,
  onSelectTab,
  voiceState,
  opencodeStatus,
  wakeStatus,
  runningTasksCount = 0,
  onShutdown,
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const dayName = now.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase();
  const monthDay = now
    .toLocaleDateString('en-US', { month: 'short', day: '2-digit' })
    .toUpperCase();
  const timeParts = now
    .toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
    .split(' ');
  const timeStr = timeParts[0];
  const amPm = timeParts[1] || '';

  let statusLabel = 'SYSTEM ONLINE';
  if (voiceState === 'listening') statusLabel = 'VOICE LISTENING';
  else if (voiceState === 'transcribing') statusLabel = 'TRANSCRIBING AUDIO';
  else if (voiceState === 'processing') statusLabel = 'PROCESSING QUERY';
  else if (voiceState === 'speaking') statusLabel = 'VOICE ACTIVE';
  else if (wakeStatus?.state === 'speaking') statusLabel = 'WAKE VOICE ACTIVE';
  else if (wakeStatus?.state === 'thinking') statusLabel = 'WAKE PROCESSING';
  else if (wakeStatus?.state === 'transcribing') statusLabel = 'WAKE TRANSCRIBING';
  else if (opencodeStatus?.status === 'unconfigured') statusLabel = 'OPENCODE STANDBY';

  return (
    <header className="relative z-20 w-full px-3 sm:px-6 pt-3 pb-1 select-none">
      <div className="flex flex-wrap items-start justify-between gap-2">
        {/* Top-Left: Chamfered J.A.R.V.I.S badge + progress bars (1:1) */}
        <div className="flex flex-col items-start">
          <div className="relative">
            <svg
              viewBox="0 0 270 42"
              className="w-[190px] sm:w-[245px] h-auto overflow-visible"
              fill="none"
            >
              <path
                d="M1 1 H255 L268 12 V26 L232 41 H1 V1 Z"
                stroke="rgba(92,225,255,0.42)"
                strokeWidth="1"
                fill="rgba(2,14,22,0.55)"
              />
              {/* Tiny top-right corner accent dot */}
              <circle cx="268" cy="1" r="1.4" fill="#6ce5ff" opacity="0.85" />
            </svg>
            <div className="absolute inset-0 flex items-center pl-4 sm:pl-5 pb-1">
              <span className="font-orbitron text-[11px] sm:text-[13px] tracking-[0.38em] text-[#a6ecff]">
                J.A.R.V.I.S
              </span>
            </div>
          </div>
          {/* Segmented cyan bar + 3 square dots */}
          <div className="flex items-center gap-1.5 mt-1.5 pl-4 sm:pl-5">
            <span className="h-[4px] w-7 sm:w-8 rounded-[1px] bg-[#6ce5ff] shadow-[0_0_8px_#5ce1ff]" />
            <span className="h-[4px] w-[5px] rounded-[1px] bg-[#6ce5ff]/55" />
            <span className="h-[4px] w-[5px] rounded-[1px] bg-[#6ce5ff]/45" />
            <span className="h-[4px] w-[5px] rounded-[1px] bg-[#6ce5ff]/35" />
          </div>
        </div>

        {/* Top-Center: Trapezoid SYSTEM ONLINE + Compact HUD Nav Rail */}
        <div className="order-3 sm:order-2 w-full sm:w-auto flex flex-col items-center">
          <div className="relative flex items-center justify-center">
            <svg viewBox="0 0 420 34" className="w-[290px] sm:w-[390px] h-auto" fill="none">
              <path
                d="M6 1 H414 L388 32 H32 L6 1 Z"
                stroke="rgba(92,225,255,0.38)"
                strokeWidth="1"
                fill="rgba(2,12,20,0.6)"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center gap-4 text-[10px] sm:text-[11px] tracking-[0.32em] text-[#9de8ff]/90 font-orbitron">
              <span className="h-1 w-1 rounded-full bg-[#6ce5ff] shadow-[0_0_6px_#6ce5ff]" />
              <span>{statusLabel}</span>
              <span className="h-1 w-1 rounded-full bg-[#6ce5ff] shadow-[0_0_6px_#6ce5ff]" />
            </div>
          </div>

          {/* Minimal HUD View Switcher + Power Button */}
          <nav
            aria-label="JARVIS navigation"
            className="mt-1.5 max-w-full flex items-center gap-0.5 sm:gap-1 rounded-full border border-[#5ce1ff]/20 bg-[#031018]/75 px-1.5 sm:px-2 py-0.5 backdrop-blur-sm overflow-x-auto"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  className={`px-2 sm:px-2.5 py-0.5 rounded-full text-[9px] sm:text-[11px] font-orbitron tracking-[0.1em] sm:tracking-[0.18em] whitespace-nowrap transition-all cursor-pointer inline-flex items-center gap-1 ${
                    active
                      ? 'bg-[#5ce1ff]/20 text-[#9cf2ff] border border-[#5ce1ff]/50 shadow-[0_0_10px_rgba(92,225,255,0.28)]'
                      : 'text-[#7ab8cc]/75 hover:text-[#a6ecff] border border-transparent'
                  }`}
                >
                  {item.label}
                  {item.id === 'active' && runningTasksCount > 0 && (
                    <span className="px-1.5 py-px rounded-full bg-[#6ce5ff]/25 text-[#9ef5ff] text-[9px] font-mono-hud animate-pulse">
                      {runningTasksCount}
                    </span>
                  )}
                </button>
              );
            })}
            <span className="mx-0.5 h-3 w-px bg-[#5ce1ff]/20 shrink-0" />
            <button
              onClick={onShutdown}
              title="Power down J.A.R.V.I.S."
              className="p-1 text-[#7ab8cc]/70 hover:text-rose-400 transition-colors cursor-pointer shrink-0"
            >
              <Power className="w-3.5 h-3.5" />
            </button>
          </nav>
        </div>

        {/* Top-Right: Day/Date | Digital Clock (1:1) */}
        <div className="order-2 sm:order-3 flex items-center gap-3 sm:gap-4 pr-1 sm:pr-3 pt-0.5">
          <div className="text-right leading-tight">
            <div className="text-[10px] sm:text-[11px] tracking-[0.2em] text-[#7cc8dc]/80 font-medium">
              {dayName}
            </div>
            <div className="text-[10px] sm:text-[11px] tracking-[0.2em] text-[#9de8ff]/90 font-medium">
              {monthDay}
            </div>
          </div>
          <div className="h-7 w-px bg-[#5ce1ff]/35" />
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-[32px] font-light tracking-[0.06em] text-[#c7f3ff] leading-none">
              {timeStr}
            </span>
            <span className="text-[10px] sm:text-[11px] tracking-[0.15em] text-[#8ad8ee]/80">
              {amPm}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
