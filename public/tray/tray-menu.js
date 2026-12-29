'use strict';

const ICONS = {
  star: '<svg viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/></svg>',
  window: '<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><line x1="10" y1="4" x2="10" y2="8"/><line x1="2" y1="8" x2="22" y2="8"/><line x1="6" y1="4" x2="6" y2="8"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  recent: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>',
  help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  keyboard: '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M9 13h6"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  quit: '<svg viewBox="0 0 24 24"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg>',
  faq: '<svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  tag: '<svg viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>',
  bug: '<svg viewBox="0 0 24 24"><path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5"/><path d="M6 13H2"/><path d="M3 21c0-2.1 1.7-3.9 3.8-4"/><path d="M20.97 5c0 2.1-1.6 3.8-3.5 4"/><path d="M22 13h-4"/><path d="M17.2 17c2.1.1 3.8 1.9 3.8 4"/></svg>',
  clipboard: '<svg viewBox="0 0 24 24"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 13h6"/><path d="M9 17h6"/></svg>',
  diamond: '<svg viewBox="0 0 24 24"><path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20"/><path d="M9 3l3 6 3-6"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
  about: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  update: '<svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>',
  chevron: '<svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>',
  chevronLeft: '<svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>',
  arrowRight: '<svg viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>',
  appDefault: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
};

function getApi() {
  return window.trayMenu || (window.electronAPI && window.electronAPI.trayMenu) || null;
}

const stageEl = document.getElementById('stage');
const cardEl = document.getElementById('card');
const headEl = document.getElementById('head');
const headDividerEl = document.getElementById('headDivider');
const groupEl = document.getElementById('group');
const exitDividerEl = document.getElementById('exitDivider');
const exitGroupEl = document.getElementById('exitGroup');
const flyoutRecentsEl = document.getElementById('flyoutRecents');
const flyoutHelpEl = document.getElementById('flyoutHelp');
const flyoutSuiteEl = document.getElementById('flyoutSuite');

let currentState = {
  version: '1.12.0',
  lang: 'en',
  isVisible: false,
  shortcut: 'Alt+Shift+T',
  recents: [],
  suiteApps: [],
  showSuiteRecommendations: true,
  flyoutSide: 'left',
  verticalAlign: 'bottom',
};
let activeFlyout = null;
let flyoutOpenTimer = null;
let flyoutCloseTimer = null;

function cancelFlyoutTimers() {
  if (flyoutOpenTimer) {
    clearTimeout(flyoutOpenTimer);
    flyoutOpenTimer = null;
  }
  if (flyoutCloseTimer) {
    clearTimeout(flyoutCloseTimer);
    flyoutCloseTimer = null;
  }
}

function getFlyoutElement(target) {
  if (target === 'recents') return flyoutRecentsEl;
  if (target === 'help') return flyoutHelpEl;
  if (target === 'suite') return flyoutSuiteEl;
  return null;
}

// Aligns the flyout with the row that opened it, clamped inside its slot so
// a long flyout on a low row never spills past the stage's bottom edge.
function positionFlyoutAtTrigger(el, trigger) {
  if (!el || !trigger || !el.parentElement) return;
  const triggerRect = trigger.getBoundingClientRect();
  const slotRect = el.parentElement.getBoundingClientRect();
  const maxTop = Math.max(0, slotRect.height - el.offsetHeight);
  const top = Math.min(Math.max(triggerRect.top - slotRect.top, 0), maxTop);
  el.style.top = `${top}px`;
  el.style.bottom = 'auto';
}

function setActiveFlyout(target) {
  activeFlyout = target;
  const flyouts = [
    ['recents', flyoutRecentsEl],
    ['help', flyoutHelpEl],
    ['suite', flyoutSuiteEl],
  ];
  const triggers = cardEl ? cardEl.querySelectorAll('[data-flyout-trigger]') : [];
  for (const [id, el] of flyouts) {
    if (!el) continue;
    const isOpen = id === activeFlyout;
    if (isOpen) {
      const trigger = [...triggers].find((btn) => btn.dataset.flyoutTrigger === id);
      positionFlyoutAtTrigger(el, trigger);
    }
    el.classList.toggle('is-open', isOpen);
    el.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
  }
  for (const btn of triggers) {
    const isOpen = btn.dataset.flyoutTrigger === activeFlyout;
    btn.classList.toggle('is-flyout-open', isOpen);
    btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  }
}

function scheduleFlyoutOpen(target) {
  cancelFlyoutTimers();
  if (activeFlyout === target) return;
  const delay = activeFlyout !== null ? 60 : 120;
  flyoutOpenTimer = setTimeout(() => {
    flyoutOpenTimer = null;
    setActiveFlyout(target);
  }, delay);
}

