import type { ComponentType } from 'react';

interface StatCardProps {
  label: string;
  value: number | string | null;
  caption: string;
  icon: ComponentType<{ className?: string }>;
  tone?: 'default' | 'warning' | 'danger' | 'success';
  isLoading?: boolean;
}

const TONE_ICON_STYLES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'bg-blue-50 text-blue-700',
  warning: 'bg-amber-50 text-amber-700',
  danger: 'bg-red-50 text-red-700',
  success: 'bg-emerald-50 text-emerald-700',
};

const TONE_VALUE_STYLES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'text-slate-900',
  warning: 'text-amber-700',
  danger: 'text-red-700',
  success: 'text-slate-900',
};

export function StatCard({
  label,
  value,
  caption,
  icon: Icon,
  tone = 'default',
  isLoading = false,
}: StatCardProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between min-h-[124px]">
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-slate-600 leading-snug">{label}</span>
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${TONE_ICON_STYLES[tone]}`}
          aria-hidden="true"
        >
          <Icon className="w-4 h-4" />
        </div>
      </div>

      <div className="mt-3">
        {isLoading ? (
          <div className="h-7 w-16 bg-slate-200/80 rounded animate-pulse" />
        ) : (
          <div
            className={`text-2xl font-semibold tracking-tight tabular-nums ${
              value === null ? 'text-slate-400' : TONE_VALUE_STYLES[tone]
            }`}
          >
            {value === null ? '—' : typeof value === 'number' ? value.toLocaleString('en-US') : value}
          </div>
        )}
        <p className="text-xs text-slate-500 mt-1">{caption}</p>
      </div>
    </div>
  );
}
