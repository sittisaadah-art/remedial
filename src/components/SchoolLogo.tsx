import { useState } from 'react';

interface SchoolLogoProps {
  className?: string;
}

export function SchoolLogo({ className = 'h-10 w-auto' }: SchoolLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="flex items-center gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0B5584] font-display text-sm font-bold text-white">
          AR
        </div>
        <div className="leading-tight">
          <div className="font-display text-sm font-bold text-[#0B5584]">AR ROHMAH BOGOR</div>
          <div className="text-[11px] font-medium text-slate-600">
            International Islamic Boarding School
          </div>
        </div>
      </div>
    );
  }

  return (
    <img
      src="/assets/logo-arrohmah.png"
      alt="Logo SMP Ar Rohmah Bogor IIBS"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-contain ${className}`}
    />
  );
}
