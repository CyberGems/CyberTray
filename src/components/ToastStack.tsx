import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { translate } from '../locales';

export interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
  duration: number;
  actionLabel?: string;
  onAction?: () => void;
  detail?: string;
  onBodyClick?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}

interface ToastStackProps {
  toasts: ToastItem[];
  dismissToast: (id: number) => void;
  pauseToast?: (id: number) => void;
  resumeToast?: (id: number) => void;
}

export default function ToastStack({ toasts, dismissToast, pauseToast, resumeToast }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-relevant="additions text"
      className="fixed left-1/2 -translate-x-1/2 top-20 z-[90000] flex flex-col gap-2 pointer-events-none w-[min(92%,420px)]"
    >
      {toasts.map(t => (
        <div
          key={t.id}
          role={t.type === 'error' ? 'alert' : undefined}
          onMouseEnter={() => pauseToast?.(t.id)}
          onMouseLeave={() => resumeToast?.(t.id)}
          onFocus={() => pauseToast?.(t.id)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) resumeToast?.(t.id);
          }}
          className={`ct-toast group pointer-events-auto relative overflow-hidden rounded-xl border bg-[var(--ct-toast-bg)] backdrop-blur-md shadow-[0_4px_24px_rgba(0,0,0,0.55)] animate-toast-in ${
            t.onBodyClick ? 'cursor-pointer hover:brightness-110' : ''
          }`}
          style={{
            borderColor:
              t.type === 'error' ? 'rgba(244,63,94,0.5)'
              : t.type === 'success' ? 'var(--neon-glow-border)'
              : 'rgba(148,163,184,0.35)',
          }}
          onClick={() => {
            if (!t.onBodyClick) return;
            t.onBodyClick();
            dismissToast(t.id);
          }}
        >
          <div className={`flex gap-3 px-3.5 py-2.5 ${t.detail ? 'items-start' : 'items-center'}`}>
            <div className={`shrink-0 ${t.detail ? 'mt-0.5' : ''}`}>
              {t.type === 'success' && <CheckCircle2 className="w-5 h-5 text-[var(--neon-glow-color)]" />}
              {t.type === 'error' && <AlertTriangle className="w-5 h-5 text-[var(--ct-rose-400)]" />}
              {t.type === 'info' && <Info className="w-5 h-5 text-[var(--ct-text-2)]" />}
            </div>
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <p className="text-[12px] font-ui text-[var(--ct-text-strong)] leading-snug break-words">{t.message}</p>
              {t.detail && (
                <p className="text-[11px] text-[var(--ct-text-3)] leading-snug whitespace-pre-wrap line-clamp-3">
                  {t.detail}
                </p>
              )}
              {(t.actionLabel || t.secondaryActionLabel) && (
                <div className="flex items-center gap-2 pt-0.5">
                  {t.secondaryActionLabel && (
                    <button
                      onClick={(e) => { e.stopPropagation(); t.onSecondaryAction?.(); }}
                      className="shrink-0 text-[10px] font-cyber font-bold uppercase tracking-wider px-2.5 py-1 rounded-md border border-[var(--ct-border-control)] text-[var(--ct-text-2)] hover:bg-[var(--ct-fill-1)] transition-colors cursor-pointer"
                    >
                      {t.secondaryActionLabel}
                    </button>
                  )}
                  {t.actionLabel && (
                    <button
                      onClick={(e) => { e.stopPropagation(); t.onAction?.(); dismissToast(t.id); }}
                      className="shrink-0 text-[10px] font-cyber font-bold uppercase tracking-wider px-2.5 py-1 rounded-md border border-[var(--neon-glow-border)] text-[var(--neon-glow-color)] hover:bg-[var(--neon-glow-color-raw)]/10 transition-colors cursor-pointer"
                    >
                      {t.actionLabel}
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); dismissToast(t.id); }}
              aria-label={translate('toast_dismiss')}
              className="shrink-0 text-[var(--ct-text-4)] hover:text-[var(--ct-text)] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="absolute bottom-0 left-0 h-[2.5px] w-full bg-[var(--ct-fill-1)]">
            <div
              className="ct-toast-progress h-full w-full origin-left group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused]"
              style={{
                animation: `toast-shrink ${t.duration}ms linear forwards`,
                background:
                  t.type === 'error'
                    ? 'linear-gradient(90deg, var(--ct-rose-500), var(--ct-rose-400))'
                    : 'linear-gradient(90deg, var(--neon-glow-color), var(--ct-violet-500))',
                boxShadow: '0 0 8px var(--neon-glow-color-raw)',
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
