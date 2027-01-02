import { useMemo, useState, type MouseEvent } from 'react';
import { ExternalLink, RefreshCw, Rocket, Sparkles, X } from 'lucide-react';
import { getLocale, translate } from '../locales';
import { releaseNotesHighlights } from '../lib/releaseNotes';
import type { PendingUpdate } from '../lib/update';

interface UpdateNoticeProps {
  status: PendingUpdate;
  installed?: string;
  noticeRef: (element: HTMLDivElement | null) => void;
  onDismiss: () => void;
  onSkip: (version: string) => void;
  onDownload: (version: string) => Promise<void>;
  showTooltip: (event: MouseEvent, text: string) => void;
  hideTooltip: () => void;
}

const BUTTON = 'inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const SECONDARY = `${BUTTON} text-[var(--ct-text-2)] hover:bg-[var(--ct-fill-2)] hover:text-[var(--ct-text)]`;
const PRIMARY = `${BUTTON} update-notice-primary`;

export default function UpdateNotice({
  status, installed = '', noticeRef, onDismiss, onSkip, onDownload, showTooltip, hideTooltip,
}: UpdateNoticeProps) {
  const locale = getLocale();
  const { version, releaseUrl, releaseNotes, notesLoading, portableUrl } = status.release;
  const [actionError, setActionError] = useState<{ state: PendingUpdate['state']; message: string } | null>(null);
  const notes = useMemo(() => releaseNotesHighlights(releaseNotes, locale), [releaseNotes, locale]);
  const installing = status.state === 'installing';
  const downloading = status.state === 'downloading';
  const title = {
    available: translate('update_available'),
    downloading: translate(status.state === 'downloading' && status.cancelling ? 'update_cancelling' : 'update_downloading'),
    downloaded: translate('update_ready'),
    installing: translate('update_installing'),
  }[status.state];
  const closeLabel = translate(downloading ? 'update_background' : 'update_dismiss');
  const failure = (actionError?.state === status.state && actionError.message)
    || (status.state === 'available' && status.downloadFailed && translate('update_download_failed'))
    || (status.state === 'downloaded' && status.installFailed && translate('update_install_failed'));

  const runAction = async (action: () => Promise<void>, message: string) => {
    setActionError(null);
    try {
      await action();
    } catch (error) {
      console.error('[Updater] Could not complete the requested action:', error);
      setActionError({ state: status.state, message });
    }
  };

  const openExternal = async (url: string) => {
    const result = await window.electronAPI?.openExternal(url);
    if (!result?.success) throw new Error(result?.error || 'Could not open the update URL');
  };

  const formatSize = (bytes: number) => new Intl.NumberFormat(locale, {
    style: 'unit', unit: 'megabyte', maximumFractionDigits: 1,
  }).format(bytes / 1_000_000);

  return (
    <div
      ref={noticeRef}
      tabIndex={-1}
      role="status"
      aria-live="polite"
      aria-labelledby="update-notice-heading update-notice-version"
      data-no-dead-zone
      className="ct-modal update-notice custom-scrollbar fixed bottom-5 right-5 z-[70] flex max-h-[calc(100%-2.5rem)] w-[510px] max-w-[calc(100%-2.5rem)] flex-col gap-3 overflow-auto rounded-xl border border-[var(--neon-glow-border)] bg-[var(--ct-bg-deep)] px-4 py-3.5 text-[var(--ct-text-strong)] shadow-[var(--ct-modal-shadow)]"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (!installing) onDismiss();
        }
      }}
    >
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--neon-glow-color-raw)] text-[var(--neon-glow-color)]">
          {downloading || installing ? <RefreshCw size={16} className="motion-safe:animate-spin" />
            : status.state === 'downloaded' ? <Rocket size={16} /> : <Sparkles size={16} />}
        </span>
        <div className="flex flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
          <h2 id="update-notice-heading" className="font-cyber text-sm font-bold text-[var(--ct-text-strong)]">{title}</h2>
          <div className="flex items-center gap-1.5">
            {installed && (
              <span
                role="img"
                aria-label={translate('update_installed_version', { version: installed })}
                className="rounded border border-[var(--ct-border-control)] bg-[var(--ct-bg-raised-60)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--ct-text-2)] [overflow-wrap:anywhere]"
              >
                v{installed}
              </span>
            )}
            {installed && <span aria-hidden="true" className="text-[var(--ct-text-4)]">→</span>}
            <span
              id="update-notice-version"
              role="img"
              aria-label={translate('update_available_version', { version })}
              className="update-notice-version rounded bg-[var(--neon-glow-color-raw)] px-1.5 py-0.5 font-mono text-[11px] font-bold [overflow-wrap:anywhere]"
            >
              v{version}
            </span>
          </div>
        </div>
        <button
          type="button"
          aria-label={closeLabel}
          onClick={() => { hideTooltip(); onDismiss(); }}
          onMouseEnter={event => showTooltip(event, closeLabel)}
          onMouseLeave={hideTooltip}
          disabled={installing}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--ct-text-3)] hover:bg-[var(--ct-fill-2)] hover:text-[var(--ct-text)] disabled:opacity-50"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <section className="rounded-lg border border-[var(--ct-border-2)] bg-[var(--ct-fill-1)] px-3 py-2.5">
        <h3 className="font-cyber text-[11px] font-bold uppercase tracking-wider text-[var(--ct-text-3)]">{translate('about_release_notes')}</h3>
        {notes.length > 0 ? (
          <>
            <ul className="selectable-text custom-scrollbar mt-1 max-h-28 list-disc space-y-1 overflow-auto pl-4 text-xs leading-relaxed text-[var(--ct-text-strong)] [overflow-wrap:anywhere] marker:text-[var(--neon-glow-color)]">
              {notes.map((note, index) => <li key={index}>{note}</li>)}
            </ul>
          </>
        ) : (
          <p className="mt-1 text-xs text-[var(--ct-text-3)]">
            {translate(notesLoading ? 'update_notes_loading' : 'update_notes_unavailable')}
          </p>
        )}
      </section>

      {downloading && (
        <div className="space-y-1 text-xs text-[var(--ct-text-2)]">
          <div className="flex flex-wrap justify-between gap-x-2">
            <span id="update-progress-label">{translate('update_progress')}</span>
            <span>
              {status.transferred !== undefined && status.total
                ? `${formatSize(status.transferred)} / ${formatSize(status.total)}`
                : `${status.percent}%`}
            </span>
          </div>
          <progress className="update-progress" max={100} value={status.percent} aria-labelledby="update-progress-label" />
        </div>
      )}

      {portableUrl && <p className="text-xs text-[var(--ct-text-3)]">{translate('update_portable_hint')}</p>}
      {failure && <p role="alert" className="text-xs text-[var(--ct-text-strong)]">{failure}</p>}

      <div className="update-notice-actions flex flex-wrap justify-end gap-1.5">
        {status.state === 'available' && (
          <>
            <button type="button" className={SECONDARY} onClick={() => {
              void runAction(() => openExternal(releaseUrl), translate('update_open_failed'));
            }}>
              <ExternalLink size={13} aria-hidden="true" />
              {translate('update_github')}
            </button>
            <button type="button" className={SECONDARY} onClick={() => onSkip(version)}>
              {translate('update_skip')}
            </button>
            <button type="button" className={SECONDARY} onClick={onDismiss}>
              {translate('update_later')}
            </button>
            <button type="button" className={PRIMARY} onClick={() => {
              if (portableUrl) {
                void runAction(() => openExternal(portableUrl), translate('update_open_failed'));
              } else {
                void runAction(() => onDownload(version), translate('update_download_failed'));
              }
            }}>
              {translate(portableUrl ? 'update_download_portable' : 'update_now')}
            </button>
          </>
        )}
        {downloading && (
          <>
            <button type="button" className={SECONDARY} onClick={onDismiss}>{translate('update_background')}</button>
            <button type="button" className={SECONDARY} disabled={status.cancelling} onClick={() => {
              void runAction(async () => { await window.electronAPI?.cancelUpdateDownload(version); }, translate('update_cancel_failed'));
            }}>
              {translate('update_cancel')}
            </button>
          </>
        )}
        {status.state === 'downloaded' && (
          <>
            <button type="button" className={SECONDARY} onClick={onDismiss}>{translate('update_later')}</button>
            <button type="button" className={PRIMARY} onClick={() => {
              void runAction(async () => { await window.electronAPI?.installUpdate(version); }, translate('update_install_failed'));
            }}>
              {translate('update_restart')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
