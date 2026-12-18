export function nowText(): string {
  const d = new Date()
  const pad = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function firstHeaderValue(h: any, names: string[]): string | undefined {
  if (!h) return undefined
  if (typeof h.get === 'function') {
    for (const n of names) {
      const v = h.get(n) ?? h.get(n.toLowerCase()) ?? h.get(n.toUpperCase())
      if (v != null && String(v).trim()) return String(v).trim()
    }
  }
  const getByName = (obj: any, name: string) => {
    if (!obj) return undefined
    const exact = obj[name]
    if (exact != null) return exact
    const lower = obj[name.toLowerCase()]
    if (lower != null) return lower
    const upper = obj[name.toUpperCase()]
    if (upper != null) return upper
    return undefined
  }
  for (const n of names) {
    const v = getByName(h, n)
    if (Array.isArray(v)) {
      const merged = v.map((x) => String(x).trim()).filter(Boolean).join(', ')
      if (merged) return merged
      continue
    }
    if (v != null && String(v).trim()) return String(v).trim()
  }
  return undefined
}

function findTraceparentDeep(input: unknown): string | undefined {
  const visited = new Set<unknown>()
  const stack: unknown[] = [input]
  while (stack.length) {
    const cur = stack.pop()
    if (!cur || typeof cur !== 'object') continue
    if (visited.has(cur)) continue
    visited.add(cur)
    const obj = cur as Record<string, unknown>
    const direct = firstHeaderValue(obj, ['traceparent', 'Traceparent', 'trace-parent'])
    if (direct) return direct
    for (const [k, v] of Object.entries(obj)) {
      if (/traceparent/i.test(k) && v != null && String(v).trim()) {
        return String(v).trim()
      }
      if (v && typeof v === 'object') stack.push(v)
    }
  }
  return undefined
}

function findTraceparentFromText(text: string): string | undefined {
  if (!text) return undefined
  const m = /([0-9a-fA-F]{2}-[0-9a-fA-F]{32}-[0-9a-fA-F]{16}-[0-9a-fA-F]{2})/.exec(text)
  return m ? m[1] : undefined
}

export function extractTraceparent(resp: any): string | undefined {
  const byHeader =
    firstHeaderValue(resp?.headers, ['traceparent']) ||
    firstHeaderValue(resp?.result?.headers, ['traceparent']) ||
    firstHeaderValue(resp?.response?.headers, ['traceparent']) ||
    firstHeaderValue(resp?.raw?.headers, ['traceparent'])
  if (byHeader) return byHeader

  const byDeep = findTraceparentDeep(resp)
  if (byDeep) return byDeep

  const byText = findTraceparentFromText(safePayloadText(resp))
  if (byText) return byText
  return undefined
}

export function traceIdFromTraceparent(traceparent?: string): string | undefined {
  if (!traceparent) return undefined
  const normalized = traceparent.replace(/\s+/g, '')
  const parts = normalized
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  for (const part of parts) {
    const m = /([0-9a-fA-F]{2})-([0-9a-fA-F]{32})-([0-9a-fA-F]{16})-([0-9a-fA-F]{2})/.exec(part)
    if (m) return m[2].toLowerCase()
  }
  return undefined
}

function normalizeTraceId(text?: string): string | undefined {
  if (!text) return undefined
  const pure = String(text).replace(/[^0-9a-fA-F]/g, '')
  if (pure.length === 32) return pure.toLowerCase()
  return undefined
}

export function findTraceIdDeep(input: unknown): string | undefined {
  const visited = new Set<unknown>()
  const stack: unknown[] = [input]
  while (stack.length) {
    const cur = stack.pop()
    if (!cur || typeof cur !== 'object') continue
    if (visited.has(cur)) continue
    visited.add(cur)
    const obj = cur as Record<string, unknown>
    const direct = normalizeTraceId(
      firstHeaderValue(obj, ['traceId', 'trace_id', 'trace-id']),
    )
    if (direct) return direct
    for (const [k, v] of Object.entries(obj)) {
      if (/trace[-_]?id/i.test(k)) {
        const fromKey = normalizeTraceId(String(v))
        if (fromKey) return fromKey
      }
      if (v && typeof v === 'object') stack.push(v)
    }
  }
  return undefined
}

export function safePayloadText(resp: any): string {
  const payload = resp?.result ?? resp?.data ?? resp
  if (payload == null) return ''
  if (typeof payload === 'string') return payload
  try {
    return JSON.stringify(payload, null, 2)
  } catch {
    return String(payload)
  }
}
