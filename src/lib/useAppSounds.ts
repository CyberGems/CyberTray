/**
 * App sounds: the cyber-beep feedback, the folder navigation sound, the
 * launch thud and the blocked-action thud, with their preloading and the
 * zero-latency launch listener. The launch-sound URL resolution is a pure
 * export so it can be unit-tested; the hook keeps the refs and the effects.
 */
import { useCallback, useEffect, useRef } from 'react';
import { isElectron } from './appUtils';
import { localResourceUrl } from './iconSrc';
import type { CyberTrayConfig } from './configDefaults';

/** Safari pre-14 exposed the audio context under the webkit prefix. */
interface LegacyAudioWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

let globalAudioCtx: AudioContext | null = null;

export const DEFAULT_LAUNCH_SOUND = '/sounds/launch-thud.wav';

/**
 * Fallback URL for the launch sound when the preloaded element is gone:
 * http/data URLs pass through, local paths use the app protocol, and an
 * empty path falls back to the bundled default.
 */
export function resolveLaunchSoundUrl(soundPath: string): string {
  if (!soundPath) return DEFAULT_LAUNCH_SOUND;
  return soundPath.startsWith('http') || soundPath.startsWith('data:')
    ? soundPath
    : `local-resource:///${soundPath.replace(/\\/g, '/')}`;
}

function withAudioContext(action: (ctx: AudioContext) => void) {
  try {
    if (!globalAudioCtx) {
      globalAudioCtx = new (window.AudioContext || (window as LegacyAudioWindow).webkitAudioContext!)();
    }
    if (globalAudioCtx.state === 'suspended') {
      globalAudioCtx.resume();
    }
    action(globalAudioCtx);
  } catch {}
}


export interface AppSounds {
  playCyberBeep: () => void;
  playFolderSound: () => void;
  playLaunchSound: () => void;
  /** Low-pitch thud for actions the app refuses (e.g. hiding a pinned shelf). */
  playBlockedSound: () => void;
}

export function useAppSounds(config: CyberTrayConfig): AppSounds {
  const launchAudioRef = useRef<HTMLAudioElement | null>(null);
  const folderAudioRef = useRef<HTMLAudioElement | null>(null);

  // Preload and initialize audio objects to eliminate playback delay
  useEffect(() => {
    // Initialize folder tab sound
    let cancelled = false;
    const setup = async () => {
      try {
        const url = isElectron
          ? await window.electronAPI!.getBundledAssetUrl('sounds/cybertrayfolders.mp3')
          : '/sounds/cybertrayfolders.mp3';
        if (cancelled || !url) return;
        const audio = new Audio(url);
        audio.volume = 0.15;
        audio.load();
        folderAudioRef.current = audio;
      } catch (err) {
        console.error('Error preloading folder audio:', err);
      }
    };
    void setup();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const soundEnabled = config.soundEnabled !== false;
    const soundPath = config.soundPath || '';
    if (!soundEnabled) {
      launchAudioRef.current = null;
      return;
    }
    let cancelled = false;
    const setup = async () => {
      try {
        let url: string | null = null;
        if (soundPath) {
          url = soundPath.startsWith('http') || soundPath.startsWith('data:')
            ? soundPath
            : localResourceUrl(soundPath);
        } else if (isElectron) {
          // Chromium no decodifica audio servido por file://: se usa el protocolo propio.
          url = await window.electronAPI!.getBundledAssetUrl('sounds/launch-thud.wav');
        } else {
          url = DEFAULT_LAUNCH_SOUND;
        }
        if (cancelled || !url) return;
        const audio = new Audio(url);
        audio.volume = 0.25;
        audio.load(); // Force preload
        launchAudioRef.current = audio;
      } catch (err) {
        console.error('Error preloading launch audio:', err);
      }
    };
    void setup();
    return () => { cancelled = true; };
  }, [config.soundEnabled, config.soundPath]);

  // Listener para reproducir el sonido de lanzamiento con cero latencia
  useEffect(() => {
    if (isElectron) {
      const unsub = window.electronAPI!.onPlayLaunchSound(() => {
        if (launchAudioRef.current) {
          try {
            launchAudioRef.current.currentTime = 0;
            launchAudioRef.current.play().catch((err) => console.log('Audio play error:', err));
          } catch (err) {
            console.log('Audio play catch:', err);
          }
        }
      });
      return () => unsub();
    }
  }, []);

  const playCyberBeep = useCallback(() => {
    // Two-step sine chirp: the app's confirm/click feedback.
    withAudioContext((ctx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, ctx.currentTime);
      osc.frequency.setValueAtTime(1920, ctx.currentTime + 0.08);

      gain.gain.setValueAtTime(0.04, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    });
  }, []);


  // Sonido de cambio de pestaña (Folders)
  const playFolderSound = useCallback(() => {
    if (folderAudioRef.current) {
      try {
        folderAudioRef.current.currentTime = 0;
        folderAudioRef.current.play().catch(() => {});
      } catch {}
    }
  }, []);

  const playLaunchSound = useCallback(() => {
    try {
      if (launchAudioRef.current) {
        launchAudioRef.current.currentTime = 0;
        void launchAudioRef.current.play();
        return;
      }
      const audio = new Audio(resolveLaunchSoundUrl(String(config.soundPath || '')));
      audio.volume = 0.25;
      void audio.play();
    } catch (err) {
      console.log('Launch audio preview error:', err);
    }
  }, [config.soundPath]);

  // Sonido sutil de bloqueo (low-pitch thud, no annoying)
  const playBlockedSound = useCallback(() => {
    withAudioContext((ctx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.12);

      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    });
  }, []);


  return { playCyberBeep, playFolderSound, playLaunchSound, playBlockedSound };
}