'use strict';

const I18N = {
  en: {
    title: 'Keep CyberTray visible in the tray',
    bodyPrefix: 'Windows hides new icons behind the',
    bodySuffix: ' arrow. Drag CyberTray onto the taskbar, or pin it in Windows Settings.',
    dontShow: "Don't show again",
    gotIt: 'Got it',
    openSettings: 'Open Windows Settings',
    close: 'Close',
  },
  es: {
    title: 'Mantén CyberTray visible en la bandeja',
    bodyPrefix: 'Windows oculta los iconos nuevos detrás de la flecha',
    bodySuffix: '. Arrastra CyberTray a la barra de tareas, o fíjalo en Configuración de Windows.',
    dontShow: 'No mostrar más',
    gotIt: 'Entendido',
    openSettings: 'Abrir Configuración de Windows',
    close: 'Cerrar',
  },
  de: {
    title: 'CyberTray im Infobereich sichtbar halten',
    bodyPrefix: 'Windows blendet neue Symbole hinter dem Pfeil',
    bodySuffix: ' aus. Ziehe CyberTray auf die Taskleiste oder hefte es in den Windows-Einstellungen an.',
    dontShow: 'Nicht mehr anzeigen',
    gotIt: 'Verstanden',
    openSettings: 'Windows-Einstellungen öffnen',
    close: 'Schließen',
  },
  fr: {
    title: 'Garder CyberTray visible dans la zone de notification',
    bodyPrefix: 'Windows masque les nouvelles icônes derrière la flèche',
    bodySuffix: '. Faites glisser CyberTray vers la barre des tâches ou épinglez-le dans les Paramètres Windows.',
    dontShow: 'Ne plus afficher',
    gotIt: 'Compris',
    openSettings: 'Ouvrir les paramètres Windows',
    close: 'Fermer',
  },
  it: {
    title: 'Mantieni CyberTray visibile nella barra delle applicazioni',
    bodyPrefix: 'Windows nasconde le nuove icone dietro la freccia',
    bodySuffix: '. Trascina CyberTray sulla barra delle applicazioni o fissalo nelle Impostazioni di Windows.',
    dontShow: 'Non mostrare più',
    gotIt: 'Ho capito',
    openSettings: 'Apri Impostazioni di Windows',
    close: 'Chiudi',
  },
  pt: {
    title: 'Manter o CyberTray visível na bandeja',
    bodyPrefix: 'O Windows oculta novos ícones atrás da seta',
    bodySuffix: '. Arraste o CyberTray para a barra de tarefas ou fixe-o nas Configurações do Windows.',
    dontShow: 'Não mostrar novamente',
    gotIt: 'Entendi',
    openSettings: 'Abrir Configurações do Windows',
    close: 'Fechar',
  },
};

let currentLang = 'en';
let isAutomatic = true;

const titleEl = document.getElementById('title');
const bodyPrefixEl = document.getElementById('bodyPrefix');
const bodySuffixEl = document.getElementById('bodySuffix');
const dontShowRowEl = document.getElementById('dontShowRow');
const dontShowInputEl = document.getElementById('dontShowInput');
const dontShowTextEl = document.getElementById('dontShowText');
const gotItBtn = document.getElementById('gotIt');
const openSettingsBtn = document.getElementById('openSettings');
const gotItLabel = document.getElementById('gotItLabel');
const openSettingsLabel = document.getElementById('openSettingsLabel');
const closeBtn = document.getElementById('close');
const cardEl = document.querySelector('.card');
const stageEl = document.querySelector('.tray-pin-anim-stage');

/** Transparent bleed around the card in tray-pin-tip.css; the window height
    is the card height plus this bleed on both sides. */
const SHELL_PADDING = 44;
const STAGE_ICON_SRC = '../icon.png';

/** Arrow tip inside the cursor SVG viewBox (18x22) and the hold offset: how
    far the tip sits above-left of the icon centre while the pointer carries it. */
const CURSOR_TIP = { x: 2.2, y: 1.8, viewW: 18, viewH: 22 };
const CURSOR_HOLD = { x: -6, y: -5 };

/** Read the real boxes (with the choreography parked at its first frame) and
    feed the drop and pointer targets to the keyframes through CSS variables,
    so the dragged icon lands on the open slot centre and each click lands on
    its target even when the language or the font moves the taskbar items. */
