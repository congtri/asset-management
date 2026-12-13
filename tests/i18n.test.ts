import { readFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '../src/i18n/translate'
import { vi as dictionary } from '../src/i18n/vi'

const sourceRoot = fileURLToPath(new URL('../src', import.meta.url))

function sourceFiles(directory: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...sourceFiles(full))
    else if (['.ts', '.tsx'].includes(extname(entry.name))) files.push(full)
  }
  return files
}

function usedKeys(): string[] {
  const keys = new Set<string>()
  const patterns = [/\bt\(\s*'((?:[^'\\]|\\.)*)'/g, /\bt\(\s*"((?:[^"\\]|\\.)*)"/g]
  for (const file of sourceFiles(sourceRoot)) {
    if (file.endsWith(join('i18n', 'vi.ts'))) continue
    const text = readFileSync(file, 'utf8')
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) {
        const key = match[1].replace(/\\'/g, "'").replace(/\\"/g, '"')
        keys.add(key)
      }
    }
  }
  return [...keys].sort()
}

describe('Vietnamese dictionary', () => {
  const keys = usedKeys()

  it('finds translation keys in the source', () => {
    expect(keys.length).toBeGreaterThan(100)
  })

  it('has a Vietnamese string for every literal key', () => {
    const missing = keys.filter((key) => !dictionary[key])
    expect(missing).toEqual([])
  })

  it('has no empty translations', () => {
    const empty = Object.entries(dictionary)
      .filter(([, value]) => value.trim().length === 0)
      .map(([key]) => key)
    expect(empty).toEqual([])
  })

  it('keeps every placeholder used by the English key', () => {
    const broken = keys.filter((key) => {
      const translation = dictionary[key]
      if (!translation) return false
      const placeholders = (value: string) => (value.match(/\{(\w+)\}/g) ?? []).sort()
      return placeholders(key).join() !== placeholders(translation).join()
    })
    expect(broken).toEqual([])
  })
})

describe('translate', () => {
  it('translates to Vietnamese', () => {
    expect(translate('Assets')).toBe('Tài sản')
  })

  it('falls back to the key when a translation is missing', () => {
    expect(translate('A key that does not exist')).toBe('A key that does not exist')
  })

  it('interpolates named parameters', () => {
    expect(translate('Backup saved as {name}', { name: 'x.json' })).toBe(
      'Đã lưu bản sao lưu: x.json',
    )
  })

  it('leaves unknown placeholders untouched', () => {
    expect(translate('Hello {name}', {})).toBe('Hello {name}')
  })

  it('stringifies numeric parameters', () => {
    expect(translate('Updated {count} prices', { count: 3 })).toBe('Đã cập nhật 3 giá')
  })

  it('returns the template unchanged without parameters', () => {
    expect(translate('Updated {count} prices')).toBe('Đã cập nhật {count} giá')
  })
})
