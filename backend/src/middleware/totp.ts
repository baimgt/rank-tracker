import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Encode(buf: Buffer) {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of buf) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(input: string) {
  const clean = input.toUpperCase().replace(/[\s=-]+/g, '')
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch)
    if (idx === -1) throw Error('Secret MFA bukan Base32 yang valid.')
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

export function generateTotpSecret() {
  return base32Encode(randomBytes(20))
}

export function totpUri(
  secret: string,
  email: string,
  issuer = 'RankCast Admin',
) {
  const label = encodeURIComponent(issuer + ':' + email)
  return (
    'otpauth://totp/' +
    label +
    '?secret=' +
    encodeURIComponent(secret.replace(/\s+/g, '').toUpperCase()) +
    '&issuer=' +
    encodeURIComponent(issuer) +
    '&algorithm=SHA1&digits=6&period=30'
  )
}

export function totpCode(secret: string, timeMs = Date.now(), stepSec = 30) {
  const key = base32Decode(secret)
  const counter = Math.floor(timeMs / 1000 / stepSec)
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(counter))
  const digest = createHmac('sha1', key).update(msg).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const bin =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff)
  return String(bin % 1_000_000).padStart(6, '0')
}

export function verifyTotp(
  input: string,
  secret: string,
  timeMs = Date.now(),
  window = 1,
): number | null {
  const code = input.replace(/\s+/g, '')
  if (!/^\d{6}$/.test(code)) return null
  const currentStep = Math.floor(timeMs / 1000 / 30)
  const candidate = Buffer.from(code, 'utf8')
  for (let delta = -window; delta <= window; delta++) {
    const step = currentStep + delta
    if (step < 0) continue
    const expected = Buffer.from(totpCode(secret, step * 30 * 1000), 'utf8')
    if (timingSafeEqual(candidate, expected)) return step
  }
  return null
}