function scheduleFlyoutClose() {
  cancelFlyoutTimers();
  if (activeFlyout === null) return;
  flyoutCloseTimer = setTimeout(() => {
    flyoutCloseTimer = null;
    setActiveFlyout(null);
  }, 220);
}

function openFlyoutAndFocusFirst(target) {
  cancelFlyoutTimers();
  setActiveFlyout(target);
  requestAnimationFrame(() => {
    const el = getFlyoutElement(target);
    if (!el) return;
    const firstBtn = el.querySelector('button.item:not(.item-empty)');
    if (firstBtn) firstBtn.focus();
  });
}

function closeFlyoutAndReturnFocus() {
  const prev = activeFlyout;
  cancelFlyoutTimers();
  setActiveFlyout(null);
  if (prev && cardEl) {
    const trigger = cardEl.querySelector(`[data-flyout-trigger="${prev}"]`);
    if (trigger) trigger.focus();
  }
}

const I18N = {
  de: {
    back: 'Zurück',
    show: 'CyberTray anzeigen',
    hide: 'CyberTray ausblenden',
    newApp: 'Neue Verknüpfung...',
    settings: 'Einstellungen...',
    statusVisible: 'Regal sichtbar',
    statusHidden: 'Regal ausgeblendet',
    recentsTitle: 'Zuletzt verwendete Verknüpfungen',
    viewAllRecents: 'Alle zuletzt verwendeten anzeigen ({count})',
    noRecents: 'Keine zuletzt verwendeten Verknüpfungen',
    help: 'Hilfe',
    keyboardShortcuts: 'Tastaturkürzel',
    pinTray: 'Im Infobereich sichtbar halten...',
    star: 'Auf GitHub mit Stern markieren',
    quit: 'Beenden',
    docs: 'Online-Dokumentation',
    faq: 'FAQ',
    changelog: 'Änderungsprotokoll',
    reportIssue: 'Ein Problem melden',
    copyDiagnostics: 'Diagnoseinformationen kopieren',
    website: 'Offizielle Website',
    donate: 'Spenden',
    about: 'Über CyberTray...',
    updates: 'Nach Updates suchen...',
    suite: 'Mehr von CyberGems',
    viewAllSuite: 'Mehr Details online...',
  },
  fr: {
    back: 'Retour',
    show: 'Afficher CyberTray',
    hide: 'Masquer CyberTray',
    newApp: 'Nouveau raccourci...',
    settings: 'Paramètres...',
    statusVisible: 'Étagère visible',
    statusHidden: 'Étagère masquée',
    recentsTitle: 'Raccourcis récents',
    viewAllRecents: 'Voir tous les récents ({count})',
    noRecents: 'Aucun raccourci récent',
    help: 'Aide',
    keyboardShortcuts: 'Raccourcis clavier',
    pinTray: 'Garder visible dans la zone de notification...',
    star: 'Ajouter une étoile sur GitHub',
    quit: 'Quitter',
    docs: 'Documentation en ligne',
    faq: 'FAQ',
    changelog: 'Journal des modifications',
    reportIssue: 'Signaler un problème',
    copyDiagnostics: 'Copier les informations de diagnostic',
    website: 'Site officiel',
    donate: 'Faire un don',
    about: 'À propos de CyberTray...',
    updates: 'Rechercher des mises à jour...',
    suite: 'Plus de CyberGems',
    viewAllSuite: 'Plus de détails en ligne...',
  },
  it: {
    back: 'Indietro',
    show: 'Mostra CyberTray',
    hide: 'Nascondi CyberTray',
    newApp: 'Nuova scorciatoia...',
    settings: 'Impostazioni...',
    statusVisible: 'Scaffale visibile',
    statusHidden: 'Scaffale nascosto',
    recentsTitle: 'Scorciatoie recenti',
    viewAllRecents: 'Vedi tutte le recenti ({count})',
    noRecents: 'Nessuna scorciatoia recente',
    help: 'Aiuto',
    keyboardShortcuts: 'Scorciatoie da tastiera',
    pinTray: "Mantieni visibile nell'area di notifica...",
    star: 'Aggiungi una stella su GitHub',
    quit: 'Esci',
    docs: 'Documentazione online',
    faq: 'FAQ',
    changelog: 'Registro modifiche',
    reportIssue: 'Segnala un problema',
    copyDiagnostics: 'Copia informazioni diagnostiche',
    website: 'Sito ufficiale',
    donate: 'Dona',
    about: 'Informazioni su CyberTray...',
    updates: 'Controlla aggiornamenti...',
    suite: 'Altro da CyberGems',
    viewAllSuite: 'Altri dettagli online...',
  },
  pt: {
    back: 'Voltar',
    show: 'Mostrar CyberTray',
    hide: 'Ocultar CyberTray',
    newApp: 'Novo atalho...',
    settings: 'Configurações...',
    statusVisible: 'Prateleira visível',
    statusHidden: 'Prateleira oculta',
    recentsTitle: 'Atalhos recentes',
    viewAllRecents: 'Ver todos os recentes ({count})',
    noRecents: 'Nenhum atalho recente',
    help: 'Ajuda',
    keyboardShortcuts: 'Atalhos de teclado',
    pinTray: 'Manter visível na bandeja do sistema...',
    star: 'Dar uma estrela no GitHub',
    quit: 'Sair',
    docs: 'Documentação online',
    faq: 'Perguntas frequentes',
    changelog: 'Registro de alterações',
    reportIssue: 'Relatar um problema',
    copyDiagnostics: 'Copiar informações de diagnóstico',
    website: 'Site oficial',
    donate: 'Doar',
    about: 'Sobre o CyberTray...',
    updates: 'Verificar atualizações...',
    suite: 'Mais da CyberGems',
    viewAllSuite: 'Mais detalhes online...',
  },
  es: {
    back: 'Volver',
    show: 'Mostrar CyberTray',
    hide: 'Ocultar CyberTray',
    newApp: 'Nuevo acceso...',
    settings: 'Ajustes...',
    statusVisible: 'Panel visible',
    statusHidden: 'Panel oculto',
    recentsTitle: 'Accesos recientes',
    viewAllRecents: 'Ver todos los recientes ({count})',
    noRecents: 'Ningún acceso reciente',
    help: 'Ayuda',
    keyboardShortcuts: 'Atajos de teclado',
    pinTray: 'Mantener visible en la bandeja...',
    star: 'Dar una estrella en GitHub',
    quit: 'Salir',
    docs: 'Documentación online',
    faq: 'Preguntas frecuentes',
    changelog: 'Registro de cambios',
    reportIssue: 'Reportar un problema',
    copyDiagnostics: 'Copiar info de diagnóstico',
    website: 'Sitio web oficial',
    donate: 'Donar',
    about: 'Acerca de CyberTray...',
    updates: 'Buscar actualizaciones...',
    suite: 'Más de CyberGems',
    viewAllSuite: 'Más detalles online...',
  },
  en: {
    back: 'Back',
    show: 'Show CyberTray',
    hide: 'Hide CyberTray',
    newApp: 'New shortcut...',
    settings: 'Settings...',
    statusVisible: 'Shelf visible',
    statusHidden: 'Shelf hidden',
    recentsTitle: 'Recent Shortcuts',
    viewAllRecents: 'View all recent ({count})',
    noRecents: 'No recent shortcuts',
    help: 'Help',
    keyboardShortcuts: 'Keyboard shortcuts',
    pinTray: 'Keep visible in tray...',
    star: 'Star on GitHub',
    quit: 'Exit',
    docs: 'Online documentation',
    faq: 'FAQ',
    changelog: 'Changelog',
    reportIssue: 'Report an issue',
    copyDiagnostics: 'Copy diagnostic info',
    website: 'Official website',
    donate: 'Donate',
    about: 'About CyberTray...',
    updates: 'Check for updates...',
    suite: 'More from CyberGems',
    viewAllSuite: 'More details online...',
  },
};

