import React from 'react';

/**
 * 1:1 Concentric Arc Reactor HUD core with real-time audio reactivity.
 */
export default function ArcReactor({ voiceState = 'idle', audioLevel = 0, onClick }) {
  const boost = Math.min(1, audioLevel * 1.15);
  const scale = 1 + boost * 0.055;
  const isActive = voiceState === 'listening' || voiceState === 'speaking';
  const isProcessing = voiceState === 'processing';

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) onClick();
      }}
      title="Click to toggle J.A.R.V.I.S. voice"
      className="relative flex items-center justify-center select-none cursor-pointer group"
    >
      {/* Ambient core glow */}
      <div
        className="pointer-events-none absolute rounded-full transition-all duration-150"
        style={{
          width: '280px',
          height: '280px',
          background: `radial-gradient(circle, rgba(92,225,255,${
            0.22 + boost * 0.28
          }) 0%, rgba(0,175,235,${0.08 + boost * 0.14}) 42%, transparent 72%)`,
          transform: `scale(${scale})`,
        }}
      />

      <svg
        viewBox="0 0 420 420"
        className="w-[260px] h-[260px] sm:w-[330px] sm:h-[330px] lg:w-[375px] lg:h-[375px] overflow-visible"
      >
        <defs>
          <radialGradient id="corePlasma" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
            <stop offset="22%" stopColor="#b8f6ff" stopOpacity="0.96" />
            <stop offset="52%" stopColor="#35d4ff" stopOpacity="0.72" />
            <stop offset="82%" stopColor="#008ec4" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
          <filter id="cyanGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Left & Right Outer Parenthesis Arcs + Horizontal Connector Nodes */}
        <path
          d="M 46 112 A 192 192 0 0 0 46 308"
          fill="none"
          stroke="rgba(110,225,255,0.45)"
          strokeWidth="1"
        />
        <path
          d="M 374 112 A 192 192 0 0 1 374 308"
          fill="none"
          stroke="rgba(110,225,255,0.45)"
          strokeWidth="1"
        />
        {/* Left radial arm + glowing dot */}
        <line x1="-18" y1="210" x2="48" y2="210" stroke="rgba(92,225,255,0.4)" strokeWidth="0.9" />
        <circle cx="48" cy="210" r="2.6" fill="#8ef2ff" filter="url(#cyanGlow)" />

        {/* Right radial arm + glowing dot */}
        <line x1="372" y1="210" x2="465" y2="210" stroke="rgba(92,225,255,0.4)" strokeWidth="0.9" />
        <circle cx="372" cy="210" r="2.6" fill="#8ef2ff" filter="url(#cyanGlow)" />

        {/* Outermost thin technical ring */}
        <circle
          cx="210"
          cy="210"
          r="156"
          fill="none"
          stroke="rgba(130,225,255,0.22)"
          strokeWidth="0.8"
        />

        {/* Rotating Segmented Outer Arc Ring */}
        <g className={isProcessing ? 'animate-spin-fast' : 'animate-spin-slow'}>
          <circle
            cx="210"
            cy="210"
            r="146"
            fill="none"
            stroke="rgba(120,230,255,0.55)"
            strokeWidth="1.5"
            strokeDasharray="92 48 36 52 120 44"
          />
          <circle
            cx="210"
            cy="210"
            r="134"
            fill="none"
            stroke="rgba(160,235,255,0.28)"
            strokeWidth="1"
            strokeDasharray="6 14 28 18"
          />
        </g>

        {/* Fine Precision Tick Ring */}
        <g className="animate-spin-med-rev">
          <circle
            cx="210"
            cy="210"
            r="118"
            fill="none"
            stroke="rgba(135,230,255,0.42)"
            strokeWidth="5"
            strokeDasharray="1.3 5.2"
          />
          <circle
            cx="210"
            cy="210"
            r="108"
            fill="none"
            stroke="rgba(110,220,255,0.3)"
            strokeWidth="1"
            strokeDasharray="64 26 40 34"
          />
        </g>

        {/* Heavy Segmented Middle Ring */}
        <g className={isActive ? 'animate-spin-fast' : 'animate-spin-slow'}>
          <circle
            cx="210"
            cy="210"
            r="92"
            fill="none"
            stroke="rgba(160,235,255,0.24)"
            strokeWidth="8"
            strokeDasharray="48 16 14 20"
          />
          <circle
            cx="210"
            cy="210"
            r="80"
            fill="none"
            stroke="rgba(92,225,255,0.65)"
            strokeWidth="1.6"
            strokeDasharray="72 24 54 18"
          />
        </g>

        {/* Bright Inner Torus Ring */}
        <circle
          cx="210"
          cy="210"
          r={62 + boost * 4}
          fill="none"
          stroke="rgba(110,238,255,0.9)"
          strokeWidth={5.5 + boost * 2}
          filter="url(#cyanGlow)"
        />
        <circle
          cx="210"
          cy="210"
          r="52"
          fill="none"
          stroke="rgba(20,90,120,0.85)"
          strokeWidth="6"
        />
        <circle
          cx="210"
          cy="210"
          r="46"
          fill="none"
          stroke="rgba(155,245,255,0.65)"
          strokeWidth="1.2"
          strokeDasharray="18 6"
        />

        {/* Central Glowing Plasma Sphere */}
        <g className="animate-pulse-core">
          <circle cx="210" cy="210" r={44 + boost * 10} fill="url(#corePlasma)" />
          <circle
            cx="210"
            cy="210"
            r={18 + boost * 4}
            fill="#e6fcff"
            filter="url(#cyanGlow)"
          />
        </g>
      </svg>
    </div>
  );
}
