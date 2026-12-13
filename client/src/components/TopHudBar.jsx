import React, { useEffect, useState } from 'react';
import { Power, Plus, Radio } from 'lucide-react';

const NAV_ITEMS = [
  { id: 'team', label: 'TEAM' },
  { id: 'chat', label: 'CHAT' },
  { id: 'hud', label: 'ORB' },
  { id: 'active', label: 'ACTIVE' },
  { id: 'tasks', label: 'TASKS' },
  { id: 'stats', label: 'STATS' },
  { id: 'memory', label: 'MEMORY' },
  { id: 'tools', label: 'TOOLS' },
];

const TopHudBar = React.memo(function TopHudBar({
  activeTab,
  onSelectTab,
  onNewChat,
  onToggleWake,
  voiceState,
  opencodeStatus,
  wakeStatus,
  runningTasksCount = 0,
  workingAgentsCount = 0,
  pendingApprovalsCount = 0,
  onShutdown,
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const isHud = activeTab === 'hud';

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
  else if (!isHud && opencodeStatus?.status === 'unconfigured') statusLabel = 'GEMINI READY';

  return (
    <header className="relative z-20 w-full px-3 sm:px-6 pt-3 pb-1 select-none transition-colors duration-300 ease-out">
      <div className="flex flex-wrap lg:flex-nowrap items-start justify-between gap-2">
        {/* Top-Left: Chamfered J.A.R.V.I.S badge + progress bars (exact geometry preserved) */}
        <div className="flex flex-col items-start shrink-0">
          <div className="relative">
            <svg
              viewBox="0 0 270 42"
              className="w-[180px] sm:w-[200px] xl:w-[245px] h-auto overflow-visible"
              fill="none"
            >
              <path
                d="M1 1 H255 L268 12 V26 L232 41 H1 V1 Z"
                stroke={isHud ? 'rgba(92,225,255,0.42)' : 'rgba(255,255,255,0.13)'}
                strokeWidth="1"
                fill={isHud ? 'rgba(2,14,22,0.55)' : 'rgba(24,24,23,0.9)'}
                className="transition-all duration-300 ease-out"
              />
              <circle
                cx="268"
                cy="1"
                r="1.4"
                fill={isHud ? '#6ce5ff' : '#d97757'}
                opacity="0.85"
                className="transition-all duration-300 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex items-center pl-4 sm:pl-5 pb-1">
              <span
                className={`font-orbitron text-[11px] sm:text-[13px] tracking-[0.38em] transition-colors duration-300 ease-out ${
                  isHud ? 'text-[#a6ecff]' : 'text-[#ececec]'
                }`}
              >
                J.A.R.V.I.S
              </span>
            </div>
          </div>
          {/* Segmented accent bar + 3 square dots */}
          <div className="flex items-center gap-1.5 mt-1.5 pl-4 sm:pl-5">
            <span
              className={`h-[4px] w-7 sm:w-8 rounded-[1px] transition-all duration-300 ease-out ${
                isHud ? 'bg-[#6ce5ff] shadow-[0_0_8px_#5ce1ff]' : 'bg-[#d97757]'
              }`}
            />
            <span
              className={`h-[4px] w-[5px] rounded-[1px] transition-colors duration-300 ${
                isHud ? 'bg-[#6ce5ff]/55' : 'bg-[#d97757]/60'
              }`}
            />
            <span
              className={`h-[4px] w-[5px] rounded-[1px] transition-colors duration-300 ${
                isHud ? 'bg-[#6ce5ff]/45' : 'bg-[#d97757]/45'
              }`}
            />
            <span
              className={`h-[4px] w-[5px] rounded-[1px] transition-colors duration-300 ${
                isHud ? 'bg-[#6ce5ff]/35' : 'bg-[#d97757]/30'
              }`}
            />
          </div>
        </div>

        {/* Top-Center: Trapezoid SYSTEM ONLINE + Unified Pill Nav Rail */}
        <div className="order-3 sm:order-2 w-full sm:w-auto min-w-0 flex-1 flex flex-col items-center">
          <div className="relative flex items-center justify-center">
            <svg viewBox="0 0 420 34" className="w-[290px] sm:w-[390px] h-auto" fill="none">
              <path
                d="M6 1 H414 L388 32 H32 L6 1 Z"
                stroke={isHud ? 'rgba(92,225,255,0.38)' : 'rgba(255,255,255,0.13)'}
                strokeWidth="1"
                fill={isHud ? 'rgba(2,12,20,0.6)' : 'rgba(24,24,23,0.9)'}
                className="transition-all duration-300 ease-out"
              />
            </svg>
            <div
              className={`absolute inset-0 flex items-center justify-center gap-4 text-[10px] sm:text-[11px] tracking-[0.32em] font-orbitron transition-colors duration-300 ${
                isHud ? 'text-[#9de8ff]/90' : 'text-[#b4b4b2]'
              }`}
            >
              <span
                className={`h-1 w-1 rounded-full transition-all duration-300 ${
                  isHud ? 'bg-[#6ce5ff] shadow-[0_0_6px_#6ce5ff]' : 'bg-[#d97757]'
                }`}
              />
              <span>{statusLabel}</span>
              <span
                className={`h-1 w-1 rounded-full transition-all duration-300 ${
                  isHud ? 'bg-[#6ce5ff] shadow-[0_0_6px_#6ce5ff]' : 'bg-[#d97757]'
                }`}
              />
            </div>
          </div>

          {/* Unified View Switcher Pill + Inline Actions */}
          <nav
            aria-label="JARVIS navigation"
            className={`mt-1.5 max-w-full flex items-center gap-0.5 sm:gap-1 rounded-full border px-2 sm:px-3 py-0.5 backdrop-blur-sm overflow-x-auto transition-all duration-300 ease-out ${
              isHud
                ? 'border-[#5ce1ff]/20 bg-[#031018]/75'
                : 'border-white/[0.12] bg-[#181817]/90 shadow-lg'
            }`}
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  className={`px-1.5 xl:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] xl:text-[11px] font-orbitron tracking-[0.06em] xl:tracking-[0.13em] whitespace-nowrap transition-all duration-200 cursor-pointer inline-flex items-center gap-1 ${
                    active
                      ? isHud
                        ? 'bg-[#5ce1ff]/20 text-[#9cf2ff] border border-[#5ce1ff]/50 shadow-[0_0_10px_rgba(92,225,255,0.28)]'
                        : 'bg-[#2f2f2d] text-[#ececec] border border-[#d97757]/55'
                      : isHud
                      ? 'text-[#7ab8cc]/75 hover:text-[#a6ecff] border border-transparent'
                      : 'text-[#9b9b99] hover:text-[#ececec] border border-transparent'
                  }`}
                >
                  {item.label}
                  {item.id === 'team' && pendingApprovalsCount > 0 && (
                    <span
                      title={`${pendingApprovalsCount} pending approvals`}
                      className="px-1.5 py-px rounded-full text-[9px] font-mono-hud animate-pulse bg-amber-500/25 text-amber-300"
                    >
                      !{pendingApprovalsCount}
                    </span>
                  )}
                  {item.id === 'team' && workingAgentsCount > 0 && (
                    <span className="px-1.5 py-px rounded-full text-[9px] font-mono-hud animate-pulse bg-emerald-500/25 text-emerald-300">
                      {workingAgentsCount}
                    </span>
                  )}
                  {item.id === 'active' && runningTasksCount > 0 && (
                    <span
                      className={`px-1.5 py-px rounded-full text-[9px] font-mono-hud animate-pulse ${
                        isHud
                          ? 'bg-[#6ce5ff]/25 text-[#9ef5ff]'
                          : 'bg-[#d97757]/25 text-[#f0a58d]'
                      }`}
                    >
                      {runningTasksCount}
                    </span>
                  )}
                </button>
              );
            })}

            {!isHud && (
              <>
                <span className="mx-0.5 h-3 w-px bg-white/[0.1] shrink-0" />
                {onNewChat && (
                  <button
                    type="button"
                    onClick={onNewChat}
                    title="Start new conversation"
                    className="px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-orbitron tracking-[0.12em] text-[#f0a58d] hover:bg-[#2f2f2d] whitespace-nowrap inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    NEW
                  </button>
                )}
                {onToggleWake && (
                  <button
                    type="button"
                    onClick={onToggleWake}
                    title="Toggle always-on wake word"
                    className={`px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-orbitron tracking-[0.1em] whitespace-nowrap inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
                      wakeStatus?.enabled
                        ? 'text-emerald-300 hover:bg-[#2f2f2d]'
                        : 'text-[#8e8e8b] hover:bg-[#2f2f2d]'
                    }`}
                  >
                    <Radio
                      className={`w-2.5 h-2.5 ${
                        wakeStatus?.enabled ? 'text-emerald-400 animate-pulse' : 'text-[#7c7c7a]'
                      }`}
                    />
                    WAKE
                  </button>
                )}
              </>
            )}

            <span className={`mx-0.5 h-3 w-px shrink-0 ${isHud ? 'bg-[#5ce1ff]/20' : 'bg-white/[0.1]'}`} />
            <button
              onClick={onShutdown}
              title="Power down J.A.R.V.I.S."
              className={`p-1 pr-1.5 transition-colors cursor-pointer shrink-0 ${
                isHud
                  ? 'text-[#7ab8cc]/70 hover:text-rose-400'
                  : 'text-[#9b9b99] hover:text-rose-400'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
            </button>
          </nav>
        </div>

        {/* Top-Right: Day/Date | Digital Clock (exact geometry preserved) */}
        <div className="order-2 sm:order-3 flex items-center gap-3 sm:gap-4 pr-1 sm:pr-3 pt-0.5 shrink-0">
          <div className="text-right leading-tight">
            <div
              className={`text-[10px] sm:text-[11px] tracking-[0.2em] font-medium transition-colors duration-300 ${
                isHud ? 'text-[#7cc8dc]/80' : 'text-[#9b9b99]'
              }`}
            >
              {dayName}
            </div>
            <div
              className={`text-[10px] sm:text-[11px] tracking-[0.2em] font-medium transition-colors duration-300 ${
                isHud ? 'text-[#9de8ff]/90' : 'text-[#c5c5c2]'
              }`}
            >
              {monthDay}
            </div>
          </div>
          <div className={`h-7 w-px transition-colors duration-300 ${isHud ? 'bg-[#5ce1ff]/35' : 'bg-white/[0.14]'}`} />
          <div className="flex items-baseline gap-1.5">
            <span
              className={`text-2xl sm:text-[32px] font-light tracking-[0.06em] leading-none transition-colors duration-300 ${
                isHud ? 'text-[#c7f3ff]' : 'text-[#ececec]'
              }`}
            >
              {timeStr}
            </span>
            <span
              className={`text-[10px] sm:text-[11px] tracking-[0.15em] transition-colors duration-300 ${
                isHud ? 'text-[#8ad8ee]/80' : 'text-[#9b9b99]'
              }`}
            >
              {amPm}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
});

export default TopHudBar;