function t(key, vars = {}) {
  const lang = (currentState && I18N[currentState.lang]) ? currentState.lang : 'en';
  let text = (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
  for (const [k, v] of Object.entries(vars)) {
    text = text.replace(`{${k}}`, String(v));
  }
  return text;
}

function makeSeparator() {
  const sep = document.createElement('div');
  sep.className = 'submenu-divider';
  sep.setAttribute('role', 'separator');
  return sep;
}

function makeSuiteBrandHead(brandNode) {
  const head = document.createElement('div');
  head.className = 'flyout-head';
  head.appendChild(brandNode);
  return head;
}

function makeFlyoutDivider() {
  const div = document.createElement('div');
  div.className = 'divider';
  return div;
}

function makeItem(def) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('role', 'menuitem');
  btn.className = 'item' + (def.danger ? ' item-danger' : '') + (def.donate ? ' item-donate' : '') + (def.stacked ? ' item-stacked' : '');
  // App-style bubble via [data-tooltip]; a native title would use the OS style.
  if (def.title) btn.dataset.tooltip = def.title;
  if (def.action) btn.dataset.action = def.action;

  if (def.img) {
    const img = document.createElement('img');
    img.className = def.stacked ? 'item-suite-img' : 'item-img';
    img.src = def.img;
    img.alt = '';
    img.draggable = false;
    img.addEventListener('error', () => {
      img.style.display = 'none';
      const fallbackIco = document.createElement('span');
      fallbackIco.className = 'item-ico';
      fallbackIco.innerHTML = def.stacked ? ICONS.diamond : ICONS.clock;
      btn.prepend(fallbackIco);
    }, { once: true });
    btn.appendChild(img);
  } else if (def.icon) {
    const ico = document.createElement('span');
    ico.className = 'item-ico';
    ico.innerHTML = ICONS[def.icon] || ICONS.appDefault;
    btn.appendChild(ico);
  }

  if (def.stacked) {
    const copy = document.createElement('div');
    copy.className = 'item-copy';
    const name = document.createElement('div');
    name.className = 'item-name';
    name.textContent = def.label;
    copy.appendChild(name);
    if (def.desc) {
      const desc = document.createElement('div');
      desc.className = 'item-desc';
      desc.textContent = def.desc;
      copy.appendChild(desc);
    }
    btn.appendChild(copy);
  } else {
    const lbl = document.createElement('span');
    lbl.className = 'item-label';
    lbl.textContent = def.label;
    btn.appendChild(lbl);
  }

  if (def.shortcut) {
    const sc = document.createElement('span');
    sc.className = 'item-shortcut';
    sc.textContent = def.shortcut;
    btn.appendChild(sc);
  }

  if (def.trailingIcon) {
    const ch = document.createElement('span');
    ch.className = 'item-chevron';
    ch.innerHTML = ICONS[def.trailingIcon] || ICONS.chevron;
    btn.appendChild(ch);
  }

  if (def.localAction) {
    btn.dataset.flyoutTrigger = def.localAction;
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', activeFlyout === def.localAction ? 'true' : 'false');
    if (activeFlyout === def.localAction) {
      btn.classList.add('is-flyout-open');
    }
    btn.addEventListener('mouseenter', () => {
      scheduleFlyoutOpen(def.localAction);
    });
  } else if (def.inMainCard) {
    btn.addEventListener('mouseenter', () => {
      scheduleFlyoutClose();
    });
  }

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (def.localAction) {
      cancelFlyoutTimers();
      setActiveFlyout(activeFlyout === def.localAction ? null : def.localAction);
    } else if (def.action) {
      cancelFlyoutTimers();
      setActiveFlyout(null);
      const api = getApi();
      if (api && api.action) {
        api.action(def.action, def.payload);
      }
    }
  });

  return btn;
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

function createBrandLogoSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const make = (tag, attrs) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
    return el;
  };
  const svg = make('svg', {
    viewBox: '0 0 1903 1903',
    'fill-rule': 'evenodd',
    'clip-rule': 'evenodd',
    class: 'head-logo',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.appendChild(make('path', {
    fill: 'var(--brand-base)',
    d: 'M419 41l1065 0c208,0 378,170 378,378l0 1065c0,208 -170,378 -378,378l-1065 0c-208,0 -378,-170 -378,-378l0 -1065c0,-208 170,-378 378,-378z',
  }));
  svg.appendChild(make('path', {
    fill: 'var(--brand-tab)',
    'fill-rule': 'nonzero',
    d: 'M1484 82l-1065 0 0 -82 1065 0 0 0 0 82zm419 337l-82 0 0 0 -1 -18 -1 -17 -2 -16 -3 -17 -4 -16 -4 -16 -6 -16 -6 -15 -7 -15 -7 -15 -8 -14 -9 -13 -9 -14 -10 -12 -11 -13 -11 -11 -12 -11 -12 -11 -13 -10 -13 -10 -14 -8 -14 -8 -15 -8 -14 -7 -16 -6 -15 -5 -16 -5 -16 -3 -17 -3 -17 -2 -17 -2 -17 0 0 -82 21 1 22 1 21 3 20 4 20 4 20 6 20 7 19 7 18 9 18 9 18 10 17 11 16 12 16 12 15 13 15 14 14 15 13 15 12 16 12 16 11 17 10 17 9 19 9 18 7 19 7 19 6 20 4 21 4 20 3 21 1 21 1 22 0 0zm-82 1065l0 -1065 82 0 0 1065 0 0 -82 0zm-337 419l0 -82 0 0 17 -1 17 -1 17 -2 17 -3 16 -4 16 -4 15 -6 16 -6 14 -7 15 -7 14 -8 14 -9 13 -9 13 -10 12 -11 12 -11 11 -12 11 -12 10 -13 9 -13 9 -14 8 -14 7 -14 7 -15 6 -16 6 -15 4 -16 4 -16 3 -17 2 -17 1 -17 1 -17 82 0 -1 21 -1 21 -3 21 -4 21 -4 20 -6 20 -7 19 -7 19 -9 19 -9 18 -10 18 -11 17 -12 16 -12 16 -13 15 -14 15 -15 13 -15 14 -16 12 -16 12 -17 11 -18 10 -18 9 -18 8 -19 8 -20 7 -20 5 -20 5 -20 4 -21 2 -22 2 -21 1 0 0zm-1065 -82l1065 0 0 82 -1065 0 0 0 0 -82zm-419 -337l82 0 0 0 1 17 1 17 2 17 3 17 4 16 4 16 6 15 6 16 6 15 8 14 8 14 9 14 9 13 10 13 11 12 11 12 12 11 12 11 13 10 13 9 14 9 14 8 14 7 15 7 15 6 16 6 16 4 16 4 17 3 17 2 17 1 17 1 0 82 -22 -1 -21 -2 -21 -2 -20 -4 -21 -5 -19 -5 -20 -7 -19 -8 -19 -8 -18 -9 -17 -10 -17 -11 -16 -12 -16 -12 -16 -14 -14 -13 -14 -15 -13 -15 -13 -16 -11 -16 -11 -17 -10 -18 -10 -18 -8 -19 -7 -19 -7 -19 -6 -20 -4 -20 -4 -21 -3 -21 -1 -21 -1 -21 0 0zm82 -1065l0 1065 -82 0 0 -1065 0 0 82 0zm337 -419l0 82 0 0 -17 0 -17 2 -17 2 -17 3 -16 3 -16 5 -16 5 -15 6 -15 7 -14 8 -14 8 -14 8 -13 10 -13 10 -12 11 -12 11 -11 11 -11 13 -10 12 -9 14 -9 13 -8 14 -8 15 -6 15 -6 15 -6 16 -4 16 -4 16 -3 17 -2 16 -1 17 -1 18 -82 0 1 -22 1 -21 3 -21 4 -20 4 -21 6 -20 7 -19 7 -19 8 -18 10 -19 10 -17 11 -17 11 -16 13 -16 13 -15 14 -15 14 -14 16 -13 16 -12 16 -12 17 -11 17 -10 18 -9 19 -9 19 -7 20 -7 19 -6 21 -4 20 -4 21 -3 21 -1 22 -1 0 0z',
  }));
  svg.appendChild(make('path', {
    fill: 'var(--brand-bright)',
    'fill-rule': 'nonzero',
    d: 'M1395 1394l154 0c13,0 19,-7 19,-19l0 -102c0,-12 -6,-18 -19,-18l-154 0 0 -155c0,-12 -7,-19 -20,-19l-101 0c-12,0 -19,7 -19,19l0 155 -158 0c-12,0 -19,6 -19,18l0 102c0,12 7,19 19,19l158 0 0 157c0,12 7,19 19,19l101 0c13,0 20,-7 20,-19l0 -157z',
  }));
  for (const [x, y] of [['1074', '335'], ['334', '335'], ['334', '1082']]) {
    svg.appendChild(make('rect', {
      fill: 'var(--brand-mid)',
      x,
      y,
      width: '491',
      height: '491',
      rx: '119',
      ry: '119',
    }));
  }
  return svg;
}

function renderHead() {
  headEl.replaceChildren();
  headDividerEl.style.display = 'block';
  const version = (currentState && currentState.version) || '1.12.0';
  headEl.className = 'head';
  headEl.setAttribute('role', 'button');
  headEl.setAttribute('tabindex', '0');

  const logo = createBrandLogoSvg();

  const titleWrap = document.createElement('span');
  titleWrap.className = 'head-title';

  const wordmark = document.createElement('span');
  wordmark.className = 'brand-wordmark';
  const prefix = document.createElement('span');
  prefix.className = 'brand-wordmark__prefix';
  prefix.textContent = 'Cyber';
  const suffix = document.createElement('span');
  suffix.className = 'brand-wordmark__suffix';
  suffix.textContent = 'Tray';
  wordmark.appendChild(prefix);
  wordmark.appendChild(suffix);

  const ver = document.createElement('span');
  ver.className = 'head-ver';
  ver.textContent = `v${version}`;

  titleWrap.appendChild(wordmark);
  titleWrap.appendChild(ver);
  if (currentState && currentState.dev) {
    const devChip = document.createElement('span');
    devChip.className = 'head-dev';
    devChip.textContent = 'Dev';
    titleWrap.appendChild(devChip);
  }

  headEl.appendChild(logo);
  headEl.appendChild(titleWrap);
  headEl.dataset.tooltip = t('about');
  headEl.onmouseenter = () => {
    scheduleFlyoutClose();
  };
  headEl.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const api = getApi();
    if (api && api.action) api.action('about');
  };
  headEl.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      const api = getApi();
      if (api && api.action) api.action('about');
    }
  };
}

