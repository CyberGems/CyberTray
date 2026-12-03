#!/usr/bin/env node
/**
 * Installer guard: keep `installerLanguages`, the NSIS script and the built
 * installer aligned with the UI registry.
 *
 * electron-builder compiles the installer with every configured language loaded
 * and always passes `-WX` to makensis. A `LangString` that is missing for one of
 * those language table IDs is only a warning there, so makensis turns it into an
 * abort: the build fails late, after packaging. This check catches it up front.
 *
 * It verifies:
 *  - every configured code is a shipped UI language electron-builder can name
 *  - the LCID each code resolves to
 *  - every `$(inst*)` message referenced by electron/installer.nsh is defined
 *  - each message covers exactly the LCIDs derived from `installerLanguages`
 *  - no LangString exists for a language the installer does not load
 *  - when a build is present, the language tables electron-builder actually
 *    loaded, read from release/builder-debug.yml
 *
 * Usage: npm run installer:check
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

function electronBuilderLanguages() {
  try {
    return require('app-builder-lib/out/util/langs')
  } catch (error) {
    console.error('installer:check needs app-builder-lib installed (npm install)')
    throw error
  }
}

/**
 * Resolve configured codes into the LCIDs the installer loads.
 * `langs` is electron-builder's module, injected so tests can use real tables.
 */
export function resolveLanguages(configured, shippedCodes, langs) {
  const problems = []
  const resolved = new Map()
  const shipped = new Set(shippedCodes)
  for (const code of configured) {
    if (!shipped.has(code)) {
      problems.push(
        `installerLanguages: "${code}" is not a shipped UI language (${shippedCodes.join(', ')})`
      )
      continue
    }
    // Codes may arrive regional ("pt-BR"); electron-builder normalizes them.
    const withRegion = langs.toLangWithRegion(String(code).replace('-', '_'))
    const lcid = langs.lcid[withRegion]
    if (lcid == null) {
      problems.push(`installerLanguages: electron-builder has no LCID for "${code}" (${withRegion})`)
      continue
    }
    resolved.set(code, { lcid: String(lcid), withRegion })
  }
  return { problems, resolved }
}

/**
 * Cross-check the `$(inst*)` messages and LangString entries in an NSIS script.
 *
 * The assisted wizard is already localized for each `installerLanguages` entry,
 * so custom LangStrings are only needed once `installer.nsh` adds a page or a
 * control of its own. A script with no `$(inst*)` reference is therefore a valid
 * state, not a failure.
 */
export function checkScript(nsh, expectedLcids) {
  const problems = []

  const referenced = new Set([...nsh.matchAll(/\$\((inst[A-Za-z0-9_]+)\)/g)].map((m) => m[1]))

  const defined = new Map()
  for (const match of nsh.matchAll(/^\s*LangString\s+(inst[A-Za-z0-9_]+)\s+(\d+)\s/gm)) {
    const [, name, lcid] = match
    if (!defined.has(name)) defined.set(name, new Set())
    defined.get(name).add(lcid)
  }

  for (const name of referenced) {
    const lcids = defined.get(name)
    if (!lcids) {
      problems.push(`electron/installer.nsh: ${name} is referenced but never defined`)
      continue
    }
    for (const [lcid, withRegion] of expectedLcids) {
      if (!lcids.has(lcid)) {
        problems.push(`electron/installer.nsh: ${name} has no ${withRegion} translation (LCID ${lcid})`)
      }
    }
    for (const lcid of lcids) {
      if (!expectedLcids.has(lcid)) {
        problems.push(
          `electron/installer.nsh: ${name} defines LCID ${lcid}, which installerLanguages does not load`
        )
      }
    }
  }

  for (const name of defined.keys()) {
    if (!referenced.has(name)) {
      problems.push(`electron/installer.nsh: ${name} is defined but never referenced`)
      continue
    }
    const pattern = new RegExp(`^\\s*LangString\\s+${name}\\s+(\\d+)\\s`, 'gm')
    const seen = new Set()
    for (const match of nsh.matchAll(pattern)) {
      if (seen.has(match[1])) {
        problems.push(`electron/installer.nsh: ${name} is defined twice for LCID ${match[1]}`)
      }
      seen.add(match[1])
    }
  }

  return problems
}

