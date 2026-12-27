/**
 * i18n guard: fails when a shipped locale and the catalog the UI reads disagree.
 *
 * Checked here:
 *  - The registry lists languages with every field the app and the installer need.
 *  - Every registered language has a locale file, and no orphan file ships.
 *  - Key parity against the reference language.
 *  - Orphaned keys: present in a locale but gone from the reference.
 *  - Empty values.
 *  - Placeholder parity, including extra plural forms a target language needs.
 *  - Plural categories reachable through Intl.PluralRules.
 *  - Coverage: how many keys the source actually reads, so a guard that scanned
 *    nothing cannot pass.
 *  - Literal user-facing JSX attributes (aria-label, placeholder, alt, title),
 *    which bypass the catalog even when every locale file is complete.
 *  - The installer language list against the registry.
 *  - The tray menu and watcher prompt dictionaries, which ship inside browser
 *    scripts instead of the JSON catalog: languages, key parity, empty values
 *    and placeholders against the reference language, plus every key their
 *    `t('...')` calls read.
 *
 * The language list is read from `src/shared/languages.json`, the same file the
 * app, the main process and the installer use, so the guard and the runtime
 * cannot disagree about which languages exist.
 *
 * Usage: npm run i18n:check
 */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))

const root = path.join(__dirname, '..')
const localesDir = path.join(root, 'src', 'shared', 'locales')
const registryPath = path.join(root, 'src', 'shared', 'languages.json')

