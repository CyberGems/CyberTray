import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { translate } from '../locales';

/**
 * Selector de carpeta con estética propia.
 *
 * Un `<select>` nativo abre el desplegable del sistema: fondo claro, azul de
 * Windows y cero relación con el tema. Este lo dibuja en un portal con
 * `position: fixed` para que ni el scroll del panel ni el `overflow` de las
 * tarjetas lo recorten.
 */

export interface FolderOption {
  id: string;
  name: string;
  color?: string;
}

interface FolderDropdownProps {
  value: string;
  options: FolderOption[];
  onChange: (id: string) => void;
  ariaLabel: string;
  disabled?: boolean;
  /** Texto cuando el valor no está entre las opciones. */
  fallbackLabel?: string;
}

const OPTION_HEIGHT = 28;
const MENU_PADDING = 8;
const MENU_MAX_HEIGHT = 224;

export default function FolderDropdown({
  value,
  options,
  onChange,
  ariaLabel,
  disabled = false,
  fallbackLabel = '',
}: FolderDropdownProps) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<{ left: number; top: number; width: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const current = options.find(option => option.id === value);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const height = Math.min(MENU_MAX_HEIGHT, options.length * OPTION_HEIGHT + MENU_PADDING);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < height + 8;
    setPlacement({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
      top: openUp ? Math.max(8, rect.top - height - 4) : rect.bottom + 4,
      width: rect.width,
    });
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // El panel también escucha Escape: aquí solo cierra el desplegable.
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    const close = () => setOpen(false);
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const optionButtons = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []);

  const focusOption = (index: number) => {
    const buttons = optionButtons();
    if (buttons.length === 0) return;
    const target = buttons[Math.max(0, Math.min(index, buttons.length - 1))];
    target?.focus();
  };

  const openAndFocus = (preferLast: boolean) => {
    setOpen(true);
    const selectedIndex = options.findIndex(option => option.id === value);
    const index = preferLast && selectedIndex === -1 ? options.length - 1 : Math.max(0, selectedIndex);
    requestAnimationFrame(() => requestAnimationFrame(() => focusOption(index)));
  };

  const onMenuKeyDown = (event: ReactKeyboardEvent) => {
    const buttons = optionButtons();
    if (buttons.length === 0) return;
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusOption(currentIndex < 0 ? 0 : (currentIndex + 1) % buttons.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusOption(currentIndex <= 0 ? buttons.length - 1 : currentIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusOption(buttons.length - 1);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(prev => !prev)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            openAndFocus(false);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            openAndFocus(true);
          }
        }}
        className={`min-w-0 flex-1 h-6 flex items-center gap-1 pl-1.5 pr-1 rounded-md border bg-[var(--ct-surface-3)] text-[10px] text-[var(--ct-text-2)] outline-none transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default ${
          open ? 'border-[var(--ct-info-400)]/50' : 'border-[var(--ct-border-2)] hover:border-[var(--ct-border-5)]'
        }`}
      >
        {current?.color && (
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: current.color }} />
        )}
        <span className="truncate flex-1 text-left">{current?.name ?? fallbackLabel}</span>
        <ChevronDown className={`ct-chevron w-3 h-3 shrink-0 text-[var(--ct-text-4)] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && placement && createPortal(
        <div
          ref={menuRef}
          data-folder-menu
          role="listbox"
          aria-label={ariaLabel}
          onKeyDown={onMenuKeyDown}
          style={{ left: placement.left, top: placement.top, width: placement.width }}
          className="ct-menu fixed z-[80] py-1 rounded-lg border border-[var(--ct-border-2)] bg-[var(--ct-bg-solid)] backdrop-blur-xl shadow-[0_12px_28px_rgba(0,0,0,0.85)] overflow-y-auto"
        >
          {options.length === 0 && (
            <p className="px-2 py-2 text-[11px] text-[var(--ct-text-4)]">{translate('explorer_no_folders')}</p>
          )}
          {options.map((option) => {
            const active = option.id === value;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(option.id);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className={`w-full h-7 flex items-center gap-1.5 px-2 text-[11px] text-left transition-colors cursor-pointer ${
                  active ? 'text-[var(--ct-info-300)] bg-[var(--ct-info-500)]/12' : 'text-[var(--ct-text-2)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-fill-hover)]'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: option.color || 'var(--ct-text-4)' }}
                />
                <span className="truncate flex-1">{option.name}</span>
                {active && <Check className="w-3 h-3 shrink-0" />}
              </button>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}
