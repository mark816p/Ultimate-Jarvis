import React from 'react';

/**
 * Tactile geometric mascot avatars inspired by OpenBot's character roster
 * (pill, cloud, scallop, diamond, triangle, pentagon, hexagon).
 */
export function EmployeeAvatar({
  shape = 'pill',
  color = '#22b8cf',
  size = 36,
  working = false,
  className = '',
}) {
  const uid = React.useId().replace(/:/g, '');

  const renderBody = () => {
    switch (shape) {
      case 'pill':
        return (
          <rect
            x="4"
            y="10"
            width="40"
            height="28"
            rx="14"
            fill={`url(#grad-${uid})`}
          />
        );
      case 'cloud':
        return (
          <path
            d="M15 37H34C39.5 37 43.5 33 43.5 28C43.5 23.6 40.3 20 36 19.3C34.6 13.8 29.6 10 23.8 10C17.4 10 12.1 14.7 11.3 20.9C7.4 21.8 4.5 25.3 4.5 29.5C4.5 33.8 8.2 37 15 37Z"
            fill={`url(#grad-${uid})`}
          />
        );
      case 'scallop':
        return (
          <path
            d="M24 7C27.5 7 30.4 9.1 31.6 12.1C34.8 11.6 38 13.4 39.3 16.4C42.3 18 43.8 21.5 42.8 24.8C44.2 27.9 43.1 31.7 40.3 33.7C39.4 37 36.3 39.2 32.8 39C30.4 41.3 26.8 41.8 24 40.3C21.2 41.8 17.6 41.3 15.2 39C11.7 39.2 8.6 37 7.7 33.7C4.9 31.7 3.8 27.9 5.2 24.8C4.2 21.5 5.7 18 8.7 16.4C10 13.4 13.2 11.6 16.4 12.1C17.6 9.1 20.5 7 24 7Z"
            fill={`url(#grad-${uid})`}
          />
        );
      case 'diamond':
        return (
          <rect
            x="9"
            y="9"
            width="30"
            height="30"
            rx="8"
            transform="rotate(45 24 24)"
            fill={`url(#grad-${uid})`}
          />
        );
      case 'triangle':
        return (
          <path
            d="M20.2 8.8C21.9 5.9 26.1 5.9 27.8 8.8L41.4 32.4C43.1 35.3 41 39 37.6 39H10.4C7 39 4.9 35.3 6.6 32.4L20.2 8.8Z"
            fill={`url(#grad-${uid})`}
          />
        );
      case 'pentagon':
        return (
          <path
            d="M21.4 7.4C23 6.2 25 6.2 26.6 7.4L40.6 17.6C42.2 18.8 42.9 20.9 42.3 22.8L37 39.1C36.4 41 34.6 42.2 32.6 42.2H15.4C13.4 42.2 11.6 41 11 39.1L5.7 22.8C5.1 20.9 5.8 18.8 7.4 17.6L21.4 7.4Z"
            fill={`url(#grad-${uid})`}
          />
        );
      case 'hexagon':
      default:
        return (
          <path
            d="M21.7 6.8C23.1 6 24.9 6 26.3 6.8L39.3 14.3C40.7 15.1 41.6 16.6 41.6 18.3V31.7C41.6 33.4 40.7 34.9 39.3 35.7L26.3 43.2C24.9 44 23.1 44 21.7 43.2L8.7 35.7C7.3 34.9 6.4 33.4 6.4 31.7V18.3C6.4 16.6 7.3 15.1 8.7 14.3L21.7 6.8Z"
            fill={`url(#grad-${uid})`}
          />
        );
    }
  };

  const eyeY = shape === 'triangle' ? 24 : shape === 'cloud' ? 24.5 : 22;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        className={`overflow-visible transition-transform duration-200 ${
          working ? 'scale-105' : ''
        }`}
      >
        <defs>
          <linearGradient id={`grad-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={color} stopOpacity="1" />
            <stop offset="100%" stopColor={color} stopOpacity="0.78" />
          </linearGradient>
        </defs>
        {renderBody()}
        {/* Subtle top specular highlight */}
        <ellipse cx="22" cy="14.5" rx="9" ry="3.2" fill="#ffffff" opacity="0.18" />
        {/* Expressive capsule eyes */}
        <rect x="18.2" y={eyeY} width="3.6" height="6.4" rx="1.8" fill="#ffffff" />
        <rect x="26.2" y={eyeY} width="3.6" height="6.4" rx="1.8" fill="#ffffff" />
        {shape === 'cloud' && (
          <>
            <circle cx="20" cy={eyeY + 3.4} r="1.2" fill="#1f2937" />
            <circle cx="28" cy={eyeY + 3.4} r="1.2" fill="#1f2937" />
          </>
        )}
      </svg>

      {working && (
        <span
          className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#171717] animate-pulse"
          title="Working..."
        />
      )}
    </div>
  );
}

/**
 * Multi-member cluster icon for shared channels like General (matches OpenBot's +N cluster).
 */
export function ChannelClusterAvatar({ employees = [], memberIds = [], size = 36 }) {
  const members =
    memberIds.length > 0
      ? memberIds.map((id) => employees.find((e) => e.id === id)).filter(Boolean)
      : employees;
  const shown = members.slice(0, 3);
  const extra = Math.max(0, members.length - 2);
  const mini = Math.round(size * 0.54);

  return (
    <div
      className="relative shrink-0 select-none"
      style={{ width: size, height: size }}
    >
      {shown[0] && (
        <div className="absolute top-0 left-0">
          <EmployeeAvatar shape={shown[0].avatarShape} color={shown[0].color} size={mini} />
        </div>
      )}
      {shown[1] && (
        <div className="absolute top-0 right-0">
          <EmployeeAvatar shape={shown[1].avatarShape} color={shown[1].color} size={mini} />
        </div>
      )}
      {shown[2] && (
        <div className="absolute bottom-0 left-0">
          <EmployeeAvatar shape={shown[2].avatarShape} color={shown[2].color} size={mini} />
        </div>
      )}
      <div
        className="absolute bottom-0 right-0 px-1 min-w-[18px] h-[16px] rounded-full bg-[#7c3aed] border border-[#171717] text-[9px] font-semibold text-white flex items-center justify-center leading-none"
      >
        +{extra || members.length}
      </div>
    </div>
  );
}
