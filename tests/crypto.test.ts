import { describe, expect, it } from 'vitest'
import {
  base64ToBytes,
  bytesToBase64,
  checkVerifier,
  createVerifier,
  decryptText,
  deriveKey,
  encryptText,
  randomSalt,
} from '../src/domain/crypto'

const ITERATIONS = 10_000

describe('base64 helpers', () => {
  it('round-trips bytes', () => {
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 254, 255])
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes)
  })

  it('round-trips empty bytes', () => {
    expect(base64ToBytes(bytesToBase64(new Uint8Array()))).toEqual(new Uint8Array())
  })

  it('handles large payloads', () => {
    const bytes = new Uint8Array(70_000)
    for (let index = 0; index < bytes.length; index++) bytes[index] = index % 256
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes)
  })
})

describe('randomSalt', () => {
  it('returns 16 random bytes as base64', () => {
    expect(base64ToBytes(randomSalt())).toHaveLength(16)
  })

  it('produces different salts', () => {
    expect(randomSalt()).not.toBe(randomSalt())
  })
})

describe('encryptText and decryptText', () => {
  it('round-trips text', async () => {
    const key = await deriveKey('correct horse', randomSalt(), ITERATIONS)
    const { iv, ciphertext } = await encryptText(key, 'xin chào')
    await expect(decryptText(key, iv, ciphertext)).resolves.toBe('xin chào')
  })

  it('uses a fresh iv for every message', async () => {
    const key = await deriveKey('correct horse', randomSalt(), ITERATIONS)
    const first = await encryptText(key, 'same')
    const second = await encryptText(key, 'same')
    expect(second.iv).not.toBe(first.iv)
    expect(second.ciphertext).not.toBe(first.ciphertext)
  })

  it('fails to decrypt with another key', async () => {
    const salt = randomSalt()
    const key = await deriveKey('one', salt, ITERATIONS)
    const other = await deriveKey('two', salt, ITERATIONS)
    const { iv, ciphertext } = await encryptText(key, 'secret')
    await expect(decryptText(other, iv, ciphertext)).rejects.toThrow()
  })

  it('fails when the ciphertext is tampered with', async () => {
    const key = await deriveKey('one', randomSalt(), ITERATIONS)
    const { iv, ciphertext } = await encryptText(key, 'secret')
    const tampered = bytesToBase64(base64ToBytes(ciphertext).slice(0, -1))
    await expect(decryptText(key, iv, tampered)).rejects.toThrow()
  })
})

describe('verifier', () => {
  it('accepts the key that created it', async () => {
    const key = await deriveKey('password', randomSalt(), ITERATIONS)
    const verifier = await createVerifier(key)
    await expect(checkVerifier(key, verifier)).resolves.toBe(true)
  })

  it('rejects another key', async () => {
    const salt = randomSalt()
    const key = await deriveKey('password', salt, ITERATIONS)
    const other = await deriveKey('other', salt, ITERATIONS)
    const verifier = await createVerifier(key)
    await expect(checkVerifier(other, verifier)).resolves.toBe(false)
  })

  it('rejects malformed verifiers', async () => {
    const key = await deriveKey('password', randomSalt(), ITERATIONS)
    await expect(checkVerifier(key, '')).resolves.toBe(false)
    await expect(checkVerifier(key, 'no-dot')).resolves.toBe(false)
    await expect(checkVerifier(key, 'a.b')).resolves.toBe(false)
  })

  it('derives the same key from the same password and salt', async () => {
    const salt = randomSalt()
    const key = await deriveKey('password', salt, ITERATIONS)
    const again = await deriveKey('password', salt, ITERATIONS)
    const verifier = await createVerifier(key)
    await expect(checkVerifier(again, verifier)).resolves.toBe(true)
  })
})
