import { vi } from './vi'

/** The app is Vietnamese only. */
export const LOCALE = 'vi' as const

export function translate(
  key: string,
  params?: Record<string, string | number>,
): string {
  const template = vi[key] ?? key
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}