function recentItem(r, label, shortcut, inMainCard = false) {
  return makeItem({
    action: 'recent',
    payload: r.index,
    img: r.icon || undefined,
    icon: r.icon ? undefined : 'clock',
    label,
    shortcut: shortcut || undefined,
    title: r.title || r.path || undefined,
    inMainCard,
  });
}

function renderMainView() {
  const isVis = Boolean(currentState && currentState.isVisible);
  const shortcut = currentState && typeof currentState.shortcut === 'string'
    ? currentState.shortcut
    : 'Alt+Shift+T';
  const recents = (currentState && Array.isArray(currentState.recents)) ? currentState.recents : [];

  const items = [];

  const statusRow = document.createElement('div');
  statusRow.className = 'status-row';
  statusRow.innerHTML = `
    <span class="status-dot ${isVis ? 'active' : 'idle'}" aria-hidden="true"></span>
    <span class="status-text">${isVis ? t('statusVisible') : t('statusHidden')}</span>
  `;
  statusRow.addEventListener('mouseenter', () => scheduleFlyoutClose());
  items.push(statusRow);

  items.push(
    makeItem({
      action: 'toggle',
      icon: 'window',
      label: isVis ? t('hide') : t('show'),
      shortcut: shortcut || undefined,
      inMainCard: true,
    })
  );

  items.push(
    makeItem({
      action: 'new-shortcut',
      icon: 'plus',
      label: t('newApp'),
      inMainCard: true,
    })
  );

  items.push(
    makeItem({
      action: 'settings',
      icon: 'settings',
      label: t('settings'),
      inMainCard: true,
    })
  );

  items.push(makeSeparator());

  const labelRow = document.createElement('div');
  labelRow.className = 'section-label';
  labelRow.textContent = t('recentsTitle');
  items.push(labelRow);

  if (recents.length > 0) {
    for (const r of recents.slice(0, 4)) {
      items.push(recentItem(r, r.name, undefined, true));
    }
    if (recents.length > 4) {
      items.push(
        makeItem({
          localAction: 'recents',
          icon: 'recent',
          label: t('viewAllRecents', { count: Math.min(recents.length, 10) }),
          trailingIcon: 'chevron',
        })
      );
    }
  } else {
    const emptyRow = document.createElement('div');
    emptyRow.className = 'item item-empty';
    emptyRow.innerHTML = `<span class="item-ico">${ICONS.clock}</span><span class="item-label item-empty-label">${t('noRecents')}</span>`;
    items.push(emptyRow);
  }

  items.push(makeSeparator());
  items.push(
    makeItem({
      localAction: 'help',
      icon: 'help',
      label: t('help'),
      trailingIcon: 'chevron',
    })
  );

  if (currentState ? currentState.showSuiteRecommendations !== false : true) {
    items.push(
      makeItem({
        localAction: 'suite',
        icon: 'diamond',
        label: t('suite'),
        trailingIcon: 'chevron',
      })
    );
  }

  groupEl.replaceChildren(...items);

  exitDividerEl.style.display = 'block';
  exitGroupEl.style.display = 'flex';
  exitGroupEl.replaceChildren(
    makeItem({
      action: 'quit',
      icon: 'quit',
      label: t('quit'),
      danger: true,
      inMainCard: true,
    })
  );
}

