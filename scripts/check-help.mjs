/**
 * Static guard for the suite tray Help standard in CyberTray.
 *
 * Checks the fixed order, labels, icons and destinations in the tray menu and
 * in the More Help side flyout, the shared links and diagnostics helpers, the
 * About label, the unclipped 360px flyout slot and all six localized catalogs.
 *
 * Usage: node scripts/check-help.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const problems = [];
const check = (condition, message) => {
  if (!condition) problems.push(message);
};

const LANGS = ['en', 'es', 'de', 'fr', 'it', 'pt'];

const EXPECTED_LABELS = {
  en: {
    shortcuts: 'Keyboard shortcuts',
    docs: 'Online documentation',
    faq: 'FAQ',
    changelog: 'Changelog',
    reportIssue: 'Report an issue',
    copyDiagnostics: 'Copy diagnostic info',
    star: 'Star on GitHub',
    website: 'Official website',
    donate: 'Donate',
    pinTray: 'Keep visible in tray...',
    checkUpdates: 'Check for updates...',
    about: 'About CyberTray...',
  },
  es: {
    shortcuts: 'Atajos de teclado',
    docs: 'Documentación online',
    faq: 'Preguntas frecuentes',
    changelog: 'Registro de cambios',
    reportIssue: 'Reportar un problema',
    copyDiagnostics: 'Copiar info de diagnóstico',
    star: 'Dar una estrella en GitHub',
    website: 'Sitio web oficial',
    donate: 'Donar',
    pinTray: 'Mantener visible en la bandeja...',
    checkUpdates: 'Buscar actualizaciones...',
    about: 'Acerca de CyberTray...',
  },
  de: {
    shortcuts: 'Tastaturkürzel',
    docs: 'Online-Dokumentation',
    faq: 'FAQ',
    changelog: 'Änderungsprotokoll',
    reportIssue: 'Ein Problem melden',
    copyDiagnostics: 'Diagnoseinformationen kopieren',
    star: 'Auf GitHub mit Stern markieren',
    website: 'Offizielle Website',
    donate: 'Spenden',
    pinTray: 'Im Infobereich sichtbar halten...',
    checkUpdates: 'Nach Updates suchen...',
    about: 'Über CyberTray...',
  },
  fr: {
    shortcuts: 'Raccourcis clavier',
    docs: 'Documentation en ligne',
    faq: 'FAQ',
    changelog: 'Journal des modifications',
    reportIssue: 'Signaler un problème',
    copyDiagnostics: 'Copier les informations de diagnostic',
    star: 'Ajouter une étoile sur GitHub',
    website: 'Site officiel',
    donate: 'Faire un don',
    pinTray: 'Garder visible dans la zone de notification...',
    checkUpdates: 'Rechercher des mises à jour...',
    about: 'À propos de CyberTray...',
  },
  it: {
    shortcuts: 'Scorciatoie da tastiera',
    docs: 'Documentazione online',
    faq: 'FAQ',
    changelog: 'Registro modifiche',
    reportIssue: 'Segnala un problema',
    copyDiagnostics: 'Copia informazioni diagnostiche',
    star: 'Aggiungi una stella su GitHub',
    website: 'Sito ufficiale',
    donate: 'Dona',
    pinTray: "Mantieni visibile nell'area di notifica...",
    checkUpdates: 'Controlla aggiornamenti...',
    about: 'Informazioni su CyberTray...',
  },
  pt: {
    shortcuts: 'Atalhos de teclado',
    docs: 'Documentação online',
    faq: 'Perguntas frequentes',
    changelog: 'Registro de alterações',
    reportIssue: 'Relatar um problema',
    copyDiagnostics: 'Copiar informações de diagnóstico',
    star: 'Dar uma estrela no GitHub',
    website: 'Site oficial',
    donate: 'Doar',
    pinTray: 'Manter visível na bandeja do sistema...',
    checkUpdates: 'Verificar atualizações...',
    about: 'Sobre o CyberTray...',
  },
};

const CATALOG_KEYS = {
  shortcuts: 'more_menu_shortcuts',
  docs: 'more_menu_docs',
  faq: 'more_menu_faq',
  changelog: 'more_menu_changelog',
  reportIssue: 'more_menu_report_issue',
  copyDiagnostics: 'about_copy_diagnostics',
  star: 'github_star_idle',
  website: 'more_menu_website',
  pinTray: 'more_menu_pin_tray',
  checkUpdates: 'more_menu_check_updates',
  about: 'more_menu_about',
};
const TRAY_I18N_KEYS = {
  shortcuts: 'keyboardShortcuts',
  docs: 'docs',
  faq: 'faq',
  changelog: 'changelog',
  reportIssue: 'reportIssue',
  copyDiagnostics: 'copyDiagnostics',
  star: 'star',
  website: 'website',
  donate: 'donate',
  pinTray: 'pinTray',
  checkUpdates: 'updates',
  about: 'about',
};

// --- Tray menu script: row order, icons and all six inline dictionaries ---
const trayScript = read('public/tray/tray-menu.js');
const i18nMatch = trayScript.match(/const I18N = (\{[\s\S]*?\n\});/);
check(Boolean(i18nMatch), 'public/tray/tray-menu.js: I18N table not found');
const trayI18n = i18nMatch ? vm.runInNewContext(`(${i18nMatch[1]})`) : {};
for (const lang of LANGS) {
  const table = trayI18n[lang];
  check(Boolean(table), `tray I18N missing language: ${lang}`);
  if (!table) continue;
  for (const [key, labelKey] of Object.entries(TRAY_I18N_KEYS)) {
    const expected = EXPECTED_LABELS[lang][key];
    check(
      table[labelKey] === expected,
      `tray I18N ${lang}.${labelKey} is ${JSON.stringify(table[labelKey])}, expected ${JSON.stringify(expected)}`,
    );
  }
}

const trayHelpBlock = trayScript.match(/function renderHelpFlyout\(\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
const trayRowMatches = [...trayHelpBlock.matchAll(/makeItem\(\{([^}]*)\}\)|makeSeparator\(\)/g)];
const trayRows = trayRowMatches.map((match) => {
  if (!match[1]) return 'separator';
  const action = match[1].match(/action:\s*'([^']+)'/)?.[1] ?? '';
  const icon = match[1].match(/icon:\s*'([^']+)'/)?.[1] ?? '';
  const label = match[1].match(/label:\s*t\('([^']+)'\)/)?.[1] ?? '';
  return `${action}:${icon}:${label}`;
});
const expectedTrayRows = [
  'help-keyboard-shortcuts:keyboard:keyboardShortcuts',
  'help-docs:book:docs',
  'help-faq:faq:faq',
  'help-changelog:tag:changelog',
  'help-issues:bug:reportIssue',
  'copy-diagnostics:clipboard:copyDiagnostics',
  'separator',
  'help-star:star:star',
  'help-website:diamond:website',
  'help-donate:heart:donate',
  'separator',
  'show-tray-pin-tip:pin:pinTray',
  'separator',
  'check-updates:update:updates',
  'about:about:about',
];
check(
  JSON.stringify(trayRows) === JSON.stringify(expectedTrayRows),
  `tray Help row order mismatch: ${JSON.stringify(trayRows)}`,
);
check(trayScript.includes("bug: '<svg"), 'tray menu is missing the bug icon');
check(trayScript.includes("clipboard: '<svg"), 'tray menu is missing the clipboard icon');
check(trayScript.includes("if (def.action) btn.dataset.action = def.action;"), 'tray menu items do not expose data-action');

// --- More Help side flyout rows, icons and exact labels ---
const appSource = read('src/App.tsx');
const moreHelpBlock = appSource.match(/className="cybertray-help-flyout[\s\S]*?document\.body/)?.[0] ?? '';
check(Boolean(moreHelpBlock), 'src/App.tsx: cybertray-help-flyout block not found');
const moreActions = [...moreHelpBlock.matchAll(/data-help-action="([^"]+)"/g)].map((m) => m[1]);
check(
  JSON.stringify(moreActions) === JSON.stringify([
    'shortcuts', 'docs', 'faq', 'changelog', 'report-issue', 'copy-diagnostics',
    'star', 'website', 'pin-tray', 'check-updates', 'about',
  ]),
  `More Help row order mismatch: ${JSON.stringify(moreActions)}`,
);
check(moreHelpBlock.includes('<Gem className={HELP_ICON_CLASS} />'), 'More Help website row must use the gem glyph');
check(!moreHelpBlock.includes('<Globe'), 'More Help must not use a globe for the website row');
check(!moreHelpBlock.includes('update_open_notice'), 'More Help must not carry the non-standard update notice row');
check(
  moreHelpBlock.indexOf('data-help-action="pin-tray"') < moreHelpBlock.indexOf('data-help-action="check-updates"')
  && moreHelpBlock.indexOf('data-help-action="check-updates"') < moreHelpBlock.indexOf('data-help-action="about"'),
  'More Help must end with pin, check updates and about in that order',
);
check(appSource.includes('<span className="flex-1">{translate(\'more_menu_exit\')}</span>'), 'More menu Exit row missing');
check(appSource.includes("translate('more_menu_donate')"), 'More menu must keep Donate as a top-level row');
check(appSource.includes('void copyDiagnosticInfoToClipboard();'), 'More Help copy diagnostics action missing');
check(appSource.includes("window.electronAPI?.showTrayPinTip?.();"), 'More Help keep-visible action missing');
check(appSource.includes('setAboutAutoCheckSeq((n) => n + 1);'), 'More Help check-updates action missing');
check(appSource.includes('formatDiagnosticInfo(versions, { locale: getLocale(), configPath })'), 'More Help diagnostics must use the shared formatter');

// --- Shared links and destinations ---
const links = read('src/lib/helpLinks.ts');
for (const fragment of [
  "const REPO_URL = 'https://github.com/CyberGems/CyberTray'",
  '`${REPO_URL}/wiki`',
  '`${REPO_URL}/wiki/FAQ`',
  '`${REPO_URL}/blob/main/CHANGELOG.md`',
  '`${REPO_URL}/issues`',
  "WEBSITE_URL = 'https://cybergems.org'",
  '`${REPO_URL}#%EF%B8%8F-donate`',
]) {
  check(links.includes(fragment), `src/lib/helpLinks.ts missing: ${fragment}`);
}
const trayIpc = read('electron/ipc/tray.ts');
for (const action of ["case 'help-docs'", "case 'help-faq'", "case 'help-changelog'", "case 'help-issues'", "case 'copy-diagnostics'", "case 'help-website'", "case 'help-donate'", "case 'check-updates'", "case 'show-tray-pin-tip'", "case 'about'"]) {
  check(trayIpc.includes(action), `electron/ipc/tray.ts missing action ${action}`);
}
check(!trayIpc.includes('/releases\')'), 'tray changelog must link to CHANGELOG.md, not /releases');
check(!trayIpc.includes('apps/cybertray'), 'tray official website must link to https://cybergems.org');
check(trayIpc.includes('trayDiagnosticInfo({'), 'tray copy-diagnostics must use the shared diagnostics helper');
check(trayIpc.includes('clipboard.writeText('), 'tray copy-diagnostics must write the clipboard');
check(trayIpc.includes("ctx.triggerOpenAbout(true)"), 'tray check-updates must open About and check updates');

// --- About modal: shared label action and gem footer ---
const about = read('src/components/AboutModal.tsx');
check(about.includes("t('about_copy_diagnostics')"), 'About modal must use the standard diagnostic label');
check(about.includes('formatDiagnosticInfo(versions, { locale: getLocale(), configPath })'), 'About modal must use the shared diagnostics helper');
check(about.includes('<Gem className="w-4 h-4" />'), 'About modal footer website button must use the gem glyph');
check(!about.includes('<Globe'), 'About modal footer must not use a globe');

// --- Flyout width and no-clipping rules ---
const css = read('public/tray/tray-menu.css');
check(/\.flyout-slot \{[^}]*width:\s*360px;/.test(css), 'tray .flyout-slot must be 360px wide');
check(/\.flyout \{[^}]*width:\s*360px;/.test(css), 'tray .flyout must be 360px wide');
check(/#flyoutHelp \.item-label \{[^}]*overflow:\s*visible;[^}]*text-overflow:\s*clip;/.test(css), 'tray Help labels must not ellipsize');
check(/\.stage\[data-flyout-side\] \.flyout\.is-open \{[^}]*transform:\s*translateX\(0\) scale\(1\);/.test(css), 'tray open flyout must reset both side transforms');
const geometry = read('electron/trayMenuGeometry.ts');
check(/export const TRAY_MENU_FLYOUT_WIDTH = 360;/.test(geometry), 'TRAY_MENU_FLYOUT_WIDTH must be 360');
check(geometry.includes('TRAY_MENU_FLYOUT_WIDTH') && geometry.includes('TRAY_MENU_WINDOW_WIDTH'), 'tray geometry must include the wider flyout slot in the window width');

// --- Catalogs: all six languages, exact labels ---
for (const lang of LANGS) {
  let catalog;
  try {
    catalog = JSON.parse(read(`src/shared/locales/${lang}.json`));
  } catch (error) {
    problems.push(`src/shared/locales/${lang}.json is not valid JSON: ${error.message}`);
    continue;
  }
  check(!Object.prototype.hasOwnProperty.call(catalog, 'update_open_notice'), `${lang}.json still has update_open_notice`);
  for (const [key, catalogKey] of Object.entries(CATALOG_KEYS)) {
    const expected = EXPECTED_LABELS[lang][key];
    check(
      catalog[catalogKey] === expected,
      `${lang}.json ${catalogKey} is ${JSON.stringify(catalog[catalogKey])}, expected ${JSON.stringify(expected)}`,
    );
  }
  check(catalog.more_menu_about === EXPECTED_LABELS[lang].about, `${lang}.json About label mismatch`);
}

if (problems.length) {
  console.error(`CyberTray Help check FAIL (${problems.length}):`);
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}
console.log('CyberTray Help check PASS: tray + More order, labels, icons, links, diagnostics and six locales');