function measureChoreography() {
  if (!stageEl) return;
  const slotTarget = stageEl.querySelector('.tray-pin-anim-slot-target');
  const chevron = stageEl.querySelector('.tray-pin-anim-chevron');
  const drag = stageEl.querySelector('.tray-pin-anim-drag');
  const cursor = stageEl.querySelector('.tray-pin-anim-cursor');
  if (!slotTarget || !chevron || !drag || !cursor) return;

  const tracks = typeof stageEl.getAnimations === 'function'
    ? stageEl.getAnimations({ subtree: true })
    : [];
  const parked = tracks
    .filter((track) => typeof track.currentTime === 'number')
    .map((track) => ({ track, at: track.currentTime, running: track.playState === 'running' }));
  for (const item of parked) {
    try {
      item.track.pause();
      item.track.currentTime = 0;
    } catch (error) { /* keep the unfinished frame */ }
  }

  try {
    const stageBox = stageEl.getBoundingClientRect();
    const originX = stageBox.left + stageEl.clientLeft;
    const originY = stageBox.top + stageEl.clientTop;
    const slotBox = slotTarget.getBoundingClientRect();
    const chevronBox = chevron.getBoundingClientRect();
    // At width 0 the slot keeps its right edge where the open slot ends,
    // and the chevron is back beside it (the closed position).
    const slotCenter = {
      x: slotBox.right - originX - 12,
      y: slotBox.top - originY + slotBox.height / 2,
    };
    const chevronCenter = {
      x: chevronBox.left - originX + chevronBox.width / 2,
      y: chevronBox.top - originY + chevronBox.height / 2,
    };
    const dragCenter = {
      x: drag.offsetLeft + drag.offsetWidth / 2,
      y: drag.offsetTop + drag.offsetHeight / 2,
    };
    const cursorBox = {
      x: cursor.offsetLeft,
      y: cursor.offsetTop,
      w: cursor.offsetWidth,
      h: cursor.offsetHeight,
    };
    const glyph = Math.min(cursorBox.w / CURSOR_TIP.viewW, cursorBox.h / CURSOR_TIP.viewH);
    const tip = {
      x: cursorBox.x + (cursorBox.w - CURSOR_TIP.viewW * glyph) / 2 + CURSOR_TIP.x * glyph,
      y: cursorBox.y + (cursorBox.h - CURSOR_TIP.viewH * glyph) / 2 + CURSOR_TIP.y * glyph,
    };
    const round = (value) => Math.round(value * 100) / 100;
    const set = (name, point) => {
      stageEl.style.setProperty(`--ct-anim-${name}-x`, `${round(point.x)}px`);
      stageEl.style.setProperty(`--ct-anim-${name}-y`, `${round(point.y)}px`);
    };
    const aim = (target) => ({
      x: target.x + CURSOR_HOLD.x - tip.x,
      y: target.y + CURSOR_HOLD.y - tip.y,
    });
    set('drag-end', { x: slotCenter.x - dragCenter.x, y: slotCenter.y - dragCenter.y });
    set('cursor-chev', { x: chevronCenter.x - tip.x, y: chevronCenter.y - tip.y });
    set('cursor-pick', aim(dragCenter));
    set('cursor-drop', aim(slotCenter));
  } finally {
    for (const item of parked) {
      try {
        item.track.currentTime = item.at;
        if (item.running) item.track.play();
      } catch (error) { /* restore the best state we can */ }
    }
  }
}

/** Hold the choreography until the app icon is decoded, then let it start
    from the top so the first run never shows an empty source cell. */
function warmAnimationIcon() {
  if (!stageEl) return;
  let settled = false;
  const markReady = () => {
    if (settled) return;
    settled = true;
    measureChoreography();
    stageEl.classList.add('is-ready');
  };
  if (typeof Image === 'undefined') {
    markReady();
    return;
  }
  const probe = new Image();
  probe.onload = markReady;
  probe.onerror = markReady;
  probe.src = STAGE_ICON_SRC;
  if (typeof probe.decode === 'function') {
    probe.decode().then(markReady).catch(markReady);
  }
  setTimeout(markReady, 1500);
}

function t(key) {
  const dict = I18N[currentLang] || I18N.en;
  return dict[key] || I18N.en[key] || key;
}

function getApi() {
  return window.electronAPI && window.electronAPI.trayPinTip ? window.electronAPI.trayPinTip : null;
}

