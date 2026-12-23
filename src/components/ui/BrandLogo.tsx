import { useState } from 'react';

export const DTC_LOGO_SRC =
  '/assets/aistudio/WhatsApp_Image_2026-12-23_at_11.03.12_AM_6b5482de.jpeg';

interface BrandLogoProps {
  className?: string;
  compact?: boolean;
  onWhitePlate?: boolean;
}

export function BrandLogo({
  className = '',
  compact = false,
  onWhitePlate = false,
}: BrandLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`inline-flex items-center gap-2 font-display font-extrabold tracking-tight ${className}`}
      >
        <span className="text-[#D92014]">D</span>
        <span className={onWhitePlate ? 'text-[#0B2B48]' : 'text-white'}>T</span>
        <span className="text-[#D92014]">C</span>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center overflow-hidden ${
        onWhitePlate ? 'bg-white rounded-lg px-2.5 py-1.5 shadow-xs' : ''
      } ${className}`}
    >
      <img
        src={DTC_LOGO_SRC}
        alt="DTC — Dorar Tammam Contracting logo"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-auto object-contain select-none transition-transform duration-200 ${
          compact ? 'h-7' : 'h-10'
        }`}
      />
    </div>
  );
}
