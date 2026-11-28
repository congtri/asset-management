import type { Locale } from '../domain/types'
import { vi } from './vi'

export const LOCALE_STORAGE_KEY = 'asset-app.locale'

export function localeFromLanguage(language: string | undefined): Locale {
  return language?.toLowerCase().startsWith('vi') ? 'vi' : 'en'
}

export function translate(
  locale: Locale,
  key: string,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'vi' ? (vi[key] ?? key) : key
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}