function measureAndResize() {
  const api = getApi();
  if (!api || !api.resize || !cardEl) return;
  requestAnimationFrame(() => {
    const height = Math.ceil(cardEl.getBoundingClientRect().height) + SHELL_PADDING * 2;
    if (height > 0) api.resize(height);
  });
}

function applyBrandPalette(palette) {
  if (!palette || typeof palette !== 'object') return;
  const rootStyle = document.documentElement.style;
  for (const key of ['base', 'mid', 'bright', 'tab', 'line']) {
    const value = palette[key];
    if (typeof value === 'string' && value.trim()) {
      rootStyle.setProperty(`--brand-${key}`, value);
    }
  }
}

function parseColorChannels(color) {
  const value = String(color || '').trim();
  const fullHex = value.match(/^#([0-9a-f]{6})$/i);
  if (fullHex) {
    return [0, 2, 4].map((index) => parseInt(fullHex[1].slice(index, index + 2), 16));
  }
  const shortHex = value.match(/^#([0-9a-f]{3})$/i);
  if (shortHex) {
    return [0, 1, 2].map((index) => parseInt(shortHex[1][index] + shortHex[1][index], 16));
  }
  const rgbMatch = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return rgbMatch.slice(1, 4).map((channel) => Math.max(0, Math.min(255, Number(channel))));
  }
  return null;
}

/** Keep the accent hue, darkening only as far as white foreground labels require. */
function withReadableWhiteText(color) {
  const channels = parseColorChannels(color);
  if (!channels) return null;
  for (let step = 100; step >= 0; step--) {
    const rgb = channels.map((channel) => Math.round((channel * step) / 100));
    const linear = rgb.map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    if (1.05 / (luminance + 0.05) >= 4.5) {
      return '#' + rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('');
    }
  }
  return null;
}

function applyState(state = {}) {
  currentLang = I18N[state.lang] ? state.lang : 'en';
  isAutomatic = state.automatic !== false;
  const accentThemes = ['cyan', 'blue', 'violet', 'pink', 'rose', 'red', 'coral', 'amber', 'green', 'silver'];
  document.documentElement.dataset.theme = accentThemes.includes(state.theme) ? state.theme : 'cyan';
  document.documentElement.dataset.surface = ['default', 'gray', 'light'].includes(state.surfaceTheme) ? state.surfaceTheme : 'default';
  document.documentElement.lang = currentLang;
  applyBrandPalette(state.brandPalette);
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--ct-accent').trim();
  const accentSolid = withReadableWhiteText(accent);
  if (accentSolid) {
    document.documentElement.style.setProperty('--ct-accent-solid', accentSolid);
  } else {
    document.documentElement.style.removeProperty('--ct-accent-solid');
  }

  titleEl.textContent = t('title');
  bodyPrefixEl.textContent = t('bodyPrefix');
  bodySuffixEl.textContent = t('bodySuffix');
  dontShowTextEl.textContent = t('dontShow');
  gotItLabel.textContent = t('gotIt');
  openSettingsLabel.textContent = t('openSettings');
  closeBtn.setAttribute('aria-label', t('close'));

  if (dontShowRowEl) {
    dontShowRowEl.hidden = !isAutomatic;
  }
  if (dontShowInputEl) {
    dontShowInputEl.checked = isAutomatic;
  }

  measureAndResize();
}

function readDontShow() {
  return Boolean(isAutomatic && dontShowInputEl && dontShowInputEl.checked);
}

function handleDismiss() {
  const api = getApi();
  if (api && api.dismiss) void api.dismiss(readDontShow());
}

function handleOpenSettings() {
  const api = getApi();
  if (api && api.openSettings) void api.openSettings(readDontShow());
}

gotItBtn.addEventListener('click', handleDismiss);
closeBtn.addEventListener('click', handleDismiss);
openSettingsBtn.addEventListener('click', handleOpenSettings);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    handleDismiss();
  }
});

const api = getApi();
if (api && api.onState) {
  api.onState((state) => applyState(state));
}

warmAnimationIcon();
applyState({ lang: currentLang, automatic: true });

if (stageEl && typeof ResizeObserver === 'function') {
  new ResizeObserver(() => measureChoreography()).observe(stageEl);
}
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => measureChoreography()).catch(() => {});
}
