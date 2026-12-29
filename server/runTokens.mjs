import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const RUN_TOKEN_TTL_MS = 12 * 60 * 60 * 1000

export function createRunToken(episode, secret, now = Date.now(), startScore = 0) {
  const payload = Buffer.from(
    JSON.stringify({
      episode,
      issued: now,
      startScore,
      nonce: randomBytes(12).toString('base64url'),
    }),
  ).toString('base64url')
  const signature = createHmac('sha256', secret).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

export function verifyRunToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  const [payload, signature] = parts
  const expected = createHmac('sha256', secret).update(payload).digest('base64url')
  const actualBytes = Buffer.from(signature)
  const expectedBytes = Buffer.from(expected)
  if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) {
    return null
  }
  let data
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  if (
    !data ||
    !Number.isInteger(data.episode) ||
    data.episode < 0 ||
    typeof data.issued !== 'number' ||
    !Number.isFinite(data.issued) ||
    !Number.isInteger(data.startScore) ||
    data.startScore < 0 ||
    typeof data.nonce !== 'string'
  ) {
    return null
  }
  if (!data.nonce || data.issued > now + 60000 || now - data.issued > RUN_TOKEN_TTL_MS) return null
  return data
}