const PLACEHOLDER_RE = /\{\{?\s*([a-zA-Z0-9_.]+)\s*\}?/g
/** CLDR plural categories, as a counted message splits into `<key>_<category>`. */
const PLURAL_SUFFIX_RE = /^(.*)_(zero|one|two|few|many|other)$/
/** Sample counts that exercise the categories each shipped language selects. */
const PLURAL_SAMPLES = [0, 1, 2, 5, 1000000, 2000000]

/**
 * Small windows with their own language table inside a browser script. They are
 * not part of the JSON catalog, but they ship in the same six languages.
 */
const SHELL_DICTIONARIES = [
  { file: 'public/tray/tray-menu.js', label: 'Tray menu' },
  { file: 'public/tray/tray-pin-tip.js', label: 'Tray pin tip' },
  { file: 'public/watcher/watcher-prompt.js', label: 'Watcher prompt' },
]

/**
 * Per-category failure counts. One summary at the end instead of scattered
 * messages, matching the block CyberPaste's and CyberSnap's guards print.
 */
const failures = new Map()

function recordFailure(category, count = 1) {
  if (count <= 0) return
  failures.set(category, (failures.get(category) ?? 0) + count)
}

function printFailureSummary() {
  if (failures.size === 0) return
  const total = [...failures.values()].reduce((sum, count) => sum + count, 0)
  console.error(`\nLocalization: ${total} problem(s) found:`)
  for (const [category, count] of [...failures.entries()].sort((a, b) => b[1] - a[1])) {
    console.error(`  ${category.padEnd(32)} ${count}`)
  }
}

function readRegistry() {
  try {
    return JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  } catch (error) {
    console.error(`i18n:check: cannot read src/shared/languages.json: ${error.message}`)
    process.exit(1)
  }
}

function flattenValues(value, prefix = '', acc = new Map()) {
  for (const [key, child] of Object.entries(value)) {
    if (child && typeof child === 'object') flattenValues(child, `${prefix}${key}.`, acc)
    else acc.set(`${prefix}${key}`, String(child))
  }
  return acc
}

function placeholders(value) {
  return [...String(value).matchAll(PLACEHOLDER_RE)]
    .map((match) => match[1])
    .sort()
    .join(',')
}

/**
 * Typographic defects the automatic translation passes left behind. They pass
 * every key and placeholder check and only show up when the interface is read
 * in the app, so each one is spelled out as a rule scoped to its language.
 *
 * Italian: a space after an elision ("un' istanza", "l' elenco"), or an ASCII
 * "e'" standing in for "è". Ported from CyberFiles' guard.
 */
const TYPOGRAPHY_RULES = [
  {
    codes: ['it'],
    rule: 'space after an apostrophe',
    // Only elided particles take an apostrophe directly before a word. The
    // list is explicit because a bare match also hits the apocope "un po' e",
    // which is correct Italian.
    re: /\b(?:l|un|una|uno|all|dall|nell|sull|coll|dell|quest|quell|anch|dov|com|n|m|t|s|c|v|gl)' [A-Za-zÀ-ÿ]/i,
    hint: "Italian elides without a space: un'istanza, All'avvio.",
  },
  {
    codes: ['it'],
    rule: 'ASCII "e\'" for "è"',
    re: /\b[EAea]'(?=\s|$|[.,;:!?])/,
    hint: 'Write è (or the correct accented vowel), not an apostrophe.',
  },
];

/** The sort menu's two labels, identical in every shipped language. */
const SORT_LABELS = { quickAccessSortName: 'A–Z', quickAccessSortNameDescending: 'Z–A' };

/** Every typographic defect in one catalog, as {key, rule, hint, value}. */
function typographyProblems(code, values) {
  const problems = [];
  // `values` is the flattened [key, value] map the caller already built.
  for (const [key, value] of values) {
    if (typeof value !== 'string') continue;
    for (const rule of TYPOGRAPHY_RULES) {
      if (!rule.codes.includes(code)) continue;
      if (rule.re.test(value)) {
        problems.push({ key, rule: rule.rule, hint: rule.hint, value });
      }
    }
    const leaf = key.split('.').pop();
    if (leaf in SORT_LABELS && value !== SORT_LABELS[leaf]) {
      // The separator is an en dash, not a hyphen: `A-Z` reads as a range of
      // three characters next to the app's typography, so it is reported
      // separately instead of as a garbage label.
      const ascii = /^[A-Za-z]-[A-Za-z]$/.test(value);
      problems.push({
        key,
        rule: ascii ? 'ASCII hyphen in a sort label' : 'corrupted sort label',
        hint: ascii
          ? `Use an en dash: ${SORT_LABELS[leaf]}, not ${value}.`
          : `The sort buttons read ${SORT_LABELS[leaf]} in every language.`,
        value,
      });
    }
  }
  return problems;
}

export { typographyProblems, TYPOGRAPHY_RULES, SORT_LABELS, inlineLanguageMapProblems };

/** Base key of a plural form, or null when the key is not a plural form. */
function pluralBase(key) {
  const match = PLURAL_SUFFIX_RE.exec(key)
  return match ? match[1] : null
}

/**
 * True when `key` is a plural form whose base family exists in the reference, so
 * the extra category is legitimate target-language grammar rather than a leftover
 * from a renamed or removed feature.
 */
function isExtraPluralForm(key, reference) {
  const base = pluralBase(key)
  if (base === null) return false
  return [...reference.keys()].some((referenceKey) => pluralBase(referenceKey) === base)
}

/**
 * Reference value for the same placeholder comparison. The matching category
 * wins, because `_one` and `_other` can legitimately carry different
 * placeholders; `_other` keeps the comparison meaningful when the reference
 * language lacks the exact form.
 */
function pluralReference(reference, base, category) {
  const sameFamily = [...reference.entries()].filter(([key]) => pluralBase(key) === base)
  if (sameFamily.length === 0) return undefined
  const exact = sameFamily.find(([key]) => key.endsWith(`_${category}`))
  if (exact) return exact[1]
  const other = sameFamily.find(([key]) => key.endsWith('_other'))
  if (other) return other[1]
  return sameFamily[0][1]
}

/**
 * Reference text for a catalog key. A plural form whose exact category the
 * reference language lacks falls back to its family, so the placeholder
 * comparison stays meaningful.
 */
function expectedCatalogValue(reference) {
  return (key) => {
    if (reference.has(key)) return reference.get(key)
    const base = pluralBase(key)
    if (base === null) return undefined
    return pluralReference(reference, base, key.slice(base.length + 1))
  }
}

/**
 * Compares one shipped language table against the reference table. Both the JSON
 * catalog and the dictionaries embedded in the tray and watcher scripts ship
 * strings the same way, so these four failure modes live here once:
 *  - keys the reference has and this table lost;
 *  - keys this table kept after the reference removed them;
 *  - empty values, which render as blank labels;
 *  - interpolation tokens a translation dropped or renamed.
 *
 * `expectedFor` resolves the reference text for a key, and `isExtraKey` lets a
 * table carry grammar the reference lacks (the catalog's extra plural forms).
 * Returns true when the table has no problem.
 */
function checkLanguageValues({
  name,
  code,
  values,
  reference,
  referenceCode,
  expectedFor,
  isExtraKey = () => false,
  categoryPrefix = '',
}) {
  let ok = true
  const available = new Set(values.keys())

  const missing = [...reference.keys()]
    .filter((key) => !available.has(key) && !isExtraKey(key))
    .sort()
  if (missing.length > 0) {
    console.error(`i18n:check: ${name} is missing ${missing.length} key(s):`)
    for (const key of missing) console.error(`  - ${key}`)
    recordFailure(`${categoryPrefix}Missing keys`, missing.length)
    ok = false
  }

  const orphaned = [...available]
    .filter((key) => !reference.has(key) && !isExtraKey(key))
    .sort()
  if (orphaned.length > 0) {
    console.error(
      `i18n:check: ${name} has ${orphaned.length} orphaned key(s) (not in ${referenceCode}):`
    )
    for (const key of orphaned) console.error(`  - ${key}`)
    recordFailure(`${categoryPrefix}Orphaned keys`, orphaned.length)
    ok = false
  }

  const empty = [...values.entries()]
    .filter(([, value]) => value.trim() === '')
    .map(([key]) => key)
    .sort()
  if (empty.length > 0) {
    console.error(`i18n:check: ${name} has ${empty.length} empty value(s):`)
    for (const key of empty) console.error(`  - ${key}`)
    recordFailure(`${categoryPrefix}Empty values`, empty.length)
    ok = false
  }

  const brokenPlaceholders = [...values.entries()]
    .map(([key, value]) => ({ key, actual: value, expected: expectedFor(key) }))
    .filter((entry) => entry.expected !== undefined)
    .filter((entry) => placeholders(entry.expected) !== placeholders(entry.actual))
    .map((entry) => ({
      key: entry.key,
      expected: placeholders(entry.expected),
      actual: placeholders(entry.actual),
    }))
    .sort((a, b) => a.key.localeCompare(b.key))
  if (brokenPlaceholders.length > 0) {
    console.error(`i18n:check: ${name} has ${brokenPlaceholders.length} placeholder mismatch(es):`)
    for (const entry of brokenPlaceholders) {
      console.error(
        `  - ${entry.key}: ${referenceCode} has [${entry.expected}], ${code} has [${entry.actual}]`
      )
    }
    recordFailure(`${categoryPrefix}Placeholder mismatches`, brokenPlaceholders.length)
    ok = false
  }

  const typographic = typographyProblems(code, values)
  if (typographic.length > 0) {
    console.error(`i18n:check: ${name} has ${typographic.length} typographic defect(s):`)
    for (const { key, rule, hint, value } of typographic) {
      console.error(`  - ${key} [${rule}] ${JSON.stringify(value)}`)
      console.error(`      ${hint}`)
    }
    recordFailure(`${categoryPrefix}Typography`, typographic.length)
    ok = false
  }

  return ok
}

function* sourceFiles(dir, extensions) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue
      yield* sourceFiles(full, extensions)
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      yield full
    }
  }
}

