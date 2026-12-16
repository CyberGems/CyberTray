import { useEffect, useRef, type RefObject } from 'react';

/**
 * Accesibilidad de los modales.
 *
 * - Escape cierra el modal.
 * - El foco queda atrapado dentro del modal mientras está abierto (Tab no se
 *   escapa al contenido de detrás).
 * - Al abrir, el foco entra en el modal; al cerrar, vuelve al elemento que
 *   lo tenía antes.
 */
export function useModalAccessibility(
  modalRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
  onClose?: () => void,
  foregroundRef?: RefObject<HTMLElement | null>,
  onEscapeIntercept?: (event: KeyboardEvent) => boolean
) {
  // Callers pass inline onClose arrows, recreated on every render. Keeping
  // the latest one in a ref and out of the effect deps stops the capture/
  // restore effect from re-running (and stealing focus back to the first
  // control) on each keystroke typed into the modal (CT-KB-001).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onEscapeInterceptRef = useRef(onEscapeIntercept);
  onEscapeInterceptRef.current = onEscapeIntercept;

  useEffect(() => {
    if (!isOpen) return;
    const modal = modalRef.current;
    if (!modal) return;

    const active = document.activeElement;
    const previouslyFocused = active instanceof HTMLElement && !modal.contains(active) ? active : null;

    const focusableSelector = [
      'a[href]',
      'button:not([disabled])',
      'input:not([disabled])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      '[tabindex]:not([tabindex="-1"])',
    ].join(',');

    const focusFirst = () => {
      const target =
        modal.querySelector<HTMLElement>('[data-autofocus]') ??
        modal.querySelector<HTMLElement>(focusableSelector);
      target?.focus();
    };

    // El foco entra en el modal en el siguiente fotograma, cuando ya está montado.
    const raf = requestAnimationFrame(focusFirst);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof Node && foregroundRef?.current?.contains(event.target)) return;
      if (event.key === 'Escape' && onCloseRef.current) {
        // A shortcut recorder owns Escape while it is capturing a chord.
        if (event.target instanceof Element && event.target.closest('[data-hotkey-recording="true"]')) return;
        if (onEscapeInterceptRef.current?.(event)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(modal.querySelectorAll<HTMLElement>(focusableSelector))
        .filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || !modal.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', handleKeyDown, true);
      previouslyFocused?.focus?.();
    };
    // onClose is read through onCloseRef on purpose (see above).
  }, [isOpen, modalRef, foregroundRef]);
}
