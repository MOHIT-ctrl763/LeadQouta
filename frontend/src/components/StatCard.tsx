import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

export interface StatCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  trend?: {
    label: string;
    direction: 'up' | 'down' | 'neutral';
  };
  icon?: LucideIcon;
  to?: string;
  onClick?: () => void;
  highlight?: boolean;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'violet';
  className?: string;
}

const TREND_CLASSES = {
  up: 'text-emerald-700',
  down: 'text-rose-700',
  neutral: 'text-slate-600',
};

const ICON_TONE_CLASSES = {
  default: 'bg-brand-50 text-brand-700',
  success: 'bg-emerald-50 text-emerald-700',
  warning: 'bg-amber-50 text-amber-700',
  danger: 'bg-rose-50 text-rose-700',
  violet: 'bg-violet-50 text-violet-700',
};

export function StatCard({
  label,
  value,
  subtext,
  trend,
  icon: Icon,
  to,
  onClick,
  highlight = false,
  tone = 'default',
  className = '',
}: StatCardProps) {
  const isInteractive = Boolean(to || onClick);

  const baseClasses = [
    'block w-full text-left rounded-xl border p-5 transition-all',
    highlight
      ? 'border-brand-600 bg-brand-50/40 ring-2 ring-brand-600/15'
      : 'border-slate-200 bg-white',
    isInteractive
      ? 'cursor-pointer hover:border-brand-400 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2'
      : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p
              className={`text-sm font-medium ${
                highlight ? 'text-brand-800' : 'text-slate-500'
              }`}
            >
              {label}
            </p>
            {isInteractive && (
              <ArrowUpRight
                className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-700"
                aria-hidden="true"
              />
            )}
          </div>
          <p className="mt-2 truncate text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {value}
          </p>
        </div>
        {Icon && (
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              highlight
                ? 'bg-brand-700 text-white'
                : ICON_TONE_CLASSES[tone]
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
        )}
      </div>

      {(subtext || trend) && (
        <div className="mt-3 flex items-center gap-2 text-xs">
          {trend && (
            <span
              className={`font-medium tabular-nums ${TREND_CLASSES[trend.direction]}`}
            >
              {trend.label}
            </span>
          )}
          {trend && subtext && (
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
          )}
          {subtext && (
            <span className={highlight ? 'text-brand-700 font-medium' : 'text-slate-500'}>
              {subtext}
            </span>
          )}
        </div>
      )}
    </>
  );

  if (to) {
    return (
      <Link to={to} className={`group ${baseClasses}`}>
        {content}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`group ${baseClasses}`}>
        {content}
      </button>
    );
  }

  return <div className={baseClasses}>{content}</div>;
}
