import type { ComponentType } from 'react';

interface StatCardProps {
  label: string;
  value: number | string | null;
  caption: string;
  icon: ComponentType<{ className?: string }>;
  tone?: 'default' | 'warning' | 'danger' | 'success';
  isLoading?: boolean;
  delayMs?: number;
}

const TONE_ICON_STYLES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'bg-[#0B2B48]/6 text-[#0B2B48] group-hover:bg-[#0B2B48] group-hover:text-white',
  warning: 'bg-amber-50 text-amber-700 group-hover:bg-amber-600 group-hover:text-white',
  danger: 'bg-[#FEF2F1] text-[#D92014] group-hover:bg-[#D92014] group-hover:text-white',
  success: 'bg-emerald-50 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white',
};

const TONE_VALUE_STYLES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'text-[#0B2B48]',
  warning: 'text-amber-700',
  danger: 'text-[#D92014]',
  success: 'text-[#0B2B48]',
};

export function StatCard({
  label,
  value,
  caption,
  icon: Icon,
  tone = 'default',
  isLoading = false,
  delayMs = 0,
}: StatCardProps) {
  return (
    <div
      style={{ animationDelay: `${delayMs}ms` }}
      className="group animate-enter-up dtc-card-interactive bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col justify-between min-h-[132px]"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-semibold text-[#756E62] tracking-wide leading-snug">
          {label}
        </span>
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-all duration-200 group-hover:scale-105 ${TONE_ICON_STYLES[tone]}`}
          aria-hidden="true"
        >
          <Icon className="w-4 h-4" />
        </div>
      </div>

      <div className="mt-4">
        {isLoading ? (
          <div className="h-8 w-20 bg-slate-200/80 rounded animate-pulse" />
        ) : (
          <div
            className={`font-display text-3xl font-extrabold tracking-tight leading-none tabular-nums ${
              value === null ? 'text-slate-300' : TONE_VALUE_STYLES[tone]
            }`}
          >
            {value === null
              ? '—'
              : typeof value === 'number'
                ? value.toLocaleString('en-US')
                : value}
          </div>
        )}
        <p className="text-xs text-slate-500 mt-2">{caption}</p>
      </div>
    </div>
  );
}
