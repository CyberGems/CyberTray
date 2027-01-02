import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron } from '@playwright/test';

const SUPPORTED_LANGS = ['en', 'es', 'de', 'fr', 'it', 'pt'];
const LANG_LABELS = {
  en: 'English',
  es: 'Español',
  de: 'Deutsch',
  fr: 'Français',
  it: 'Italiano',
  pt: 'Português (Brasil)',
};
const THEMES = ['cyan', 'blue', 'violet', 'pink', 'rose', 'red', 'coral', 'amber', 'green', 'silver'];

/**
 * Website gallery composition (SUITE-CAPTURES + the _Website screenshots log):
 * the main window is captured maximized at 1536x835 DIP and the tray menu
 * keeps the app's own geometry with the flyout open; both publish as lossless
 * WebP at fixed gallery dimensions (1920x1043 and 954x773). `--seed` fills a
 * throwaway profile with CyberGems-branded sample data (a nested folder tree,
 * a full grid of shortcuts and original vector icons) over the maintainer's own
 * visual settings, then expands the folders sidebar and captures the dark,
 * Light and Gray main shots, the Appearance panel and the tray menus in all
 * three surfaces per language; `--webp <dir>` also
 * writes the published WebP set into that directory. The default gallery mode seeds the
 * same profile after the onboarding capture, so theme shots show a rich shelf
 * instead of an empty placeholder state. `--wiki` captures the wiki context set
 * per language: folder contents, corner hotspots, the Appearance panel in Light
 * and the tray flyout.
 */
const WEBSITE_MAIN_SIZE = { width: 1360, height: 760 };
/** Published gallery dimensions; all desktop-framed scenes publish at 1600x900. */
export const WEBSITE_PUBLISH = {
  'main': { width: 1600, height: 900 },
  'list-view': { width: 1600, height: 900 },
  'list-view-light': { width: 1600, height: 900 },
  'processes': { width: 1600, height: 900 },
  'settings': { width: 1600, height: 900 },
  'appearance': { width: 1600, height: 900 },
  'tray-menu': { width: 1600, height: 900 },
};

/** Tray "recent shortcuts" feed the flyout; paths MUST match websiteSampleData
 * because electron/main.ts filters recents against the library allowlist. */
