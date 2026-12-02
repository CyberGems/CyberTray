#!/usr/bin/env node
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
 *  - The installer language list against the registry.
 *  - The tray menu and watcher prompt dictionaries, which ship inside browser
 *    scripts instead of the JSON catalog: languages, key parity, empty values
 *    and placeholders against the reference language.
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
  return table
}

/**
 * The tray menu and the watcher prompt each ship their own table. They must
 * still speak every registered language with the same keys and placeholders as
 * the reference language, so a string added there cannot silently miss a
 * translation.
 */
function checkShellDictionaries(codes, referenceCode) {
  let failed = false

  for (const dictionary of SHELL_DICTIONARIES) {
    const name = dictionary.file
    let table
    try {
      table = readShellDictionary(name)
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

    const reference = table[referenceCode]
    if (!reference || typeof reference !== 'object') {
      console.error(`i18n:check: ${name} has no ${referenceCode} table, so nothing can be compared`)
      recordFailure(`${dictionary.label}: missing reference table`)
      failed = true
      continue
    }
    const referenceKeys = Object.keys(reference)
    let complete = true

    for (const code of codes) {
      const values = table[code]
      if (!values || typeof values !== 'object') {
        complete = false
        continue
      }
      const available = Object.keys(values)

      const missing = referenceKeys.filter((key) => !available.includes(key)).sort()
      if (missing.length > 0) {
        console.error(`i18n:check: ${name} ${code} is missing ${missing.length} key(s):`)
        for (const key of missing) console.error(`  - ${key}`)
        recordFailure(`${dictionary.label}: missing keys`, missing.length)
        failed = true
        complete = false
      }

      const orphaned = available.filter((key) => !referenceKeys.includes(key)).sort()
      if (orphaned.length > 0) {
        console.error(
          `i18n:check: ${name} ${code} has ${orphaned.length} key(s) not in ${referenceCode}:`
        )
        for (const key of orphaned) console.error(`  - ${key}`)
        recordFailure(`${dictionary.label}: orphaned keys`, orphaned.length)
        failed = true
        complete = false
      }

      const empty = available.filter((key) => String(values[key]).trim() === '').sort()
      if (empty.length > 0) {
        console.error(`i18n:check: ${name} ${code} has ${empty.length} empty value(s):`)
        for (const key of empty) console.error(`  - ${key}`)
        recordFailure(`${dictionary.label}: empty values`, empty.length)
        failed = true
        complete = false
      }

      const brokenPlaceholders = available
        .filter((key) => referenceKeys.includes(key))
        .filter((key) => placeholders(reference[key]) !== placeholders(values[key]))
        .sort()
      if (brokenPlaceholders.length > 0) {
        console.error(
          `i18n:check: ${name} ${code} has ${brokenPlaceholders.length} placeholder mismatch(es):`
        )
        for (const key of brokenPlaceholders) {
          console.error(
            `  - ${key}: ${referenceCode} has [${placeholders(reference[key])}], ${code} has [${placeholders(values[key])}]`
          )
        }
        recordFailure(`${dictionary.label}: placeholder mismatches`, brokenPlaceholders.length)
        failed = true
        complete = false
      }
    }

    if (complete) {
      console.log(
        `i18n:check: ${name} covers all ${referenceKeys.length} keys in ${codes.length} languages`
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
    const available = new Set(flattenValues(parsed).keys())
    const values = flattenValues(parsed)

    // Key parity. The reference defines the shape; a translation may carry extra
    // plural categories but nothing else.
    const missing = [...reference.keys()]
      .filter((key) => !available.has(key) && !isExtraPluralForm(key, reference))
      .sort()
    if (missing.length > 0) {
      console.error(`i18n:check: ${missing.length} key(s) missing in ${code}.json:`)
      for (const key of missing) console.error(`  - ${key}`)
      recordFailure('Missing keys', missing.length)
      failed = true
    } else {
      console.log(`i18n:check: ${code}.json covers all ${reference.size} reference keys`)
    }

    const orphaned = [...available]
      .filter((key) => !reference.has(key) && !isExtraPluralForm(key, reference))
      .sort()
    if (orphaned.length > 0) {
      console.error(
        `i18n:check: ${orphaned.length} orphaned key(s) in ${code}.json (not in ${referenceCode}.json):`
      )
      for (const key of orphaned) console.error(`  - ${key}`)
      recordFailure('Orphaned keys', orphaned.length)
      failed = true
    }

    // Empty values render as blank labels: treat them as missing.
    const empty = [...values.entries()]
      .filter(([, value]) => value.trim() === '')
      .map(([key]) => key)
      .sort()
    if (empty.length > 0) {
      console.error(`i18n:check: ${empty.length} empty value(s) in ${code}.json:`)
      for (const key of empty) console.error(`  - ${key}`)
      recordFailure('Empty values', empty.length)
      failed = true
    }

    // A translation that drops or renames an interpolation token renders a
    // literal {placeholder} or loses the value entirely.
    const brokenPlaceholders = [...values.keys()]
      .map((key) => {
        if (reference.has(key)) return { key, expected: reference.get(key) }
        const base = pluralBase(key)
        if (base !== null) {
          const category = key.slice(base.length + 1)
          const sibling = pluralReference(reference, base, category)
          if (sibling !== undefined) return { key, expected: sibling }
        }
        return null
      })
      .filter((entry) => entry !== null)
      .filter((entry) => placeholders(entry.expected) !== placeholders(values.get(entry.key)))
      .map((entry) => ({
        key: entry.key,
        expected: placeholders(entry.expected),
        actual: placeholders(values.get(entry.key)),
      }))
      .sort((a, b) => a.key.localeCompare(b.key))
    if (brokenPlaceholders.length > 0) {
      console.error(
        `i18n:check: ${brokenPlaceholders.length} placeholder mismatch(es) in ${code}.json:`
      )
      for (const entry of brokenPlaceholders) {
        console.error(
          `  - ${entry.key}: ${referenceCode} has [${entry.expected}], ${code} has [${entry.actual}]`
        )
      }
      recordFailure('Placeholder mismatches', brokenPlaceholders.length)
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