/** Full analysis over in-memory inputs; used by the CLI and the tests. */
export function analyze({ configured, shippedCodes, nsh, langs }) {
  const { problems, resolved } = resolveLanguages(configured, shippedCodes, langs)
  const expectedLcids = new Map([...resolved.values()].map((entry) => [entry.lcid, entry.withRegion]))
  return { problems: problems.concat(checkScript(nsh, expectedLcids)), resolved, expectedLcids }
}

function readPackage() {
  return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
}

/**
 * Language tables the last NSIS build actually loaded, read from the script
 * electron-builder records in `builder-debug.yml`. Absent build, absent section
 * or an unreadable file just means there is nothing to compare yet.
 */
export function builtLanguageTables(debugYml) {
  if (!debugYml) return null
  const tables = [...debugYml.matchAll(/^\s*!insertmacro\s+MUI_LANGUAGE\s+"([^"]+)"/gm)].map(
    (match) => match[1]
  )
  return tables.length ? tables : null
}

function main() {
  const registry = JSON.parse(
    fs.readFileSync(path.join(root, 'src', 'shared', 'languages.json'), 'utf8')
  )
  const configured = readPackage().build?.nsis?.installerLanguages
  if (!Array.isArray(configured) || configured.length === 0) {
    console.error('installer:check failed: package.json build.nsis.installerLanguages is missing')
    process.exitCode = 1
    return
  }
  // The languages are compiled in either way, but without the selector the
  // wizard silently takes the Windows language and the user never gets to pick
  // one. electron-builder defaults it to off, so losing this line is silent.
  if (readPackage().build?.nsis?.displayLanguageSelector !== true) {
    console.error(
      'installer:check failed: package.json build.nsis.displayLanguageSelector must be true, or the shipped languages are never offered'
    )
    process.exitCode = 1
    return
  }

  const { problems, resolved, expectedLcids } = analyze({
    configured,
    shippedCodes: registry.languages.map((language) => language.code),
    nsh: fs.readFileSync(path.join(root, 'electron', 'installer.nsh'), 'utf8'),
    langs: electronBuilderLanguages(),
  })

  const summary = []
  const debugPath = path.join(root, 'release', 'builder-debug.yml')
  const builtTables = fs.existsSync(debugPath)
    ? builtLanguageTables(fs.readFileSync(debugPath, 'utf8'))
    : null
  if (builtTables) {
    const expectedTables = registry.languages
      .map((language) => language.nsisLanguage)
      .filter((name) => configured.some((code) => registry.languages.find((l) => l.code === code)?.nsisLanguage === name))
    const missing = expectedTables.filter((name) => !builtTables.includes(name))
    const extra = builtTables.filter((name) => !expectedTables.includes(name))
    if (missing.length || extra.length) {
      if (missing.length) problems.push(`built installer does not load: ${missing.join(', ')}`)
      if (extra.length) problems.push(`built installer loads unregistered tables: ${extra.join(', ')}`)
    } else {
      summary.push(`count: ${builtTables.length} (${builtTables.join(', ')})`)
    }
  }

  if (problems.length) {
    console.error(`installer:check failed with ${problems.length} problem(s):`)
    for (const problem of problems) console.error(`  - ${problem}`)
    process.exitCode = 1
    return
  }

  const described = [...expectedLcids.entries()]
    .map(([lcid, withRegion]) => `${withRegion} (${lcid})`)
    .join(', ')
  console.log(`installer:check passed (${resolved.size} languages: ${described})`)
  for (const line of summary) console.log(`installer:check: builder-debug.yml language tables ${line}`)
  if (!builtTables) {
    console.log('installer:check: no NSIS build found, so only the configuration was verified')
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
