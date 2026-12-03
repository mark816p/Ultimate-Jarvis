import React from 'react';
import { Wifi } from 'lucide-react';

const BottomHudBar = React.memo(function BottomHudBar({
  telemetry,
  waveformBars = [],
  voiceState = 'idle',
  opencodeStatus,
  wakeStatus,
}) {
  const cpu = telemetry?.cpu ?? 0;
  const ram = telemetry?.ram ?? 0;
  const net = telemetry?.netKbps ?? 0;
  const isAnimating =
    voiceState === 'listening' ||
    voiceState === 'speaking' ||
    wakeStatus?.state === 'speaking';

  const bars = waveformBars.length === 35 ? waveformBars : new Array(35).fill(0);
  const centerIdx = 17;

  return (
    <footer className="relative z-20 w-full px-3 sm:px-6 pb-2.5 sm:pb-3 pt-1 select-none">
      <div className="flex flex-wrap md:flex-nowrap items-end justify-between gap-2 sm:gap-3">
        {/* Bottom-Left: CPU / RAM / NET chamfered panel (1:1) */}
        <div className="order-2 md:order-1 relative flex justify-start">
          <div className="relative">
            <svg viewBox="0 0 285 56" className="w-[215px] sm:w-[270px] h-auto" fill="none">
              <path
                d="M1 1 H252 L283 54 H1 V1 Z"
                stroke="rgba(92,225,255,0.34)"
                strokeWidth="1"
                fill="rgba(2,12,20,0.68)"
              />
            </svg>
            <div className="absolute inset-0 flex items-center gap-3.5 sm:gap-5 px-3 sm:px-5 pr-8">
              <div>
                <div className="text-[8px] sm:text-[9px] tracking-[0.18em] text-[#7cc8dc]/75">CPU</div>
                <div className="text-[11px] sm:text-[13px] font-medium text-[#c8f3ff] font-mono-hud whitespace-nowrap">
                  {cpu}%
                </div>
              </div>
              <div>
                <div className="text-[8px] sm:text-[9px] tracking-[0.18em] text-[#7cc8dc]/75">RAM</div>
                <div className="text-[11px] sm:text-[13px] font-medium text-[#c8f3ff] font-mono-hud whitespace-nowrap">
                  {ram}%
                </div>
              </div>
              <div>
                <div className="text-[8px] sm:text-[9px] tracking-[0.18em] text-[#7cc8dc]/75">NET</div>
                <div className="text-[11px] sm:text-[13px] font-medium text-[#c8f3ff] font-mono-hud whitespace-nowrap">
                  {Number(net).toFixed(1)} KB/s
                </div>
              </div>
            </div>
            {/* Tiny bottom-left accent dots */}
            <div className="flex items-center gap-1 mt-1 pl-1">
              <span className="h-[2.5px] w-[2.5px] rounded-full bg-[#6ce5ff]/60" />
              <span className="h-[2.5px] w-[2.5px] rounded-full bg-[#6ce5ff]/35" />
            </div>
          </div>
        </div>

        {/* Bottom-Center: Symmetrical Cyan Audio Waveform + Accent Plate (1:1) */}
        <div className="order-1 md:order-2 w-full md:w-auto flex flex-col items-center justify-end">
          <div className="flex items-center justify-center gap-[4px] sm:gap-[5px] h-10 sm:h-11 px-2">
            {bars.map((val, idx) => {
              const dist = Math.abs(idx - centerIdx);
              // Idle shape mirrors the exact tapered center waveform in the image
              const idleEnvelope =
                dist <= 8 ? Math.max(0.08, 1 - Math.pow(dist / 8.8, 1.5)) : 0.05;
              const liveRatio = isAnimating
                ? Math.max(0.08, Math.min(1, val * 1.35 * (1 - dist * 0.025)))
                : idleEnvelope;
              const heightPx = dist > 9 && !isAnimating ? 2 : Math.round(4 + liveRatio * 34);

              return (
                <span
                  key={idx}
                  className="w-[2px] rounded-full transition-all duration-75"
                  style={{
                    height: `${heightPx}px`,
                    backgroundColor:
                      dist <= 6 || isAnimating
                        ? 'rgba(115, 232, 255, 0.92)'
                        : 'rgba(115, 232, 255, 0.35)',
                    boxShadow:
                      dist <= 3 && isAnimating
                        ? '0 0 8px rgba(92,225,255,0.85)'
                        : 'none',
                  }}
                />
              );
            })}
          </div>

          {/* Bottom-center trapezoid accent bar with 3 glowing cyan dots */}
          <div className="relative mt-1 flex items-center justify-center">
            <svg viewBox="0 0 360 22" className="w-[250px] sm:w-[340px] h-auto" fill="none">
              <path
                d="M18 1 H342 L359 20 H1 L18 1 Z"
                stroke="rgba(92,225,255,0.34)"
                strokeWidth="1"
                fill="rgba(2,12,20,0.6)"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center gap-2">
              <span className="h-[5px] w-[5px] bg-[#7ae9ff] shadow-[0_0_8px_#5ce1ff]" />
              <span className="h-[5px] w-[5px] bg-[#7ae9ff] shadow-[0_0_8px_#5ce1ff]" />
              <span className="h-[5px] w-[5px] bg-[#7ae9ff] shadow-[0_0_8px_#5ce1ff]" />
            </div>
          </div>
        </div>

        {/* Bottom-Right: CONNECTED + WiFi icon chamfered panel (1:1) */}
        <div className="order-3 relative flex justify-end">
          <div className="relative">
            <svg viewBox="0 0 265 56" className="w-[140px] sm:w-[250px] h-auto" fill="none">
              <path
                d="M33 1 H264 V54 H2 L33 1 Z"
                stroke="rgba(92,225,255,0.34)"
                strokeWidth="1"
                fill="rgba(2,12,20,0.68)"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-end gap-2 sm:gap-3.5 px-3 sm:px-6 pl-6 sm:pl-10">
              <div className="text-right">
                <div className="text-[8px] sm:text-[11px] tracking-[0.15em] sm:tracking-[0.22em] text-[#a6ecff] font-orbitron">
                  CONNECTED
                </div>
                <div className="text-[7px] sm:text-[8px] tracking-[0.1em] sm:tracking-[0.14em] text-[#6ce5ff]/60 font-mono-hud">
                  {opencodeStatus ? `OPENCODE:${opencodeStatus.status?.toUpperCase()}` : 'OPENCODE:READY'}
                  {wakeStatus ? ` · WAKE:${wakeStatus.enabled ? 'ON' : 'OFF'}` : ''}
                </div>
              </div>
              <Wifi className="w-4 h-4 sm:w-5 sm:h-5 text-[#7ae9ff] drop-shadow-[0_0_8px_rgba(92,225,255,0.8)] shrink-0" />
            </div>
            <div className="flex items-center justify-end gap-1 mt-1 pr-1">
              <span className="h-[2.5px] w-[2.5px] rounded-full bg-[#6ce5ff]/35" />
              <span className="h-[2.5px] w-[2.5px] rounded-full bg-[#6ce5ff]/60" />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
});

export default BottomHudBar;
