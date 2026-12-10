import { describe, expect, it } from 'vitest';
import { DEFAULT_LAUNCH_SOUND, resolveLaunchSoundUrl } from './useAppSounds';

describe('resolveLaunchSoundUrl', () => {
  it('falls back to the bundled default without a path', () => {
    expect(resolveLaunchSoundUrl('')).toBe(DEFAULT_LAUNCH_SOUND);
  });

  it('passes http and data URLs through untouched', () => {
    expect(resolveLaunchSoundUrl('https://example.com/thud.wav')).toBe('https://example.com/thud.wav');
    expect(resolveLaunchSoundUrl('data:audio/wav;base64,AAAA')).toBe('data:audio/wav;base64,AAAA');
  });

  it('maps local paths to the app protocol with forward slashes', () => {
    expect(resolveLaunchSoundUrl('C:\\Sounds\\thud.wav')).toBe('local-resource:///C:/Sounds/thud.wav');
    expect(resolveLaunchSoundUrl('/tmp/thud.wav')).toBe('local-resource:////tmp/thud.wav');
  });
});