function renderHelpFlyout() {
  if (!flyoutHelpEl) return;
  const group = document.createElement('div');
  group.className = 'group group-bottom';
  group.replaceChildren(
    makeItem({ action: 'help-keyboard-shortcuts', icon: 'keyboard', label: t('keyboardShortcuts') }),
    makeItem({ action: 'help-docs', icon: 'book', label: t('docs') }),
    makeItem({ action: 'help-faq', icon: 'faq', label: t('faq') }),
    makeItem({ action: 'help-changelog', icon: 'tag', label: t('changelog') }),
    makeItem({ action: 'help-issues', icon: 'bug', label: t('reportIssue') }),
    makeItem({ action: 'copy-diagnostics', icon: 'clipboard', label: t('copyDiagnostics') }),
    makeSeparator(),
    makeItem({ action: 'help-star', icon: 'star', label: t('star') }),
    makeItem({ action: 'help-website', icon: 'diamond', label: t('website') }),
    makeItem({ action: 'help-donate', icon: 'heart', label: t('donate'), donate: true }),
    makeSeparator(),
    makeItem({ action: 'show-tray-pin-tip', icon: 'pin', label: t('pinTray') }),
    makeSeparator(),
    makeItem({ action: 'check-updates', icon: 'update', label: t('updates') }),
    makeItem({ action: 'about', icon: 'about', label: t('about') })
  );
  flyoutHelpEl.replaceChildren(group);
}

