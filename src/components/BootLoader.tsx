import { motion, useReducedMotion } from 'motion/react';
import { CyberTrayWordmark } from './CyberTrayLogo';
import CyberTrayMark from './CyberTrayMark';
import { translate } from '../locales';

/**
 * Pantalla de arranque.
 *
 * Cubre la ventana hasta que la configuración está cargada, para que no se vea
 * el estado vacío ("no hay accesos") durante el primer frame. Muestra el icono
 * de la aplicación a tamaño grande, la marca y una línea de progreso
 * indeterminada.
 *
 * El icono es el vectorial de `CyberTrayMark`, no el PNG, porque sus cuatro
 * piezas interiores se animan por separado con un zoom escalonado.
 *
 * El fondo coincide con el `backgroundColor` de la BrowserWindow (#070b13), así
 * que la transición desde el primer frame de Chromium no produce destellos.
 */
export default function BootLoader() {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--ct-bg-app)]"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.28, ease: 'easeOut' }}
      role="status"
      aria-live="polite"
      aria-busy="true"
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, color-mix(in srgb, var(--brand-mid, #249bb3) 13%, transparent), transparent 62%)',
        }}
      />

      <motion.div className="relative flex flex-col items-center">
        {/*
          El icono entra rápido y sin desplazamiento: la secuencia de pulsos
          arranca a los 180 ms, así que si compartiera el fundido de 400 ms del
          texto el primer cuadrado crecería mientras el conjunto todavía está
          medio transparente y no se vería.
        */}
        <motion.div
          className="relative"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduceMotion ? 0 : 0.16, ease: 'easeOut' }}
        >
          <div
            className="pointer-events-none absolute left-1/2 top-1/2 h-[250%] w-[250%] -translate-x-1/2 -translate-y-1/2 rounded-full"
            aria-hidden="true"
            style={{
              background:
                'radial-gradient(circle, color-mix(in srgb, var(--brand-bright, #5fd4e8) 16%, transparent), color-mix(in srgb, var(--brand-mid, #249bb3) 5%, transparent) 46%, transparent 68%)',
            }}
          />
          <div
            className="relative"
            style={{
              filter: 'drop-shadow(0 0 26px color-mix(in srgb, var(--brand-tab, #7bc6d4) 22%, transparent))',
            }}
          >
            <CyberTrayMark
              animated={!reduceMotion}
              className="relative h-[clamp(140px,20vmin,260px)] w-[clamp(140px,20vmin,260px)]"
            />
          </div>
        </motion.div>

        <motion.div
          className="flex flex-col items-center"
          initial={reduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.4, delay: reduceMotion ? 0 : 0.08, ease: 'easeOut' }}
        >
          <CyberTrayWordmark className="mt-8 text-[22px] uppercase tracking-[0.34em] text-[var(--ct-text-2)]" />

          <div className="mt-6 h-[3px] w-64 overflow-hidden rounded-full bg-[var(--ct-bg-raised-70)]" aria-hidden="true">
            {reduceMotion ? (
              <span className="block h-full w-1/3 rounded-full bg-[var(--neon-glow-color)] opacity-70" />
            ) : (
              <motion.span
                className="block h-full w-1/3 rounded-full bg-[var(--neon-glow-color)]"
                animate={{ x: ['-120%', '340%'] }}
                transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
              />
            )}
          </div>

          <span className="mt-4 text-[10px] font-mono uppercase tracking-[0.32em] text-[var(--ct-text-4)]">
            {translate('boot_loading')}
          </span>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
