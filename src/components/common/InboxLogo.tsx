import React from 'react';

interface InboxLogoProps {
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  textClassName?: string;
  crmBadge?: boolean;
}

export const InboxLogo: React.FC<InboxLogoProps> = ({
  className = '',
  size = 'md',
  showText = true,
  textClassName = '',
  crmBadge = true,
}) => {
  const sizeStyles = {
    xs: { icon: 'w-7 h-7', text: 'text-sm', sub: 'text-[9px]', badge: 'text-[8px] px-1' },
    sm: { icon: 'w-8 h-8', text: 'text-base', sub: 'text-[10px]', badge: 'text-[9px] px-1.5' },
    md: { icon: 'w-10 h-10', text: 'text-lg', sub: 'text-xs', badge: 'text-[10px] px-1.5' },
    lg: { icon: 'w-12 h-12', text: 'text-2xl', sub: 'text-sm', badge: 'text-xs px-2' },
    xl: { icon: 'w-16 h-16', text: 'text-3xl', sub: 'text-base', badge: 'text-xs px-2.5' },
  }[size];

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      {/* Unified Vector Envelope Graphic (matches /favicon.svg) */}
      <div className={`relative shrink-0 ${sizeStyles.icon}`}>
        <svg
          viewBox="0 0 128 128"
          className="w-full h-full drop-shadow-xs overflow-visible"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Top Green Flap */}
          <polygon points="10,44 64,6 118,44" fill="#48A43F" />

          {/* White Letter Paper */}
          <rect
            x="16"
            y="20"
            width="96"
            height="72"
            rx="4"
            fill="#FFFFFF"
            stroke="#CBD5E1"
            strokeWidth="2"
          />

          {/* Three Letter Text Lines */}
          <line x1="28" y1="36" x2="66" y2="36" stroke="#1E3A5F" strokeWidth="4" strokeLinecap="round" />
          <line x1="28" y1="49" x2="98" y2="49" stroke="#1E3A5F" strokeWidth="4" strokeLinecap="round" />
          <line x1="28" y1="62" x2="86" y2="62" stroke="#1E3A5F" strokeWidth="4" strokeLinecap="round" />

          {/* Left Orange-Red Fold */}
          <polygon points="8,42 64,86 8,120" fill="#E04B24" />

          {/* Right Vibrant Blue Fold */}
          <polygon points="120,42 120,120 8,120 64,86 120,42" fill="#0088CE" />

          {/* Subtle Bottom Corner Blend */}
          <polygon points="8,120 34,120 64,86" fill="#0073B1" fillOpacity="0.25" />
        </svg>
      </div>

      {/* Brand Typography */}
      {showText && (
        <div className={`flex flex-col leading-tight ${textClassName}`}>
          <div className="flex items-center gap-1.5">
            <span className={`font-bold tracking-tight text-slate-900 dark:text-white ${sizeStyles.text}`}>
              Inbox
            </span>
            {crmBadge && (
              <span className={`font-extrabold uppercase whitespace-nowrap rounded-md bg-blue-600 text-white shadow-xs ${sizeStyles.badge}`}>
                Sales CRM
              </span>
            )}
          </div>
          <div className="h-[1.5px] w-full bg-slate-300 dark:bg-slate-700 my-0.5" />
          <span className={`font-medium tracking-wide text-slate-600 dark:text-slate-400 ${sizeStyles.sub}`}>
            Infotech Pvt.Ltd.
          </span>
        </div>
      )}
    </div>
  );
};
