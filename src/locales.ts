import de from './shared/locales/de.json'
import en from './shared/locales/en.json'
import es from './shared/locales/es.json'
import fr from './shared/locales/fr.json'
import it from './shared/locales/it.json'
import pt from './shared/locales/pt.json'
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_CODES,
  htmlLang as htmlLangFor,
  intlLocale as intlLocaleFor,
  resolveLanguage,
} from './shared/languages'

/**
 * Catalogs keyed by language code.
 *
 * `en` is the reference catalog: its shape types the rest, and a key that only
 * exists in a translation is legitimate when it is an extra plural form the
 * target language grammar needs. The shipped code list comes from
 * `shared/languages.json`; this file only maps each code to its bundled JSON, so
 * adding a language never means editing this map, only the registry and the new
 * file.
 */
const CATALOGS: Record<string, typeof en> = { de, en, es, fr, it, pt }

export type TranslationCatalog = typeof en
export type TranslationKey = keyof TranslationCatalog

export const translations: Record<string, TranslationCatalog> = Object.fromEntries(
  LANGUAGE_CODES.map((code) => [code, CATALOGS[code]])
) as Record<string, TranslationCatalog>

let currentLang: string = DEFAULT_LANGUAGE

/** Current shipped language code. */
export function getLocale(): string {
  return currentLang
}

/**
 * Switch the active language and declare it on the document.
 * An unknown value falls back to the default language, never to an empty UI.
 */
export function setLocale(lang: string) {
  currentLang = resolveLanguage(lang)
  if (typeof document !== 'undefined') {
    document.documentElement.lang = htmlLangFor(currentLang)
  }
}

function catalogFor(lang: string): TranslationCatalog {
  return translations[resolveLanguage(lang)] || translations[DEFAULT_LANGUAGE]
}

const warnedMissingKeys = new Set<string>();

function missingTranslation(key: string, lang: string): string {
  const cacheKey = `${lang}:${key}`;
  if (import.meta.env?.DEV && !warnedMissingKeys.has(cacheKey)) {
    warnedMissingKeys.add(cacheKey);
    console.warn(`[i18n] Missing translation "${key}" for "${lang}"`);
  }
  return key;
}

/** Untyped lookup, so a key that no catalog defines reads as undefined. */
function lookup(dict: TranslationCatalog, key: string): string | undefined {
  return (dict as Record<string, string | undefined>)[key]
}

function interpolate(text: string, variables?: Record<string, string>): string {
  if (!variables) return text
  let result = text
  Object.entries(variables).forEach(([key, value]) => {
    result = result.replace(new RegExp(`{${key}}`, 'g'), value)
  })
  return result
}

/**
 * Text for a key in the active language.
 *
 * Falls back to the reference catalog and finally to the key itself, so a
 * missing entry renders something recognisable instead of throwing. The
 * `i18n:check` guard is what keeps that fallback from ever being reached.
 */
export function translate(key: TranslationKey, variables?: Record<string, string>): string {
  const dict = catalogFor(currentLang)
  const text = lookup(dict, key) ?? lookup(translations[DEFAULT_LANGUAGE], key) ?? missingTranslation(String(key), currentLang)
  return interpolate(text, variables)
}

/**
 * Text for a key in a specific language, for call sites outside the renderer
 * (the main process), where there is no active UI language to read.
 */
export function translateIn(
  language: string | null | undefined,
  key: TranslationKey,
  variables?: Record<string, string>
): string {
  const dict = catalogFor(resolveLanguage(language))
  const text = lookup(dict, key) ?? lookup(translations[DEFAULT_LANGUAGE], key) ?? missingTranslation(String(key), resolveLanguage(language))
  return interpolate(text, variables)
}

/**
 * Counted text for a `<base>_<category>` family.
 *
 * The category comes from `Intl.PluralRules` for the active language, never from
 * a comparison against 1: a language can select forms English does not have.
 * Falls back to `_other`, then `_one`, then the raw key.
 */
export function translatePlural(
  base: string,
  count: number,
  variables?: Record<string, string>
): string {
  const dict = catalogFor(currentLang)
  const category = new Intl.PluralRules(intlLocaleFor(currentLang)).select(count)
  const text =
    lookup(dict, `${base}_${category}`) ??
    lookup(dict, `${base}_other`) ??
    lookup(dict, `${base}_one`) ??
    missingTranslation(`${base}_${category}`, currentLang)
  return interpolate(text, { count: String(count), ...variables })
}
