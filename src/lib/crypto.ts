// Simple E2E using Web Crypto

export async function generateKeys() {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['encrypt', 'decrypt']
  )
  const pub = await crypto.subtle.exportKey('spki', pair.publicKey)
  const priv = await crypto.subtle.exportKey('pkcs8', pair.privateKey)
  return {
    publicKey: btoa(String.fromCharCode(...new Uint8Array(pub))),
    privateKey: btoa(String.fromCharCode(...new Uint8Array(priv)))
  }
}

export async function importPublicKey(b64: string) {
  const trimmed = b64?.trim()
  if (!trimmed) throw new Error('Missing public key')
  let raw: Uint8Array
  try {
    raw = Uint8Array.from(atob(trimmed), c => c.charCodeAt(0))
  } catch {
    throw new Error('Invalid public key')
  }
  try {
    return await crypto.subtle.importKey('spki', raw.buffer as ArrayBuffer, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
  } catch {
    throw new Error('Invalid public key')
  }
}

export async function importPrivateKey(b64: string) {
  const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
  return crypto.subtle.importKey('pkcs8', raw.buffer as ArrayBuffer, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt'])
}

export async function encrypt(text: string, publicKeyB64: string) {
  const key = await importPublicKey(publicKeyB64)
  const encoded = new TextEncoder().encode(text)
  const encrypted = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, key, encoded)
  return btoa(String.fromCharCode(...new Uint8Array(encrypted)))
}

const PACKED = 'camly:v2:'

export async function encryptForBoth(text: string, recipientPublicKey: string, senderPublicKey: string) {
  const forRecipient = await encrypt(text, recipientPublicKey)
  const forSender = await encrypt(text, senderPublicKey)
  return `${PACKED}${forRecipient}:${forSender}`
}

export function ciphertextFor(content: string, mine: boolean) {
  if (!content.startsWith(PACKED)) return content
  const rest = content.slice(PACKED.length)
  const split = rest.indexOf(':')
  if (split < 0) return content
  return mine ? rest.slice(split + 1) : rest.slice(0, split)
}

export async function decrypt(b64: string, privateKeyB64: string) {
  try {
    const key = await importPrivateKey(privateKeyB64)
    const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
    const decrypted = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, key, raw)
    return new TextDecoder().decode(decrypted)
  } catch {
    return ''
  }
}

export function getPrivateKey() {
  return localStorage.getItem('camly_private_key')
}

export function savePrivateKey(key: string) {
  localStorage.setItem('camly_private_key', key)
}


export async function encryptMedia(file: File, publicKeyB64: string): Promise<string> {
  const buf = await file.arrayBuffer()
  const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)))
  return encrypt(b64, publicKeyB64)
}

export async function decryptMedia(encrypted: string, privateKeyB64: string): Promise<string> {
  const b64 = await decrypt(encrypted, privateKeyB64)
  if (b64 === '[encrypted]') return ''
  return b64
}
