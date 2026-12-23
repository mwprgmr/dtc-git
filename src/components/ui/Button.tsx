import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'navy' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#D92014] text-white hover:bg-[#B8180E] border border-transparent shadow-xs disabled:bg-[#D92014]/40',
  navy:
    'bg-[#0B2B48] text-white hover:bg-[#113A5F] border border-transparent shadow-xs disabled:bg-[#0B2B48]/40',
  secondary:
    'bg-white text-[#0B2B48] hover:bg-[#F3F1ED] border border-[#D4D7DC] hover:border-[#0B2B48]/30 disabled:text-slate-400 disabled:bg-slate-50',
  ghost:
    'bg-transparent text-[#0B2B48]/75 hover:text-[#0B2B48] hover:bg-slate-100 border border-transparent',
  danger:
    'bg-[#B8180E] text-white hover:bg-[#96120A] border border-transparent disabled:bg-red-300',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs gap-1.5 rounded-md',
  md: 'px-4 py-2 text-sm gap-2 rounded-lg',
};

export function Button({
  variant = 'primary',
  size = 'md',
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center font-semibold tracking-tight whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:active:scale-100 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