function checkRegistry(registry) {
  const codes = registry.languages.map((language) => language.code)
  if (codes.length === 0) {
    console.error('i18n:check: languages.json registers no language')
    recordFailure('Registry')
    return null
  }
  if (!codes.includes(registry.defaultLanguage)) {
    console.error(
      `i18n:check: defaultLanguage "${registry.defaultLanguage}" is not a registered code`
    )
    recordFailure('Registry')
    return null
  }
  const duplicates = codes.filter((code, index) => codes.indexOf(code) !== index)
  if (duplicates.length > 0) {
    console.error(`i18n:check: duplicated codes in languages.json: ${duplicates.join(', ')}`)
    recordFailure('Registry', duplicates.length)
    return null
  }
  for (const language of registry.languages) {
    for (const field of ['nativeName', 'htmlLang', 'intlLocale', 'nsisLanguage']) {
      if (!language[field] || typeof language[field] !== 'string') {
        console.error(`i18n:check: language "${language.code}" has no ${field}`)
        recordFailure('Registry')
      }
    }
  }
  return codes
}

function checkLocaleFiles(codes) {
  const present = fs
    .readdirSync(localesDir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -'.json'.length))
  const missing = codes.filter((code) => !present.includes(code))
  const orphaned = present.filter((code) => !codes.includes(code))
  if (missing.length > 0) {
    console.error(`i18n:check: no locale file for: ${missing.join(', ')}`)
    recordFailure('Missing locale files', missing.length)
  }
  if (orphaned.length > 0) {
    console.error(`i18n:check: locale file without a registry entry: ${orphaned.join(', ')}`)
    recordFailure('Orphan locale files', orphaned.length)
  }
  return missing.length === 0 && orphaned.length === 0
}