function renderSuiteFlyout() {
  if (!flyoutSuiteEl) return;
  const apps = (currentState && Array.isArray(currentState.suiteApps)) ? currentState.suiteApps : [];
  const sisterApps = apps.filter((a) => a && a.slug !== 'cybertray');

  const brandBtn = document.createElement('button');
  brandBtn.type = 'button';
  brandBtn.className = 'suite-brand-mark';
  brandBtn.innerHTML = `<img class="suite-brand-logo" src="../cybergems-logo.svg" alt="" onerror="this.onerror=null;this.src='../cybergems-logo.png'"><span class="suite-brand-name">CyberGems</span>`;
  brandBtn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const api = getApi();
    if (api && api.action) api.action('suite-home');
  };

  const items = sisterApps.map((app) => makeItem({
    action: 'suite-app',
    payload: { site: app.site, slug: app.slug },
    img: `../suite/${app.slug}.png`,
    icon: 'diamond',
    label: app.name,
    desc: app.desc,
    stacked: true,
  }));

  items.push(makeSeparator());
  items.push(
    makeItem({
      action: 'suite-view-all',
      icon: 'arrowRight',
      label: t('viewAllSuite'),
    })
  );

  const group = document.createElement('div');
  group.className = 'group group-bottom';
  group.replaceChildren(...items);

  flyoutSuiteEl.replaceChildren(
    makeSuiteBrandHead(brandBtn),
    makeFlyoutDivider(),
    group
  );
}

function renderRecentsFlyout() {
  if (!flyoutRecentsEl) return;
  const recents = ((currentState && Array.isArray(currentState.recents)) ? currentState.recents : []).slice(0, 10);
  const group = document.createElement('div');
  group.className = 'group group-bottom';

  if (recents.length === 0) {
    const emptyRow = document.createElement('div');
    emptyRow.className = 'item item-empty';
    emptyRow.innerHTML = `<span class="item-ico">${ICONS.clock}</span><span class="item-label item-empty-label">${t('noRecents')}</span>`;
    group.replaceChildren(emptyRow);
  } else {
    const items = recents.map((r, i) => {
      const num = i + 1;
      const shortcutKey = num === 10 ? '0' : String(num);
      return recentItem(r, `${num}. ${r.name}`, shortcutKey);
    });
    group.replaceChildren(...items);
  }

  flyoutRecentsEl.replaceChildren(group);
}

function renderView(prepared = false) {
  if (stageEl) {
    stageEl.dataset.flyoutSide = currentState?.flyoutSide === 'right' ? 'right' : 'left';
    stageEl.dataset.verticalAlign = currentState?.verticalAlign === 'top' ? 'top' : 'bottom';
  }

  renderHead();
  groupEl.className = 'group';
  renderMainView();
  renderRecentsFlyout();
  renderHelpFlyout();
  renderSuiteFlyout();

  const recents = (currentState && Array.isArray(currentState.recents)) ? currentState.recents : [];
  if (activeFlyout === 'recents' && recents.length <= 4) {
    activeFlyout = null;
  }
  if (activeFlyout === 'suite' && !(currentState ? currentState.showSuiteRecommendations !== false : true)) {
    activeFlyout = null;
  }
  setActiveFlyout(activeFlyout);

  reportSize(prepared);
}

function measureCardHeight(el) {
  if (!el) return 0;
  return Math.max(el.scrollHeight, Math.ceil(el.getBoundingClientRect().height));
}

let revealRaf = null;

function cancelPendingReveal() {
  if (revealRaf !== null) { cancelAnimationFrame(revealRaf); revealRaf = null; }
}

function sendMeasuredSize(prepared) {
  if (!cardEl) return;
  if (stageEl) void stageEl.offsetWidth;
  const pad = 24;
  const recents = (currentState && Array.isArray(currentState.recents)) ? currentState.recents : [];
  const showSuite = currentState ? currentState.showSuiteRecommendations !== false : true;
  const cardH = Math.max(
    measureCardHeight(cardEl),
    measureCardHeight(flyoutHelpEl),
    recents.length > 4 ? measureCardHeight(flyoutRecentsEl) : 0,
    showSuite ? measureCardHeight(flyoutSuiteEl) : 0
  );
  const h = Math.ceil(cardH + 2 * pad);
  const w = Math.ceil(cardEl.offsetWidth + 2 * pad);
  const api = getApi();
  if (api && api.ready && w > 0 && h > 0) {
    api.ready({ width: w, height: h, view: 'main', prepared: Boolean(prepared) });
  }
}