const WEBSITE_RECENTS = [
  { name: 'Code Editor', path: 'C:\\Program Files\\Microsoft VS Code\\Code.exe' },
  { name: 'Terminal', path: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe' },
  { name: 'CyberNotes', path: 'C:\\Program Files\\CyberGems\\CyberNotes\\CyberNotes.exe' },
  { name: 'CyberSnap', path: 'C:\\Program Files\\CyberGems\\CyberSnap\\CyberSnap.exe' },
  { name: 'CyberPaste', path: 'C:\\Program Files\\CyberGems\\CyberPaste\\CyberPaste.exe' },
  { name: 'CyberClock', path: 'C:\\Program Files\\CyberGems\\CyberClock\\CyberClock.exe' },
];

/** Vector icons for the recents, in WEBSITE_RECENTS order. */
const WEBSITE_RECENT_ICONS = [
  { from: '#3b82f6', to: '#1d4ed8', glyph: 'code' },
  { from: '#475569', to: '#1e293b', glyph: 'terminal' },
  { from: '#a78bfa', to: '#7c3aed', glyph: 'note' },
  { from: '#ec4899', to: '#be185d', glyph: 'camera' },
  { from: '#34d399', to: '#059669', glyph: 'clipboard' },
  { from: '#22d3ee', to: '#0891b2', glyph: 'clock' },
];

/** The app's own dark canvas (BootLoader background); the tray window is
 * transparent in daily use, so tray captures composite over this color. */
const WEBSITE_CANVAS_COLOR = '#070b13';
/** Light-surface counterpart for the transparent tray window, so a Light menu
 * is not composited over the dark canvas. */
const WEBSITE_CANVAS_COLOR_LIGHT = '#eef1f6';

/** Tray Gray canvas: the end stop of the tray Gray card gradient (--ct-bg-card). */
const WEBSITE_CANVAS_COLOR_GRAY = '#09090b';

/**
 * CyberGems-branded sample shelf for the capture, per SUITE-CAPTURES: a nested
 * folder tree (so the FOLDERS sidebar shows subfolders) and enough shortcuts
 * to fill the grid instead of leaving it half empty, each with an original
 * vector icon. Folder and shortcut names follow the capture language (English
 * base, Spanish shipped); the other languages fall back to English like the
 * app's own default folders do.
 */
function websiteSampleData(lang) {
  const es = lang === 'es';
  const L = (en, esText) => (es ? esText : en);
  const folder = (id, name, color, parentId, order) => ({ id, name, color, parentId, order });
  const folders = [
    folder('cat_dev', L('Development', 'Desarrollo'), '#38bdf8', null, 0),
    folder('cat_dev_editors', L('Editors', 'Editores'), '#60a5fa', 'cat_dev', 0),
    folder('cat_dev_term', L('Terminals', 'Terminales'), '#22d3ee', 'cat_dev', 1),
    folder('cat_util', L('Utilities', 'Utilidades'), '#34d399', null, 1),
    folder('cat_util_sys', L('System', 'Sistema'), '#10b981', 'cat_util', 0),
    folder('cat_util_files', L('Files', 'Archivos'), '#fbbf24', 'cat_util', 1),
    folder('cat_design', L('Design', 'Diseño'), '#f472b6', null, 2),
    folder('cat_media', L('Media', 'Multimedia'), '#fb7185', null, 3),
    folder('cat_media_video', L('Video', 'Vídeo'), '#f97316', 'cat_media', 0),
    folder('cat_media_audio', 'Audio', '#a78bfa', 'cat_media', 1),
    folder('cat_chat', 'Chat', '#6366f1', null, 4),
    folder('cat_cg', 'CyberGems', '#fbbf24', null, 5),
  ];
  // [name, target, folder id, launch count, favorite, icon (from, to, glyph)]
  const rows = [
    ['Git Client', 'C:\\Program Files\\Git\\cmd\\git.exe', 'cat_dev', 57, true, { from: '#f97316', to: '#c2410c', glyph: 'git' }],
    ['API Client', 'C:\\Program Files\\CyberGems\\ApiClient\\ApiClient.exe', 'cat_dev', 44, false, { from: '#14b8a6', to: '#0f766e', glyph: 'link' }],
    ['Database Studio', 'C:\\Program Files\\CyberGems\\DbStudio\\DbStudio.exe', 'cat_dev', 21, false, { from: '#8b5cf6', to: '#6d28d9', glyph: 'database' }],
    ['Code Editor', 'C:\\Program Files\\Microsoft VS Code\\Code.exe', 'cat_dev_editors', 128, true, { from: '#3b82f6', to: '#1d4ed8', glyph: 'code' }],
    ['Markdown Studio', 'C:\\Program Files\\CyberGems\\Markdown\\Markdown.exe', 'cat_dev_editors', 33, false, { from: '#6366f1', to: '#4338ca', glyph: 'filetext' }],
    ['Terminal', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', 'cat_dev_term', 96, true, { from: '#475569', to: '#1e293b', glyph: 'terminal' }],
    ['PowerShell ISE', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell_ise.exe', 'cat_dev_term', 51, false, { from: '#2563eb', to: '#1e3a8a', glyph: 'bolt' }],
    ['SSH Tunnel', 'C:\\Program Files\\CyberGems\\SshTunnel\\SshTunnel.exe', 'cat_dev_term', 12, false, { from: '#7c3aed', to: '#5b21b6', glyph: 'shield' }],
    ['CyberPaste', 'C:\\Program Files\\CyberGems\\CyberPaste\\CyberPaste.exe', 'cat_util', 62, false, { from: '#34d399', to: '#059669', glyph: 'clipboard' }],
    ['CyberClock', 'C:\\Program Files\\CyberGems\\CyberClock\\CyberClock.exe', 'cat_util_sys', 41, false, { from: '#22d3ee', to: '#0891b2', glyph: 'clock' }],
    ['Disk Info', 'C:\\Program Files\\CyberGems\\DiskInfo\\DiskInfo.exe', 'cat_util_sys', 17, false, { from: '#64748b', to: '#334155', glyph: 'drive' }],
    ['Task Manager', 'C:\\Windows\\System32\\Taskmgr.exe', 'cat_util_sys', 73, false, { from: '#10b981', to: '#047857', glyph: 'gauge' }],
    ['Password Vault', 'C:\\Program Files\\CyberGems\\Vault\\Vault.exe', 'cat_util_sys', 36, false, { from: '#f59e0b', to: '#b45309', glyph: 'lock' }],
    ['CyberNotes', 'C:\\Program Files\\CyberGems\\CyberNotes\\CyberNotes.exe', 'cat_util_sys', 88, true, { from: '#a78bfa', to: '#7c3aed', glyph: 'note' }],
    ['CyberFiles', 'C:\\Program Files\\CyberGems\\CyberFiles\\CyberFiles.exe', 'cat_util_files', 54, false, { from: '#fbbf24', to: '#d97706', glyph: 'folder' }],
    ['CyberPDF', 'C:\\Program Files\\CyberGems\\CyberPDF\\CyberPDF.exe', 'cat_util_files', 30, false, { from: '#ef4444', to: '#b91c1c', glyph: 'pdf' }],
    ['CyberViewer', 'C:\\Program Files\\CyberGems\\CyberViewer\\CyberViewer.exe', 'cat_design', 47, true, { from: '#f472b6', to: '#db2777', glyph: 'image' }],
    ['CyberSnap', 'C:\\Program Files\\CyberGems\\CyberSnap\\CyberSnap.exe', 'cat_design', 112, false, { from: '#ec4899', to: '#be185d', glyph: 'camera' }],
    ['CyberWords', 'C:\\Program Files\\CyberGems\\CyberWords\\CyberWords.exe', 'cat_design', 26, false, { from: '#a855f7', to: '#7e22ce', glyph: 'text' }],
    ['Color Picker', 'C:\\Program Files\\CyberGems\\ColorPicker\\ColorPicker.exe', 'cat_design', 15, false, { from: '#fb7185', to: '#e11d48', glyph: 'palette' }],
    ['Media Player', 'C:\\Program Files\\CyberGems\\MediaPlayer\\MediaPlayer.exe', 'cat_media', 39, false, { from: '#f97316', to: '#ea580c', glyph: 'play' }],
    ['Screen Recorder', 'C:\\Program Files\\CyberGems\\ScreenRec\\ScreenRec.exe', 'cat_media_video', 28, false, { from: '#ef4444', to: '#991b1b', glyph: 'record' }],
    ['Video Converter', 'C:\\Program Files\\CyberGems\\VideoConvert\\VideoConvert.exe', 'cat_media_video', 11, false, { from: '#0ea5e9', to: '#0369a1', glyph: 'film' }],
    ['Music Player', 'C:\\Program Files\\CyberGems\\MusicPlayer\\MusicPlayer.exe', 'cat_media_audio', 65, false, { from: '#8b5cf6', to: '#6d28d9', glyph: 'music' }],
    ['Audio Editor', 'C:\\Program Files\\CyberGems\\AudioEditor\\AudioEditor.exe', 'cat_media_audio', 21, false, { from: '#a78bfa', to: '#6d28d9', glyph: 'audio' }],
    ['Chat Desktop', 'C:\\Program Files\\CyberGems\\ChatDesktop\\ChatDesktop.exe', 'cat_chat', 84, false, { from: '#6366f1', to: '#4f46e5', glyph: 'chat' }],
    ['Mail Client', 'C:\\Program Files\\CyberGems\\MailClient\\MailClient.exe', 'cat_chat', 59, false, { from: '#3b82f6', to: '#2563eb', glyph: 'mail' }],
    ['CyberTray', 'C:\\Program Files\\CyberGems\\CyberTray\\CyberTray.exe', 'cat_cg', 74, true, { from: '#22d3ee', to: '#0e7490', glyph: 'tray' }],
    ['CyberLauncher', 'C:\\Program Files\\CyberGems\\CyberLauncher\\CyberLauncher.exe', 'cat_cg', 43, false, { from: '#f59e0b', to: '#b45309', glyph: 'rocket' }],
    ['CyberGo', 'C:\\Program Files\\CyberGems\\CyberGo\\CyberGo.exe', 'cat_cg', 38, false, { from: '#38bdf8', to: '#0284c7', glyph: 'zap' }],
    ['CyberFeeds', 'C:\\Program Files\\CyberGems\\CyberFeeds\\CyberFeeds.exe', 'cat_cg', 29, false, { from: '#fb7185', to: '#be123c', glyph: 'rss' }],
    ['CyberWall', 'C:\\Program Files\\CyberGems\\CyberWall\\CyberWall.exe', 'cat_cg', 67, true, { from: '#fbbf24', to: '#b45309', glyph: 'monitor' }],
    ['CyberManager', 'C:\\Program Files\\CyberGems\\CyberManager\\CyberManager.exe', 'cat_cg', 22, false, { from: '#34d399', to: '#0f766e', glyph: 'sliders' }],
    ['CyberGems Portal', 'https://cybergems.org', 'cat_cg', 18, false, { from: '#c084fc', to: '#7e22ce', glyph: 'gem' }],
    ['Roadmap', 'https://cybergems.org/roadmap', 'cat_cg', 13, false, { from: '#facc15', to: '#ca8a04', glyph: 'map' }],
    ['Telemetry Dashboard', 'https://metrics.cybergems.org', 'cat_cg', 24, false, { from: '#818cf8', to: '#4338ca', glyph: 'chart' }],
  ];
  const shortcuts = rows.map(([name, target, category, usageCount, isFavorite, icon], index) => ({
    id: `sc_${String(index + 1).padStart(2, '0')}`,
    name,
    path: target,
    category,
    usageCount,
    ...(isFavorite ? { isFavorite: true } : {}),
    icon,
  }));
  return { folders, shortcuts };
}

/**
 * Original vector icons for the sample shelf: a tinted rounded square with a
 * stroked glyph. Drawn here on purpose so no third-party logo or icon set ends
 * up in the published gallery (SUITE-CAPTURES), and so the tiles read as real
 * apps instead of two-letter placeholders.
 */
const WEBSITE_GLYPHS = {
  code: '<polyline points="8.5 7 4 12 8.5 17"/><polyline points="15.5 7 20 12 15.5 17"/>',
  git: '<circle cx="6.5" cy="6" r="2.3"/><circle cx="6.5" cy="18" r="2.3"/><circle cx="17.5" cy="9" r="2.3"/><path d="M6.5 8.3v7.4"/><path d="M17.5 11.3c0 3.4-2.7 4.6-5.7 5"/><path d="M12 16.3a3 3 0 0 0-3.2 2"/>',
  link: '<path d="M10.5 13.5a3.5 3.5 0 0 0 5 0l2.6-2.6a3.5 3.5 0 1 0-5-5l-1.3 1.3"/><path d="M13.5 10.5a3.5 3.5 0 0 0-5 0l-2.6 2.6a3.5 3.5 0 1 0 5 5l1.3-1.3"/>',
  database: '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6"/><path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>',
  filetext: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><line x1="10" y1="12" x2="17" y2="12"/><line x1="10" y1="16" x2="15" y2="16"/>',
  terminal: '<polyline points="4.5 7 9 12 4.5 17"/><line x1="11.5" y1="17" x2="19" y2="17"/>',
  bolt: '<path d="M13 2 5 13.5h6L10 22l8-11.5h-6z"/>',
  shield: '<path d="M12 3 19 6v6c0 4.6-3 7.8-7 9-4-1.2-7-4.4-7-9V6z"/><polyline points="9 12 11.2 14.2 15.2 10"/>',
  clipboard: '<rect x="5.5" y="4.5" width="13" height="16" rx="2.4"/><rect x="9" y="2.6" width="6" height="3.6" rx="1.4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 16 14"/>',
  drive: '<rect x="3.5" y="5.5" width="17" height="6.5" rx="2"/><rect x="3.5" y="13" width="17" height="5.5" rx="1.8"/><circle cx="7" cy="8.75" r=".9" fill="#ffffff" stroke="none"/><circle cx="7" cy="15.75" r=".9" fill="#ffffff" stroke="none"/>',
  gauge: '<path d="M4 18a8 8 0 0 1 16 0"/><line x1="12" y1="18" x2="16" y2="12"/><circle cx="12" cy="18" r="1" fill="#ffffff" stroke="none"/>',
  note: '<path d="M6.5 3h8l3.5 3.6V21h-11.5z"/><path d="M14.5 3v4h3.5"/><line x1="9.5" y1="13" x2="15.5" y2="13"/><line x1="9.5" y1="16.5" x2="13.5" y2="16.5"/>',
  folder: '<path d="M3.5 7a2 2 0 0 1 2-2h3.7l2 2h7.3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2z"/>',
  pdf: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M9.6 17.5v-5h1.7a1.4 1.4 0 0 1 0 2.8H9.6"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.4"/><circle cx="8.7" cy="9.6" r="1.6"/><path d="M4.4 17.4 9.5 13l3 3 2.6-2.5 4.6 4"/>',
  camera: '<path d="M3 9.5A2.5 2.5 0 0 1 5.5 7h2.2l1.4-2.1h5.8L16.3 7h2.2A2.5 2.5 0 0 1 21 9.5v7A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5z"/><circle cx="12" cy="12.8" r="3.4"/>',
  text: '<path d="M5 7V4.5h14V7"/><line x1="12" y1="4.5" x2="12" y2="19.5"/><line x1="8.5" y1="19.5" x2="15.5" y2="19.5"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 1.4-2.2-.6-1.2.2-2.3 1.6-2.3H17a4 4 0 0 0 4-4c0-4.9-4-9.5-9-9.5z"/><circle cx="7.8" cy="11" r="1.1" fill="#ffffff" stroke="none"/><circle cx="11.6" cy="7.6" r="1.1" fill="#ffffff" stroke="none"/><circle cx="15.8" cy="10.6" r="1.1" fill="#ffffff" stroke="none"/>',
  play: '<circle cx="12" cy="12" r="9"/><polygon points="10 8.6 16 12 10 15.4" fill="#ffffff" stroke="none"/>',
  record: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.6" fill="#ffffff" stroke="none"/>',
  film: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.2"/><line x1="8" y1="4.5" x2="8" y2="19.5"/><line x1="16" y1="4.5" x2="16" y2="19.5"/><line x1="3.5" y1="9.5" x2="20.5" y2="9.5"/><line x1="3.5" y1="14.5" x2="20.5" y2="14.5"/>',
  music: '<circle cx="7" cy="17.5" r="2.6"/><circle cx="17" cy="15.5" r="2.6"/><path d="M9.6 17.5V7l9.4-2.2v8.9"/>',
  audio: '<path d="M3 12h2l2-5 3 12 3-16 3 11 2-2.5h3"/>',
  chat: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-5 4z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.4"/><polyline points="4 7.5 12 13.5 20 7.5"/>',
  tray: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>',
  rocket: '<path d="M12 2.5c3 1.6 4.5 4.6 4.5 8.2L19 14l-3.4 1"/><path d="M12 2.5c-3 1.6-4.5 4.6-4.5 8.2L5 14l3.4 1"/><path d="M8.6 15.5c0 2-.7 3.4-2 4.5 1.6.3 3.2-.2 4-1"/><path d="M15.4 15.5c0 2 .7 3.4 2 4.5-1.6.3-3.2-.2-4-1"/><circle cx="12" cy="9.5" r="1.6"/>',
  zap: '<path d="M13 2 4.5 13h6L9 22l8.5-11h-6z"/>',
  rss: '<circle cx="5.5" cy="18.5" r="1.6" fill="#ffffff" stroke="none"/><path d="M4 11.5a8.5 8.5 0 0 1 8.5 8.5"/><path d="M4 5a15 15 0 0 1 15 15"/>',
  monitor: '<rect x="3" y="4.5" width="18" height="12" rx="2.2"/><line x1="9" y1="20.5" x2="15" y2="20.5"/><line x1="12" y1="16.5" x2="12" y2="20.5"/>',
  sliders: '<line x1="5" y1="6" x2="19" y2="6"/><line x1="5" y1="12" x2="19" y2="12"/><line x1="5" y1="18" x2="19" y2="18"/><circle cx="9" cy="6" r="2" fill="#ffffff" stroke="none"/><circle cx="15" cy="12" r="2" fill="#ffffff" stroke="none"/><circle cx="8" cy="18" r="2" fill="#ffffff" stroke="none"/>',
  gem: '<path d="M6.5 3.5h11l3 5L12 21 3.5 8.5z"/><path d="M3.5 8.5h17"/><path d="M9 3.5 12 8.5l3-5"/>',
  chart: '<line x1="4" y1="20" x2="20" y2="20"/><rect x="6" y="11.5" width="3" height="8.5" rx="1"/><rect x="10.5" y="7.5" width="3" height="12.5" rx="1"/><rect x="15" y="4" width="3" height="16" rx="1"/>',
  globe: '<circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3c2.6 2.3 4 5.6 4 9s-1.4 6.7-4 9c-2.6-2.3-4-5.6-4-9s1.4-6.7 4-9z"/>',
  gamepad: '<path d="M7 8h10a4 4 0 0 1 4 4l-1 4.5a2.4 2.4 0 0 1-4.3.8L14 15h-4l-1.7 2.3A2.4 2.4 0 0 1 4 16.5L3 12a4 4 0 0 1 4-4z"/><line x1="7.5" y1="11" x2="7.5" y2="14"/><line x1="6" y1="12.5" x2="9" y2="12.5"/><circle cx="16.5" cy="11.6" r="1" fill="#ffffff" stroke="none"/><circle cx="18.2" cy="13.4" r="1" fill="#ffffff" stroke="none"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.5" r="1.2" fill="#ffffff" stroke="none"/>',
  map: '<path d="M9.5 4.5 3.5 6.5v13l6-2 5 2 6-2v-13l-6 2z"/><line x1="9.5" y1="4.5" x2="9.5" y2="17.5"/><line x1="14.5" y1="6.5" x2="14.5" y2="19.5"/>',
};

/** One app icon: a tinted rounded square with the glyph, as a 128px SVG. */
function appIconSvg({ from, to, glyph }) {
  const body = WEBSITE_GLYPHS[glyph] || '';
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">`
    + `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">`
    + `<stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>`
    + `</linearGradient></defs>`
    + `<rect x="4" y="4" width="120" height="120" rx="30" fill="url(#bg)"/>`
    + `<g transform="translate(32 32) scale(2.66667)" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${body}</g>`
    + `</svg>`,
    'utf-8',
  );
}

/** Rasterizes one PNG per shortcut; real files the app loads via iconPath. */
async function writeTileIcons(dataDir, shortcuts) {
  const sharp = (await import('sharp')).default;
  const iconsDir = path.join(dataDir, 'icons');
  fs.mkdirSync(iconsDir, { recursive: true });
  for (const shortcut of shortcuts) {
    const file = path.join(iconsDir, `${shortcut.id}.png`);
    await sharp(appIconSvg(shortcut.icon)).png().toFile(file);
    shortcut.iconPath = file;
  }
}

/** Recents carry their icon as a data URL, which loadRecentIcon accepts. */
async function recentIconDataUrls() {
  const sharp = (await import('sharp')).default;
  const urls = [];
  for (const icon of WEBSITE_RECENT_ICONS) {
    const buffer = await sharp(appIconSvg(icon)).png().toBuffer();
    urls.push(`data:image/png;base64,${buffer.toString('base64')}`);
  }
  return urls;
}

/**
 * Writes the config the app loads at boot (userData/cyber-tray-config.json).
 *
 * The visual settings mirror the maintainer's own dev profile so the published
 * shelf looks like the app in daily use: cyan accent, the preset-2 artwork
 * behind a soft blur and a light glass over it, and 59px tiles. The Light
 * capture keeps the same backdrop; the app ships a Light variant of it.
 */
async function writeWebsiteSeedConfig(dataDir, lang) {
  const { folders, shortcuts } = websiteSampleData(lang);
  await writeTileIcons(dataDir, shortcuts);
  const config = {
    __rev: 1,
    language: lang,
    onboardingDone: true,
    theme: 'cyan',
    surfaceTheme: 'default',
    iconSize: 59,
    sidebarCollapsed: false,
    hideOnBlur: true,
    hotspotCorners: ['top-right'],
    hotspotDelay: 300,
    bgType: 'image',
    bgGradient: 'preset-2',
    bgImage: 'preset-2',
    blurLevel: 17,
    opacity: 42,
    folderSchemaVersion: 2,
    categoriesList: [
      { id: 'all', name: 'All', color: '#a1a1a1', parentId: null, order: -1 },
      ...folders,
    ],
    shortcutsList: shortcuts.map(({ icon, ...shortcut }) => shortcut),
  };
  fs.writeFileSync(path.join(dataDir, 'cyber-tray-config.json'), JSON.stringify(config, null, 2), 'utf-8');
  return { recentIcons: await recentIconDataUrls() };
}

/** Moves the real cursor; the tray placement anchors on the cursor when no
 * tray bounds arrive, which is how captures pick the standard orientation. */
function moveCursor(point) {
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${point.x}, ${point.y})`,
  ]);
}

async function waitForTrayWindow(app, timeoutMs = 8000, notThis = null) {
  const started = Date.now();
  for (;;) {
    // A previous tray scene destroys its window on the next open, so a closed
    // page can still be listed for a moment; only a live page that is not the
    // one we already captured from is usable.
    const win = app.windows().find((w) => w !== notThis && !w.isClosed() && w.url().includes('tray-menu'));
    if (win) return win;
    if (Date.now() - started > timeoutMs) throw new Error('Tray menu window never appeared.');
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Publishes the WebP pair at the gallery dimensions; sharp is a devDependency. */
async function exportWebsiteWebp(outDir, webpOut, lang) {
  const sharp = (await import('sharp')).default;
  fs.mkdirSync(webpOut, { recursive: true });
  for (const [src, dst, view] of [
    [`main-${lang}.png`, `main-${lang}.webp`, 'main'],
    [`main-light-${lang}.png`, `main-light-${lang}.webp`, 'main'],
    [`main-gray-${lang}.png`, `main-gray-${lang}.webp`, 'main'],
    [`list-view-${lang}.png`, `list-view-${lang}.webp`, 'list-view'],
    [`list-view-light-${lang}.png`, `list-view-light-${lang}.webp`, 'list-view-light'],
    [`processes-${lang}.png`, `processes-${lang}.webp`, 'processes'],
    [`settings-${lang}.png`, `settings-${lang}.webp`, 'settings'],
    [`appearance-${lang}.png`, `appearance-${lang}.webp`, 'appearance'],
    [`tray-menu-${lang}.png`, `tray-menu-${lang}.webp`, 'tray-menu'],
    [`tray-menu-light-${lang}.png`, `tray-menu-light-${lang}.webp`, 'tray-menu'],
    [`tray-menu-gray-${lang}.png`, `tray-menu-gray-${lang}.webp`, 'tray-menu'],
  ]) {
    const inPath = path.join(outDir, src);
    const outPath = path.join(webpOut, dst);
    const { width, height } = WEBSITE_PUBLISH[view];
    let image = sharp(inPath);
    const meta = await image.metadata();
    // 125% capture machines already produce the publish size in physical pixels.
    if (meta.width !== width || meta.height !== height) image = image.resize(width, height, { kernel: 'lanczos3' });
    await image.webp({ lossless: true, effort: 6 }).toFile(outPath);
    const stat = fs.statSync(outPath);
    console.log(`WebP ${dst} (${width}x${height}, ${Math.round(stat.size / 1024)} KB)`);
  }
}

/**
 * Tray menu scene shared by the website and wiki modes: seed recents, open
 * the menu through the capture hook, wait for the show handshake, paint the
 * app's dark canvas and open the recents flyout.
 */
async function captureTrayMenuScene(app, page, seed, lang, outDir, manifest, filename, view, canvas = WEBSITE_CANVAS_COLOR, previousTrayPage = null) {
  await page.evaluate(
    (items) => window.electronAPI.setTrayRecents(items),
    WEBSITE_RECENTS.map((item, index) => ({ ...item, iconPath: seed.recentIcons[index] })),
  );
  await page.waitForTimeout(400);
  // SUITE-CAPTURES fixes the tray orientation: card on the left, flyout on
  // its right, toward the chevrons. The placement picks the side from the
  // anchor and the Windows tray sits in the right half, so anchor the menu
  // with the real cursor parked in the left half, then restore it.
  const work = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
  const savedCursor = await app.evaluate(({ screen }) => screen.getCursorScreenPoint());
  moveCursor({ x: work.x + Math.round(work.width * 0.25), y: work.y + Math.round(work.height * 0.45) });
  await app.evaluate(() => globalThis.__cybertrayShots?.showTrayMenu());
  const trayPage = await waitForTrayWindow(app, 8000, previousTrayPage);
  await trayPage.waitForLoadState('domcontentloaded');
  // The stage leaves is-offscreen only on the tray-menu-show event; if that
  // event raced the renderer load the menu stays hidden, so push reveal
  // again (the ready handshake's own call) until window and stage agree.
  for (let attempt = 0; attempt < 8; attempt++) {
    const ready = await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => {
        if (w.isDestroyed()) return false;
        return w.webContents.getURL().includes('tray-menu');
      });
      if (!win || !win.isVisible()) return false;
      return !win.webContents.isDestroyed();
    });
    const released = await trayPage
      .evaluate(() => !document.querySelector('#stage')?.classList.contains('is-offscreen'))
      .catch(() => false);
    if (ready && released) break;
    await new Promise((r) => setTimeout(r, 500));
    await app.evaluate(() => globalThis.__cybertrayShots?.revealTrayMenu());
  }
  await trayPage.waitForSelector('#stage:not(.is-offscreen)', { state: 'visible', timeout: 10000 });
  await trayPage.waitForFunction(
    () => (document.querySelector('#head')?.textContent || '').trim().length > 0,
    undefined,
    { timeout: 10000 },
  );
  // Content assertion: the header documents the build actually captured.
  const headVersion = await trayPage.evaluate(
    (v) => (document.querySelector('#head')?.textContent || '').includes(v),
    `v${pkgVersion}`,
  );
  if (!headVersion) throw new Error(`Capture assertion failed: tray header does not show v${pkgVersion}.`);
  const flyoutSide = await trayPage.evaluate(() => document.querySelector('#stage')?.dataset.flyoutSide);
  if (flyoutSide !== 'right') {
    throw new Error(`Capture assertion failed: tray flyout side is "${flyoutSide}"; SUITE-CAPTURES fixes card-left / flyout-right.`);
  }
  try {
    // Open the recents flyout like a user hovering the trigger row; the window
    // keeps the app's own geometry (card + flyout), no resize: the ready
    // handler would snap it back and the tight crop beats empty canvas.
    await trayPage.hover('[data-flyout-trigger="recents"]');
    await trayPage.waitForSelector('#flyoutRecents:not([aria-hidden="true"])', { state: 'visible', timeout: 5000 });
    await trayPage.waitForTimeout(450);
    // SUITE-CAPTURES: the flyout must sit aligned with the row that opened
    // it (clamped inside its slot), never floating at the card edge.
    const alignment = await trayPage.evaluate(() => {
      const trigger = document.querySelector('[data-flyout-trigger="recents"]');
      const flyout = document.getElementById('flyoutRecents');
      if (!trigger || !flyout || !flyout.parentElement) return null;
      const triggerRect = trigger.getBoundingClientRect();
      const flyoutRect = flyout.getBoundingClientRect();
      const slotRect = flyout.parentElement.getBoundingClientRect();
      const maxTop = Math.max(0, slotRect.height - flyoutRect.height);
      const expected = slotRect.top + Math.min(Math.max(triggerRect.top - slotRect.top, 0), maxTop);
      return { actual: flyoutRect.top, expected };
    });
    if (!alignment || Math.abs(alignment.actual - alignment.expected) > 2) {
      throw new Error(`Capture assertion failed: tray flyout is not aligned with its trigger row (top ${alignment?.actual}px, expected ${alignment?.expected}px).`);
    }
    // Strip the unpackaged-dev header chip so gallery captures match installed builds.
    await trayPage.evaluate(() => {
      document.querySelectorAll('.head-dev').forEach((el) => el.remove());
    });
    const devChips = await trayPage.locator('.head-dev').count();
    if (devChips !== 0) {
      throw new Error(`Capture assertion failed: tray header still shows ${devChips} Dev chip(s).`);
    }
    // Capture with alpha and trim outer padding so captures.mjs stage places
    // the rounded tray cards directly over the desktop wallpaper with zero box.
    const alphaPath = path.join(outDir, `.tray-alpha-${lang}.png`);
    await trayPage.screenshot({ path: alphaPath, omitBackground: true });
    const sharp = (await import('sharp')).default;
    const finalPath = path.join(outDir, filename);
    await sharp(alphaPath).trim().png().toFile(finalPath);
    fs.rmSync(alphaPath, { force: true });
    const stat = fs.statSync(finalPath);
    manifest.push({ file: filename, lang, view, bytes: stat.size });
    console.log(`Captured ${filename} (${Math.round(stat.size / 1024)} KB)`);
  } finally {
    moveCursor(savedCursor);
  }
  return trayPage;
}

/**
 * Opens every folder that has children so the FOLDERS sidebar shows the seeded
 * tree (the sidebar only auto-expands the active path). The chevron is the only
 * control in the aside carrying aria-expanded, so it doubles as the selector.
 */
async function expandSidebarTree(page) {
  for (let i = 0; i < 24; i++) {
    const collapsed = page.locator('aside button[aria-expanded="false"]');
    if ((await collapsed.count()) === 0) return;
    // el.click() dispatches the event without moving the pointer, so no folder
    // is left painted with the hover background in the shot.
    await collapsed.first().evaluate((el) => el.click()).catch(() => {});
    await page.waitForTimeout(60);
  }
  throw new Error('Capture assertion failed: the folders sidebar never finished expanding.');
}

/**
 * Switches the live surface through the renderer's own config API and waits for
 * the root element to report it, so a silently ignored change cannot publish a
 * dark file under a Light name.
 */
async function applyLiveSurface(page, surface) {
  await page.evaluate(async (value) => {
    await window.electronAPI.saveConfig({ surfaceTheme: value });
  }, surface);
  await page.waitForFunction(
    (value) => document.querySelector('[data-surface]')?.getAttribute('data-surface') === value,
    surface,
    { timeout: 8000 },
  );
  await page.waitForTimeout(400);
}

async function captureWebsiteLang(lang, opts, outDir, manifest, webpOut) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `cybertray-site-${lang}-`));
  const seed = await writeWebsiteSeedConfig(dataDir, lang);
  let app;
  let savedShelfCursor = null;

  try {
    const env = { ...process.env, CYBERTRAY_USER_DATA_DIR: dataDir, CYBERTRAY_SHOTS_HOOK: '1' };
    delete env.ELECTRON_RUN_AS_NODE;

    app = await electron.launch({
      args: [path.resolve(import.meta.dirname, '..')],
      env,
    });
    savedShelfCursor = await app.evaluate(({ screen }) => screen.getCursorScreenPoint());

    const page = await waitForMainWindow(app);
    // A seeded profile skips the wizard; guard in case the flag ever moves.
    const onboarding = page.locator('[role="dialog"]').first();
    if (await onboarding.isVisible().catch(() => false)) {
      await onboarding.locator('button[aria-label]').first().click();
      await onboarding.waitFor({ state: 'hidden' });
    }
    await app.evaluate(() => globalThis.__cybertrayShots?.showShelf());
    await configureBounds(app, WEBSITE_MAIN_SIZE.width, WEBSITE_MAIN_SIZE.height);
    moveCursor({ x: 0, y: 0 });

    // The boot overlay covers the shelf until the renderer finishes loading;
    // wait for it to unmount plus one settled frame before capturing.
    await page.waitForSelector('div[class*="z-[100]"]', { state: 'detached', timeout: 20000 }).catch(() => {});
    await page.locator('input').first().waitFor({ state: 'visible', timeout: 10000 });
    // Show the nested folders, like the maintainer's own profile.
    await expandSidebarTree(page);

    await capture(page, outDir, `main-${lang}.png`, { lang, view: 'website-main' }, manifest);

    // Light twin of the hero: the app page lists both, so it carries the same
    // seeded shelf with the Light surface and the Light artwork preset.
    await applyLiveSurface(page, 'light');
    await capture(page, outDir, `main-light-${lang}.png`, { lang, view: 'website-main-light' }, manifest);
    await applyLiveSurface(page, 'default');

    // Gray twin of the hero: the third suite surface, same seeded shelf.
    await applyLiveSurface(page, 'gray');
    await capture(page, outDir, `main-gray-${lang}.png`, { lang, view: 'website-main-gray' }, manifest);
    await applyLiveSurface(page, 'default');

    // List view: compact horizontal rows across the same seeded shelf.
    const listRadio = page.locator('button[role="radio"]:has(svg.lucide-list)').first();
    const gridRadio = page.locator('button[role="radio"]:has(svg.lucide-layout-grid)').first();
    await listRadio.evaluate((el) => el.click());
    await page.waitForFunction(
      () => document.querySelector('button[role="radio"] svg.lucide-list')?.closest('button')?.getAttribute('aria-checked') === 'true',
      undefined,
      { timeout: 5000 },
    );
    await page.waitForTimeout(350);
    await capture(page, outDir, `list-view-${lang}.png`, { lang, view: 'website-list-view' }, manifest);
    // Light twin of the list view: the Light surface shows the neutral row
    // shadows and AA ink of the list layout too.
    await applyLiveSurface(page, 'light');
    await capture(page, outDir, `list-view-light-${lang}.png`, { lang, view: 'website-list-view-light' }, manifest);
    await applyLiveSurface(page, 'default');
    await gridRadio.evaluate((el) => el.click());
    await page.waitForFunction(
      () => document.querySelector('button[role="radio"] svg.lucide-layout-grid')?.closest('button')?.getAttribute('aria-checked') === 'true',
      undefined,
      { timeout: 5000 },
    );
    await page.waitForTimeout(250);

    // Process Matrix modal: click scan so live running processes populate cleanly.
    const procBtn = page.locator('button:has(svg.lucide-activity)').first();
    await procBtn.evaluate((el) => el.click());
    const procDialog = page.getByRole('dialog').first();
    await procDialog.waitFor({ state: 'visible', timeout: 8000 });
    const scanBtn = procDialog.locator('button:has(svg.lucide-refresh-cw)').first();
    await scanBtn.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(200);
    if (await scanBtn.isEnabled().catch(() => false)) {
      await scanBtn.evaluate((el) => el.click());
    }
    await page.waitForFunction(
      () => {
        const dialog = document.querySelector('[role="dialog"]');
        if (!dialog) return false;
        const pidMatches = (dialog.textContent || '').match(/PID\s+\d+/g) || [];
        return pidMatches.length >= 5;
      },
      undefined,
      { timeout: 25000 },
    );
    await page.waitForTimeout(450);
    await capture(page, outDir, `processes-${lang}.png`, { lang, view: 'website-processes' }, manifest);
    await page.keyboard.press('Escape');
    await procDialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);

    // General Settings panel: the complete Settings drawer with its four tabs,
    // search field, and General page at the top.
    await openSettingsGeneral(page);
    await assertSettingsGeneral(page, lang);
    await page.waitForTimeout(350);
    await capture(page, outDir, `settings-${lang}.png`, { lang, view: 'website-settings' }, manifest);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);

    // Appearance picker: the shared card with the mini-window theme previews
    // and all ten colour-only accent swatches.
    await openSettingsAppearance(page);
    const appearanceCard = page.locator('[data-appearance-card]');
    const swatchCount = await page.locator('[data-tint-id]').count();
    const themeCardCount = await page.locator('[data-theme-card]').count();
    if (swatchCount !== 10 || themeCardCount !== 3) {
      throw new Error(`Capture assertion failed: the appearance card shows ${themeCardCount} theme cards and ${swatchCount} accent swatches.`);
    }
    if (!(await appearanceCard.isVisible())) {
      throw new Error('Capture assertion failed: the unified appearance card is not visible.');
    }
    const expectedTitle = lang === 'es' ? 'Tema de la interfaz' : 'Interface Theme';
    if (!(await page.getByText(expectedTitle, { exact: true }).first().isVisible())) {
      throw new Error('Capture assertion failed: the unified appearance card title is missing.');
    }
    await page.waitForTimeout(350);
    await capture(page, outDir, `appearance-${lang}.png`, { lang, view: 'website-appearance' }, manifest);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);

    const darkTrayPage = await captureTrayMenuScene(app, page, seed, lang, outDir, manifest, `tray-menu-${lang}.png`, 'website-tray-menu');

    // The tray menu follows the surface too, so the gallery carries its Light
    // and Gray twins as well, each composited over its own surface canvas.
    await applyLiveSurface(page, 'light');
    const lightTrayPage = await captureTrayMenuScene(
      app, page, seed, lang, outDir, manifest,
      `tray-menu-light-${lang}.png`, 'website-tray-menu', WEBSITE_CANVAS_COLOR_LIGHT, darkTrayPage,
    );
    await applyLiveSurface(page, 'gray');
    await captureTrayMenuScene(
      app, page, seed, lang, outDir, manifest,
      `tray-menu-gray-${lang}.png`, 'website-tray-menu', WEBSITE_CANVAS_COLOR_GRAY, lightTrayPage,
    );
    await applyLiveSurface(page, 'default');

    if (webpOut) await exportWebsiteWebp(outDir, webpOut, lang);
  } finally {
    if (savedShelfCursor) moveCursor(savedShelfCursor);
    if (app) await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

/**
 * Wiki context captures (SUITE-CAPTURES "ilustración documental"): one set
 * per language showing folder contents, the corner hotspots section, the
 * Appearance panel in Light and the tray menu with its recents flyout, all
 * from the seeded profile.
 */
async function captureWikiLang(lang, opts, outDir, manifest) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `cybertray-wiki-${lang}-`));
  const seed = await writeWebsiteSeedConfig(dataDir, lang);
  let app;

  try {
    const env = { ...process.env, CYBERTRAY_USER_DATA_DIR: dataDir, CYBERTRAY_SHOTS_HOOK: '1' };
    delete env.ELECTRON_RUN_AS_NODE;

    app = await electron.launch({
      args: [path.resolve(import.meta.dirname, '..')],
      env,
    });

    const page = await waitForMainWindow(app);
    const onboarding = page.locator('[role="dialog"]').first();
    if (await onboarding.isVisible().catch(() => false)) {
      await onboarding.locator('button[aria-label]').first().click();
      await onboarding.waitFor({ state: 'hidden' });
    }
    await app.evaluate(() => globalThis.__cybertrayShots?.showShelf());
    await configureBounds(app, 1280, 800);
    await page.waitForSelector('div[class*="z-[100]"]', { state: 'detached', timeout: 20000 }).catch(() => {});
    await page.locator('input').first().waitFor({ state: 'visible', timeout: 10000 });

    // 1. Folder contents: open a seeded folder from the sidebar.
    const folderName = lang === 'es' ? 'Desarrollo' : 'Development';
    await page.locator('aside div.group', { hasText: folderName }).first().click();
    await page.waitForTimeout(350);
    // The label and the folder segments are separate spans; assert that some
    // compact container shows both, so the check covers the opened folder and
    // not just the label regardless of the row's internal structure.
    const crumbOk = await page.evaluate(
      ({ folder, es }) => {
        const re = es ? /contenido de la carpeta:/i : /folder contents:/i;
        return [...document.querySelectorAll('div,header,span')].some((e) => {
          const t = e.textContent || '';
          return t.length < 120 && re.test(t) && t.toLowerCase().includes(folder.toLowerCase());
        });
      },
      { folder: folderName, es: lang === 'es' },
    );
    if (!crumbOk) {
      throw new Error(`Capture assertion failed: the breadcrumb does not show the opened folder ${folderName}.`);
    }
    await capture(page, outDir, `wiki-shelf-folders-${lang}.png`, { lang, view: 'wiki-folders' }, manifest);

    // 1b. Keyboard shortcuts sheet, opened from its real Ctrl+/ shortcut.
    await page.evaluate(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true, cancelable: true }),
      );
    });
    const shortcutsSheet = page.locator('[data-shortcuts-sheet-overlay]');
    await shortcutsSheet.waitFor({ state: 'visible', timeout: 8000 });
    const shortcutsTitle = lang === 'es' ? 'Atajos de teclado' : 'Keyboard shortcuts';
    const sheetTitle = shortcutsSheet.locator('h2').first();
    await assertContent(page, sheetTitle, shortcutsTitle);
    const sheetGroups = await shortcutsSheet.locator('section').count();
    if (sheetGroups < 5) {
      throw new Error(`Capture assertion failed: the shortcuts sheet shows ${sheetGroups} groups.`);
    }
    await capture(page, outDir, `wiki-shortcuts-modal-${lang}.png`, { lang, view: 'wiki-shortcuts-modal' }, manifest);
    await page.keyboard.press('Escape');
    await shortcutsSheet.waitFor({ state: 'hidden', timeout: 5000 });

    // 2. Settings panel on the General tab, at the top, and its corner
    //    hotspots section lower in the same tab.
    await openSettingsGeneral(page);
    await assertSettingsGeneral(page, lang);
    await page.waitForTimeout(350);
    await capture(page, outDir, `wiki-settings-general-${lang}.png`, { lang, view: 'wiki-settings-general' }, manifest);
    const hotspotsTitle = lang === 'es' ? 'Hotspots de esquina' : 'Corner hotspots';
    const hotspotsHeading = page.getByText(hotspotsTitle, { exact: true }).first();
    await assertContent(page, hotspotsHeading, hotspotsTitle);
    await hotspotsHeading.scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await capture(page, outDir, `wiki-hotspots-${lang}.png`, { lang, view: 'wiki-hotspots' }, manifest);

    // 3. Appearance in Light: the surface switch plus the four Light variants of
    //    the built-in artwork, which no other scene shows. The surface goes back
    //    to the default afterwards so the tray scene keeps its dark canvas.
    await page.getByRole('tab', { name: lang === 'es' ? 'Apariencia' : 'Appearance' }).first().click();
    await page.waitForTimeout(300);
    const surfaceGroup = page
      .getByRole('radiogroup', { name: lang === 'es' ? 'Tema de la interfaz' : 'Interface Theme' })
      .first();
    const setSurface = async (label, expected) => {
      await surfaceGroup.getByRole('radio', { name: label, exact: true }).click();
      await page.waitForTimeout(250);
      const applied = await page.evaluate(
        (value) => document.querySelector('[data-surface]')?.getAttribute('data-surface') === value,
        expected,
      );
      if (!applied) throw new Error(`Capture assertion failed: the surface did not switch to ${expected}.`);
    };
    await setSurface(lang === 'es' ? 'Claro' : 'Light', 'light');
    await page
      .getByRole('button', { name: lang === 'es' ? 'Imagen' : 'Image', exact: true })
      .first()
      .click();
    await page.locator('button[data-preset]').first().waitFor({ state: 'visible', timeout: 10000 });
    const lightArtwork = await page.evaluate(() => {
      const thumbs = [...document.querySelectorAll('button[data-preset] img')];
      return thumbs.length >= 4 && thumbs.every((img) => (img.getAttribute('src') || '').includes('light_'));
    });
    if (!lightArtwork) {
      throw new Error('Capture assertion failed: the preset grid is not showing the Light artwork.');
    }
    await page
      .getByText(lang === 'es' ? 'Imágenes de fondo' : 'Background images', { exact: true })
      .first()
      .scrollIntoViewIfNeeded();
    // The wiki illustration documents the unified appearance card, so return
    // the settings panel to the top and assert all ten swatches are present.
    await page.locator('[role="dialog"] [role="tabpanel"]').evaluate((el) => { el.scrollTop = 0; });
    await page.locator('[data-appearance-card]').scrollIntoViewIfNeeded();
    const wikiSwatches = await page.locator('[data-tint-id]').count();
    const wikiThemeCards = await page.locator('[data-theme-card]').count();
    if (wikiSwatches !== 10 || wikiThemeCards !== 3) {
      throw new Error(`Capture assertion failed: the appearance panel shows ${wikiThemeCards} theme cards and ${wikiSwatches} accent swatches.`);
    }
    await page.waitForTimeout(350);
    await capture(page, outDir, `wiki-appearance-light-${lang}.png`, { lang, view: 'wiki-appearance' }, manifest);
    await setSurface('CyberTray', 'default');

    await page.keyboard.press('Escape');
    await page.locator('button[aria-selected="true"]').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);

    // 3. Tray menu with the recents flyout open.
    await captureTrayMenuScene(app, page, seed, lang, outDir, manifest, `wiki-tray-flyout-${lang}.png`, 'wiki-tray-flyout');
  } finally {
    if (app) await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const opts = {
    out: 'test-results/shots',
    langs: ['en', 'es'],
    themes: ['cyan', 'violet', 'green'],
    seed: false,
    wiki: false,
    webp: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) opts.out = argv[++i];
    else if (arg === '--seed') opts.seed = true;
    else if (arg === '--wiki') opts.wiki = true;
    else if (arg === '--webp' && argv[i + 1]) opts.webp = argv[++i];
    else if (arg === '--langs' && argv[i + 1]) {
      opts.langs = argv[++i]
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => SUPPORTED_LANGS.includes(s));
    } else if (arg === '--themes' && argv[i + 1]) {
      opts.themes = argv[++i]
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => THEMES.includes(s));
    }
  }
  if (!opts.langs.length) throw new Error(`No valid languages specified. Supported: ${SUPPORTED_LANGS.join(', ')}`);
  if (!opts.themes.length) throw new Error(`No valid themes specified. Supported: ${THEMES.join(', ')}`);
  return opts;
}

async function waitForMainWindow(app) {
  for (let attempt = 0; attempt < 100; attempt++) {
    for (const win of app.windows()) {
      const url = win.url();
      if (url.endsWith('/index.html') && !url.includes('tray-menu')) {
        await win.waitForLoadState('domcontentloaded');
        return win;
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  return page;
}

async function configureBounds(app, width = 1280, height = 800) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const ready = await app.evaluate(({ BrowserWindow }, dims) => {
      const win = BrowserWindow.getAllWindows().find((w) => {
        if (w.isDestroyed()) return false;
        const url = w.webContents.getURL();
        return url.endsWith('/index.html') && !url.includes('tray-menu');
      });
      if (!win || !win.isVisible()) return false;
      win.setResizable(true);
      win.setSize(dims.width, dims.height);
      win.center();
      return true;
    }, { width, height });
    if (ready) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('CyberTray main window did not become visible in time.');
}

const pkgVersion = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'package.json'), 'utf-8')).version;

/** Refuses to publish pixels whose content does not match the running app. */
async function assertContent(page, locator, what) {
  try {
    await locator.first().waitFor({ state: 'visible', timeout: 5000 });
  } catch {
    throw new Error(`Capture assertion failed: ${what}.`);
  }
}

async function clearHoverAndFocus(page) {
  await page.mouse.move(1, 1).catch(() => {});
  await page.evaluate(() => {
    const el = document.activeElement;
    if (el && typeof el.blur === 'function') el.blur();
  }).catch(() => {});
  await page.waitForTimeout(200);
}

async function capture(page, outDir, filename, meta, manifest) {
  const target = path.join(outDir, filename);
  await clearHoverAndFocus(page);
  await page.waitForTimeout(250);
  await page.screenshot({ path: target });
  const stat = fs.statSync(target);
  manifest.push({ file: filename, ...meta, bytes: stat.size });
  console.log(`Captured ${filename} (${Math.round(stat.size / 1024)} KB)`);
}

async function openSettingsGeneral(page) {
  const settingsBtn = page.locator('button[aria-expanded]:has(svg.lucide-settings)').first();
  if ((await settingsBtn.getAttribute('aria-expanded')) !== 'true') {
    await settingsBtn.evaluate((el) => el.click());
  }
  await page.getByRole('tab').first().waitFor({ state: 'visible' });
  const generalTab = page.locator('#settings-tab-general');
  if ((await generalTab.getAttribute('aria-selected')) !== 'true') {
    await generalTab.evaluate((el) => el.click());
  }
  await page.locator('#settings-tabpanel').waitFor({ state: 'visible' });
  await page.locator('#settings-tabpanel').evaluate((el) => { el.scrollTop = 0; });
}

async function assertSettingsGeneral(page, lang) {
  const title = lang === 'es' ? 'Ajustes' : 'Settings';
  if (!(await page.getByRole('dialog', { name: title }).isVisible())) {
    throw new Error(`Capture assertion failed: the ${title} panel is not visible.`);
  }
  if ((await page.locator('#settings-tab-general').getAttribute('aria-selected')) !== 'true') {
    throw new Error('Capture assertion failed: the General tab is not selected.');
  }
  const languageTitle = lang === 'es' ? 'Idioma' : 'Language';
  await assertContent(page, page.getByText(languageTitle, { exact: true }), `${languageTitle} section in Settings`);
  const scrollTop = await page.locator('#settings-tabpanel').evaluate((el) => el.scrollTop);
  if (Math.abs(scrollTop) > 1) {
    throw new Error(`Capture assertion failed: Settings is scrolled to ${scrollTop}px instead of the top.`);
  }
}

async function openSettingsAppearance(page) {
  const settingsBtn = page.locator('button[aria-expanded]:has(svg.lucide-settings)').first();
  if ((await settingsBtn.getAttribute('aria-expanded')) !== 'true') {
    await settingsBtn.click();
  }
  await page.getByRole('tab').first().waitFor({ state: 'visible' });
  await page.getByRole('tab').nth(1).click();
  await page.locator('[data-appearance-card]').waitFor({ state: 'visible' });
  await page.locator('[data-tint-id]').first().waitFor({ state: 'visible' });
}

async function captureLang(lang, opts, outDir, manifest) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `cybertray-shots-${lang}-`));
  let app;

  try {
    const env = { ...process.env, CYBERTRAY_USER_DATA_DIR: dataDir };
    delete env.ELECTRON_RUN_AS_NODE;

    app = await electron.launch({
      args: [path.resolve(import.meta.dirname, '..')],
      env,
    });

    let page = await waitForMainWindow(app);
    const onboarding = page.locator('[role="dialog"]').first();
    await onboarding.waitFor({ state: 'visible' });
    await configureBounds(app, 1280, 800);

    // 1. Onboarding in target language.
    await onboarding.locator('button[aria-pressed]', { hasText: LANG_LABELS[lang] }).click();
    await page.waitForTimeout(200);
    await capture(page, outDir, `onboarding-${lang}-cyan.png`, { lang, theme: 'cyan', view: 'onboarding' }, manifest);

    // Skip wizard via top-right close button without scanning system apps.
    await onboarding.locator('button[aria-label]').first().click();
    await onboarding.waitFor({ state: 'hidden' });
    await page.waitForTimeout(450);

    // 2. Theme shots need a rich shelf (SUITE-CAPTURES forbids empty
    // placeholder states): relaunch the same throwaway profile seeded with
    // the CyberGems sample data; the wizard is already captured, so the
    // seeded onboardingDone flag keeps it out of the way.
    await app.close();
    app = null;
    await writeWebsiteSeedConfig(dataDir, lang);
    app = await electron.launch({
      args: [path.resolve(import.meta.dirname, '..')],
      env,
    });
    page = await waitForMainWindow(app);
    await configureBounds(app, 1280, 800);
    await page.waitForTimeout(450);

    // The seeded shelf must show sample tiles, never an empty placeholder.
    await assertContent(page, page.getByText('CyberPaste').first(), 'seeded tile CyberPaste');

    // 3. Capture shelf and Settings -> Appearance across requested themes.
    for (const theme of opts.themes) {
      const themeIndex = THEMES.indexOf(theme);
      await openSettingsAppearance(page);
      await page.locator('[data-tint-id]').nth(themeIndex).click();
      await page.waitForTimeout(250);

      if (theme === opts.themes[0]) {
        await capture(
          page,
          outDir,
          `settings-appearance-${lang}-${theme}.png`,
          { lang, theme, view: 'settings-appearance' },
          manifest,
        );
      }

      await page.keyboard.press('Escape');
      await page.locator('button[aria-selected="true"]').waitFor({ state: 'hidden' });
      await capture(page, outDir, `shelf-${lang}-${theme}.png`, { lang, theme, view: 'shelf' }, manifest);
    }
  } finally {
    if (app) await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const outDir = path.resolve(process.cwd(), opts.out);
  fs.mkdirSync(outDir, { recursive: true });

  const manifest = [];
  if (opts.wiki) {
    for (const lang of opts.langs) {
      await captureWikiLang(lang, opts, outDir, manifest);
    }
  } else if (opts.seed) {
    const webpOut = opts.webp ? path.resolve(process.cwd(), opts.webp) : null;
    for (const lang of opts.langs) {
      await captureWebsiteLang(lang, opts, outDir, manifest, webpOut);
    }
  } else {
    for (const lang of opts.langs) {
      await captureLang(lang, opts, outDir, manifest);
    }
  }

  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify({ app: 'CyberTray', generatedAt: new Date().toISOString(), shots: manifest }, null, 2),
  );
  console.log(`Done: ${manifest.length} screenshots written to ${outDir}`);
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
