export const DEFAULT_ITERATIONS = 310_000

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

export function randomSalt(): string {
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  return bytesToBase64(salt)
}

export async function deriveKey(
  password: string,
  salt: string,
  iterations: number = DEFAULT_ITERATIONS,
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: base64ToBytes(salt),
      iterations,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export interface CipherText {
  iv: string
  ciphertext: string
}

export async function encryptText(key: CryptoKey, text: string): Promise<CipherText> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(text),
  )
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  }
}

export async function decryptText(
  key: CryptoKey,
  iv: string,
  ciphertext: string,
): Promise<string> {
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(iv) },
    key,
    base64ToBytes(ciphertext),
  )
  return decoder.decode(decrypted)
}

const VERIFIER_TEXT = 'asset-ledger-ok'

export async function createVerifier(key: CryptoKey): Promise<string> {
  const { iv, ciphertext } = await encryptText(key, VERIFIER_TEXT)
  return `${iv}.${ciphertext}`
}

export async function checkVerifier(key: CryptoKey, verifier: string): Promise<boolean> {
  const [iv, ciphertext] = verifier.split('.')
  if (!iv || !ciphertext) return false
  try {
    return (await decryptText(key, iv, ciphertext)) === VERIFIER_TEXT
  } catch {
    return false
  }
}