function reportSize(prepared) {
  sendMeasuredSize(prepared);
}

function applyState(state) {
  currentState = state || currentState;
  // Declare the active language so assistive tech and font selection follow it.
  const active = currentState && I18N[currentState.lang] ? currentState.lang : 'en';
  document.documentElement.lang = (currentState && currentState.htmlLang) || active;
  const surfaces = ['default', 'gray', 'light'];
  document.documentElement.dataset.surface = currentState && surfaces.includes(currentState.surfaceTheme) ? currentState.surfaceTheme : 'default';
  const accentThemes = ['cyan', 'blue', 'violet', 'pink', 'rose', 'red', 'coral', 'amber', 'green', 'silver'];
  document.documentElement.dataset.theme = currentState && accentThemes.includes(currentState.theme) ? currentState.theme : 'cyan';
  applyBrandPalette(currentState && currentState.brandPalette);
  if (state && state.resetView) {
    cancelFlyoutTimers();
    activeFlyout = null;
  }
  renderView(Boolean(state && state.prepareReveal));
}

if (cardEl) {
  cardEl.addEventListener('mouseleave', () => {
    scheduleFlyoutClose();
  });
}

for (const flyoutEl of [flyoutRecentsEl, flyoutHelpEl, flyoutSuiteEl]) {
  if (!flyoutEl) continue;
  flyoutEl.addEventListener('mouseenter', () => {
    cancelFlyoutTimers();
  });
  flyoutEl.addEventListener('mouseleave', () => {
    scheduleFlyoutClose();
  });
}

document.addEventListener('mousedown', (e) => {
  const target = e.target;
  if (!(target instanceof Node)) return;
  if (cardEl && cardEl.contains(target)) return;
  const openFlyout = getFlyoutElement(activeFlyout);
  if (openFlyout && openFlyout.contains(target)) return;
  cancelFlyoutTimers();
  setActiveFlyout(null);
  const api = getApi();
  if (api && api.hide) api.hide();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    if (activeFlyout !== null) {
      closeFlyoutAndReturnFocus();
    } else {
      const api = getApi();
      if (api && api.hide) api.hide();
    }
    return;
  }

  const flyoutSide = currentState?.flyoutSide === 'right' ? 'right' : 'left';
  const openKey = flyoutSide === 'left' ? 'ArrowLeft' : 'ArrowRight';
  const closeKey = flyoutSide === 'left' ? 'ArrowRight' : 'ArrowLeft';
  const openFlyoutEl = getFlyoutElement(activeFlyout);
  const activeEl = document.activeElement;
  const inFlyout = Boolean(openFlyoutEl && activeEl && openFlyoutEl.contains(activeEl));

  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const scope = (inFlyout && openFlyoutEl) ? openFlyoutEl : cardEl;
    if (!scope) return;
    const buttons = Array.from(scope.querySelectorAll('button.item:not(.item-empty)'));
    if (buttons.length === 0) return;
    e.preventDefault();
    const idx = buttons.indexOf(activeEl);
    const delta = e.key === 'ArrowDown' ? 1 : -1;
    const nextIdx = idx === -1
      ? (delta > 0 ? 0 : buttons.length - 1)
      : (idx + delta + buttons.length) % buttons.length;
    buttons[nextIdx]?.focus();
    return;
  }

  if (e.key === openKey || (!inFlyout && e.key === closeKey)) {
    const triggerTarget = activeEl && activeEl.dataset ? activeEl.dataset.flyoutTrigger : null;
    if (!inFlyout && triggerTarget) {
      e.preventDefault();
      openFlyoutAndFocusFirst(triggerTarget);
      return;
    }
  }

  if (e.key === closeKey && activeFlyout !== null) {
    e.preventDefault();
    closeFlyoutAndReturnFocus();
    return;
  }

  if (activeFlyout === 'recents') {
    const recents = ((currentState && Array.isArray(currentState.recents)) ? currentState.recents : []).slice(0, 10);
    let idx = -1;
    if (e.key >= '1' && e.key <= '9') idx = parseInt(e.key, 10) - 1;
    else if (e.key === '0') idx = 9;
    if (idx >= 0 && idx < recents.length) {
      e.preventDefault();
      const api = getApi();
      if (api && api.action) api.action('recent', recents[idx].index);
    }
  }
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

const api = getApi();
if (api) {
  if (api.onState) api.onState(applyState);
  if (api.onShow) {
    api.onShow(() => {
      cancelPendingReveal();
      revealRaf = requestAnimationFrame(() => {
        revealRaf = null;
        if (stageEl) stageEl.classList.remove('is-offscreen');
      });
    });
  }

}