/**
 * Keys the source reads, counted by matching literal catalog keys in the
 * renderer and main-process sources. A key is compiled as part of the catalog
 * type, so a missing one is already a type error; this count exists to prove the
 * scan found real call sites instead of walking an empty tree.
 */
function checkUsedKeys(reference) {
  const files = [
    ...sourceFiles(path.join(root, 'src'), ['.ts', '.tsx']),
    ...sourceFiles(path.join(root, 'electron'), ['.ts']),
  ]
  const texts = files.map((file) => fs.readFileSync(file, 'utf8'))
  // Counted messages and computed keys never appear literally: collect the
  // family bases read by translatePlural and the prefixes of template keys.
  const pluralBases = new Set()
  const dynamicPrefixes = new Set()
  for (const text of texts) {
    for (const match of text.matchAll(/translatePlural\(\s*'([A-Za-z0-9_]+)'/g)) pluralBases.add(match[1])
    for (const match of text.matchAll(/`([A-Za-z0-9_]+_)\$\{/g)) dynamicPrefixes.add(match[1])
  }
  const keys = [...reference.keys()].filter((key) => {
    const token = new RegExp(`(?<![A-Za-z0-9_])${key}(?![A-Za-z0-9_])`)
    if (texts.some((text) => token.test(text))) return true
    if ([...pluralBases].some((base) => key.startsWith(`${base}_`))) return true
    return [...dynamicPrefixes].some((prefix) => key.startsWith(prefix))
  })
  if (files.length === 0 || keys.length === 0) {
    console.error('i18n:check: no catalog key is read by the source, so nothing was verified')
    recordFailure('Unread catalog')
    return
  }
  const unreferenced = reference.size - keys.length
  console.log(
    `i18n:check: ${keys.length} of ${reference.size} catalog key(s) are read by ${files.length} source file(s)` +
      (unreferenced > 0 ? ` (${unreferenced} not referenced)` : '')
  )
}

/**
 * Reads the `const I18N = {...}` table of a browser script without running the
 * rest of it: only the object literal is evaluated, in a throwaway context.
 */
function readShellDictionary(relativePath) {
  const text = fs.readFileSync(path.join(root, relativePath), 'utf8')
  const declaration = text.indexOf('const I18N = ')
  if (declaration === -1) throw new Error('no "const I18N =" table')
  const start = text.indexOf('{', declaration)
  const end = start === -1 ? -1 : text.indexOf('\n};', start)
  if (start === -1 || end === -1) throw new Error('cannot delimit the "const I18N" table')
  const table = vm.runInNewContext(`(${text.slice(start, end + 2)})`, {}, { timeout: 1000 })
  if (!table || typeof table !== 'object') throw new Error('the I18N table is not an object')
  return { table, source: text }
}

/**
 * The tray menu and the watcher prompt each ship their own table. They must
 * still speak every registered language with the same keys and placeholders as
 * the reference language, and every literal key their `t('...')` calls read has
 * to exist there, so a string added in one place cannot silently drift.
 */
function checkShellDictionaries(codes, referenceCode) {
  let failed = false

  for (const dictionary of SHELL_DICTIONARIES) {
    const name = dictionary.file
    let table
    let source
    try {
      ({ table, source } = readShellDictionary(name))
    } catch (error) {
      console.error(`i18n:check: cannot read ${name}: ${error.message}`)
      recordFailure('Unread shell dictionary')
      failed = true
      continue
    }

    const present = Object.keys(table)
    const missingLanguages = codes.filter((code) => !present.includes(code))
    const orphanLanguages = present.filter((code) => !codes.includes(code))
    if (missingLanguages.length > 0) {
      console.error(`i18n:check: ${name} has no table for: ${missingLanguages.join(', ')}`)
      recordFailure(`${dictionary.label}: missing languages`, missingLanguages.length)
      failed = true
    }
    if (orphanLanguages.length > 0) {
      console.error(
        `i18n:check: ${name} has tables for unregistered codes: ${orphanLanguages.join(', ')}`
      )
      recordFailure(`${dictionary.label}: orphan languages`, orphanLanguages.length)
      failed = true
    }

    const referenceTable = table[referenceCode]
    if (!referenceTable || typeof referenceTable !== 'object') {
      console.error(`i18n:check: ${name} has no ${referenceCode} table, so nothing can be compared`)
      recordFailure(`${dictionary.label}: missing reference table`)
      failed = true
      continue
    }
    const reference = flattenValues(referenceTable)
    let complete = true

    for (const code of codes) {
      if (!table[code] || typeof table[code] !== 'object') {
        complete = false
        continue
      }
      const valuesOk = checkLanguageValues({
        name: `${name} ${code}`,
        code,
        values: flattenValues(table[code]),
        reference,
        referenceCode,
        expectedFor: (key) => reference.get(key),
        categoryPrefix: `${dictionary.label}: `,
      })
      if (!valuesOk) {
        failed = true
        complete = false
      }
    }

    // Every literal key the script asks for must be in the reference table, so
    // a renamed or forgotten string fails here instead of rendering its key.
    const used = [...source.matchAll(/\bt\(\s*['"]([A-Za-z0-9_]+)['"]/g)].map((match) => match[1])
    const usedKeys = [...new Set(used)].sort()
    if (usedKeys.length === 0) {
      console.error(`i18n:check: ${name} calls t() with no literal key, so nothing was verified`)
      recordFailure(`${dictionary.label}: unread t() calls`)
      failed = true
      complete = false
    }
    const unknown = usedKeys.filter((key) => !reference.has(key))
    if (unknown.length > 0) {
      console.error(
        `i18n:check: ${name} asks for ${unknown.length} key(s) missing from ${referenceCode}:`
      )
      for (const key of unknown) console.error(`  - ${key}`)
      recordFailure(`${dictionary.label}: unknown t() keys`, unknown.length)
      failed = true
      complete = false
    }

    if (complete) {
      console.log(
        `i18n:check: ${name} covers all ${reference.size} keys in ${codes.length} languages and every t() key exists`
      )
    }
  }

  return failed
}

function main() {
  const registry = readRegistry()
  const codes = checkRegistry(registry)
  if (!codes) {
    printFailureSummary()
    process.exitCode = 1
    return
  }
  const filesOk = checkLocaleFiles(codes)
  const referenceCode = registry.defaultLanguage

  let reference
  try {
    reference = flattenValues(
      JSON.parse(fs.readFileSync(path.join(localesDir, `${referenceCode}.json`), 'utf8'))
    )
  } catch (error) {
    console.error(`i18n:check: cannot parse ${referenceCode}.json: ${error.message}`)
    printFailureSummary()
    process.exitCode = 1
    return
  }
  if (reference.size === 0) {
    console.error(`i18n:check: ${referenceCode}.json is empty, so nothing was verified`)
    recordFailure('Empty catalog')
    printFailureSummary()
    process.exitCode = 1
    return
  }

  let failed = false

  for (const code of codes) {
    const file = path.join(localesDir, `${code}.json`)
    let parsed
    try {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (error) {
      console.error(`i18n:check: cannot parse ${code}.json: ${error.message}`)
      recordFailure('Unparsable locale')
      failed = true
      continue
    }
    const values = flattenValues(parsed)

    // Key parity, orphaned keys, empty values and placeholders: the same checks
    // the tray and watcher dictionaries get. A translation may carry extra
    // plural categories but nothing else.
    const valuesOk = checkLanguageValues({
      name: `${code}.json`,
      code,
      values,
      reference,
      referenceCode,
      expectedFor: expectedCatalogValue(reference),
      isExtraKey: (key) => isExtraPluralForm(key, reference),
    })
    if (valuesOk) {
      console.log(`i18n:check: ${code}.json covers all ${reference.size} reference keys`)
    } else {
      failed = true
    }

    // Plural families must cover every category this language can select.
    const families = new Set(
      [...values.keys()]
        .filter((key) => PLURAL_SUFFIX_RE.test(key))
        .map((key) => pluralBase(key))
        .filter((base) => base !== null)
    )
    if (families.size > 0) {
      const rules = new Intl.PluralRules(registry.languages.find((l) => l.code === code).intlLocale)
      const reachable = new Set()
      for (const sample of PLURAL_SAMPLES) reachable.add(rules.select(sample))
      for (const family of families) {
        const present = new Set(
          [...values.keys()]
            .filter((key) => key.startsWith(`${family}_`))
            .map((key) => key.slice(family.length + 1))
        )
        for (const category of reachable) {
          if (!present.has(category)) {
            console.error(
              `i18n:check: ${code}.json: ${family}_${category} is missing (the language selects it)`
            )
            recordFailure('Plural categories')
            failed = true
          }
        }
      }
    }
  }

  if (failed) process.exitCode = 1
  if (checkShellDictionaries(codes, referenceCode)) process.exitCode = 1
  checkUsedKeys(reference)
  if (checkInlineLanguageMaps(codes)) process.exitCode = 1
  if (checkLiteralUiAttributes()) process.exitCode = 1
  checkInstallerLanguages(registry)
  printFailureSummary()
  if (filesOk && !failed && failures.size === 0) {
    console.log(
      `i18n:check: ${codes.length} locale(s) verified against ${referenceCode}.json (${reference.size} keys),` +
        ' tray menu and watcher prompt dictionaries included'
    )
  }
}

/**
 * A per-language table that misses a language the app ships.
 *
 * Two apps in the suite shipped one, and both read it with a language index:
 * the other four shipped languages got undefined and rendered nothing. No
 * catalog key is involved, so no other check can see it.
 *
 * The rule counts languages, it does not match a shape. A correct six-language
 * table still writes `en: '…', es: '…'` on one line, so a pair match would fail
 * the fix along with the bug. Each entry is checked on its own: reading the
 * codes for a whole block passes as soon as one entry names them all, which is
 * how a partial revert slips through.
 *
 * A file whose per-language terms are data rather than text goes in the skip
 * map with the reason written next to it. The map is empty because this repo
 * has none.
 */
const INLINE_LANGUAGE_MAP_SKIP = new Map()
// A typed table writes `: Record<…>` between the name and the initializer, so
// the annotation is skipped instead of requiring a bare `NAME = {`.
const DESC_BLOCK_RE = /\bconst\s+([A-Z_]+)\s*(?::\s*[^=\n]+)?=\s*\{/g
const ENTRY_HEAD_RE = /([A-Za-z][\w]*)\s*:\s*\{/g
const LANGUAGE_KEY_RE = /(?:^|[\s{,])([a-z]{2})\s*:\s*['"`]/g

/** Index of the `}` that closes the `{` at `open`, or -1 when unbalanced. */
function closingBrace(source, open) {
  let depth = 0
  for (let i = open; i < source.length; i += 1) {
    const char = source[i]
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function inlineLanguageMapProblems(source, locales) {
  const problems = []
  const shipped = new Set(locales)
  for (const block of source.matchAll(DESC_BLOCK_RE)) {
    const [, name] = block
    const open = block.index + block[0].length - 1
    const close = closingBrace(source, open)
    if (close === -1) continue
    const body = source.slice(open + 1, close)
    for (const entry of body.matchAll(ENTRY_HEAD_RE)) {
      const entryOpen = entry.index + entry[0].length - 1
      const entryClose = closingBrace(body, entryOpen)
      const entryBody =
        entryClose === -1 ? body.slice(entryOpen + 1) : body.slice(entryOpen + 1, entryClose)
      const present = new Set([...entryBody.matchAll(LANGUAGE_KEY_RE)].map((m) => m[1]))
      // A per-language entry names a shipped code anywhere inside it.
      if (![...present].some((code) => shipped.has(code))) continue
      const missing = locales.filter((code) => !present.has(code))
      if (missing.length === 0) continue
      const line = source.slice(0, open + 1 + entry.index).split('\n').length
      // A nested entry repeats what its parent already carries; report the
      // outermost one only.
      if (problems.some((problem) => problem.line === line)) continue
      problems.push({ name, entry: entry[1], missing, line })
    }
  }
  return problems
}

function checkInlineLanguageMaps(codes) {
  const files = [...sourceFiles(path.join(root, 'src'), ['.ts', '.tsx'])].filter(
    (file) => !/\.test\.tsx?$/.test(file)
  )
  const problems = []
  for (const file of files) {
    const relative = path.relative(root, file).split(path.sep).join('/')
    if (INLINE_LANGUAGE_MAP_SKIP.has(relative)) continue
    const source = fs.readFileSync(file, 'utf8')
    for (const problem of inlineLanguageMapProblems(source, codes)) {
      problems.push(
        `${relative}:${problem.line}  ${problem.name}.${problem.entry} lacks ${problem.missing.join(', ')}`
      )
    }
  }
  if (problems.length === 0) return false
  console.error(`i18n:check: ${problems.length} per-language table(s) miss a shipped language:`)
  for (const problem of problems) console.error(`  - ${problem}`)
  console.error('  Add the missing languages, or move the text into every shipped catalog.')
  recordFailure('Inline language maps', problems.length)
  return true
}

/**
 * Literal user-facing attributes bypass the catalog: they render in a single
 * language even when every locale file is complete. Empty `alt=""` marks
 * decorative images, and the product name is a proper noun identical in every
 * locale (it names the logo in CyberTrayLogo).
 */
const LITERAL_UI_ATTR_RE = /\b(aria-label|placeholder|alt|title)\s*=\s*(["'])(.*?)\2/g
const ALLOWED_LITERAL_ATTR_VALUES = new Set(['CyberTray'])

function checkLiteralUiAttributes() {
  const files = [...sourceFiles(path.join(root, 'src'), ['.ts', '.tsx'])].filter(
    (file) => !/\.test\.tsx?$/.test(file)
  )
  const problems = []
  for (const file of files) {
    const relative = path.relative(root, file).split(path.sep).join('/')
    const source = fs.readFileSync(file, 'utf8')
    for (const match of source.matchAll(LITERAL_UI_ATTR_RE)) {
      const [, attribute, , value] = match
      if (value.trim() === '' || ALLOWED_LITERAL_ATTR_VALUES.has(value)) continue
      const line = source.slice(0, match.index).split('\n').length
      problems.push(`${relative}:${line}  ${attribute}="${value}"`)
    }
  }
  if (problems.length === 0) return false
  console.error(`i18n:check: ${problems.length} literal user-facing attribute(s) bypass the catalog:`)
  for (const problem of problems) console.error(`  - ${problem}`)
  console.error('  Add a key to every shipped catalog and read it through translate().')
  recordFailure('Literal UI attributes', problems.length)
  return true
}

/**
 * The installer loads one language table per configured entry. Compare the
 * configured list in `package.json` against the registry, so a language that
 * ships in the UI but not in the setup program is visible here rather than in a
 * release build.
 */
function checkInstallerLanguages(registry) {
  let configured
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
    configured = pkg.build?.nsis?.installerLanguages
    if (!Array.isArray(configured)) throw new Error('build.nsis.installerLanguages is missing')
  } catch (error) {
    console.error(`i18n:check: cannot read the installer languages: ${error.message}`)
    recordFailure('Installer language drift')
    process.exitCode = 1
    return
  }

  const expected = registry.languages.map((language) => language.code)
  const missing = expected.filter((code) => !configured.includes(code))
  const extra = configured.filter((code) => !expected.includes(code))
  if (missing.length || extra.length) {
    if (missing.length) {
      console.error(`i18n:check: installerLanguages is missing: ${missing.join(', ')}`)
    }
    if (extra.length) {
      console.error(`i18n:check: installerLanguages has unregistered codes: ${extra.join(', ')}`)
    }
    recordFailure('Installer language drift', missing.length + extra.length)
    process.exitCode = 1
  }
}

main()
