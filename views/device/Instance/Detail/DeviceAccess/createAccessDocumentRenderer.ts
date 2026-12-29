import dayjs from 'dayjs'

export function createAccessDocumentRenderer() {
  function getByPath(source: Record<string, unknown> | undefined, path: string): unknown {
    if (!source || !path) return undefined
    const segments = path
      .split('.')
      .map((s) => s.trim())
      .filter(Boolean)
    if (!segments.length) return undefined
    let cur: unknown = source
    for (const key of segments) {
      if (cur == null || typeof cur !== 'object' || !(key in cur)) {
        return undefined
      }
      cur = (cur as Record<string, unknown>)[key]
    }
    return cur
  }
  function splitByPipe(input: string): string[] {
    const out: string[] = []
    let buf = ''
    let quote: '"' | "'" | null = null
    let depth = 0
    for (let i = 0; i < input.length; i++) {
      const ch = input[i]
      if (quote) {
        buf += ch
        if (ch === quote && input[i - 1] !== '\\') quote = null
        continue
      }
      if (ch === '"' || ch === "'") {
        quote = ch as '"' | "'"
        buf += ch
        continue
      }
      if (ch === '(') {
        depth += 1
        buf += ch
        continue
      }
      if (ch === ')') {
        depth = Math.max(0, depth - 1)
        buf += ch
        continue
      }
      if (ch === '|' && depth === 0) {
        out.push(buf.trim())
        buf = ''
        continue
      }
      buf += ch
    }
    out.push(buf.trim())
    return out.filter(Boolean)
  }
  function splitArgs(input: string): string[] {
    const out: string[] = []
    let buf = ''
    let quote: '"' | "'" | null = null
    for (let i = 0; i < input.length; i++) {
      const ch = input[i]
      if (quote) {
        buf += ch
        if (ch === quote && input[i - 1] !== '\\') quote = null
        continue
      }
      if (ch === '"' || ch === "'") {
        quote = ch as '"' | "'"
        buf += ch
        continue
      }
      if (ch === ',') {
        out.push(buf.trim())
        buf = ''
        continue
      }
      buf += ch
    }
    if (buf.trim()) out.push(buf.trim())
    return out
  }
  function parseLiteral(input: string): unknown {
    const text = String(input || '').trim()
    if (!text) return ''
    if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
      return text.slice(1, -1).replace(/\\n/g, '\n').replace(/\\t/g, '\t')
    }
    if (text === 'true') return true
    if (text === 'false') return false
    if (text === 'null') return null
    const n = Number(text)
    if (!Number.isNaN(n) && /^-?\d+(\.\d+)?$/.test(text)) return n
    return text
  }
  function formatBytes(value: unknown, digits = 2): string {
    const num = Number(value)
    if (!Number.isFinite(num)) return ''
    if (num < 1024) return `${Math.round(num)} B`
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(digits)} KB`
    if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(digits)} MB`
    return `${(num / (1024 * 1024 * 1024)).toFixed(digits)} GB`
  }
  function applyFilter(name: string, value: unknown, args: unknown[]): unknown {
    switch (name) {
      case 'date': {
        if (value == null || value === '') return ''
        const fmt = String(args[0] ?? 'YYYY-MM-DD HH:mm:ss')
        const d = dayjs(
          typeof value === 'number' || typeof value === 'string' || value instanceof Date ? value : String(value),
        )
        return d.isValid() ? d.format(fmt) : ''
      }
      case 'bytes': {
        const digits = Number(args[0] ?? 2)
        return formatBytes(value, Number.isFinite(digits) ? digits : 2)
      }
      case 'json': {
        const space = Number(args[0] ?? 2)
        try {
          return JSON.stringify(value, null, Number.isFinite(space) ? space : 2)
        } catch {
          return ''
        }
      }
      case 'upper':
        return value == null ? '' : String(value).toUpperCase()
      case 'lower':
        return value == null ? '' : String(value).toLowerCase()
      default:
        return value
    }
  }
  function toTemplateText(value: unknown): string {
    if (value === undefined || value === null) return ''
    if (typeof value === 'object') {
      try {
        return JSON.stringify(value)
      } catch {
        return ''
      }
    }
    return String(value)
  }
  function resolveTemplateExpr(expr: string, context: Record<string, unknown>, missing: Set<string>): string {
    const parts = splitByPipe(expr)
    const base = parts[0] || ''
    const idx = base.indexOf('?:')
    const path = (idx >= 0 ? base.slice(0, idx) : base).trim()
    const defaultText = idx >= 0 ? base.slice(idx + 2).trim() : ''

    let value = getByPath(context, path)
    if (value === undefined || value === null || value === '') {
      if (defaultText) {
        value = parseLiteral(defaultText)
      } else {
        missing.add(path)
        value = ''
      }
    }

    for (let i = 1; i < parts.length; i++) {
      const token = parts[i]
      const m = /^([a-zA-Z_][\w-]*)(?:\((.*)\))?$/.exec(token)
      if (!m) continue
      const filterName = m[1]
      const argText = (m[2] || '').trim()
      const args = argText ? splitArgs(argText).map(parseLiteral) : []
      value = applyFilter(filterName, value, args)
    }
    return toTemplateText(value)
  }
  function renderDocumentWithBuiltins(
    doc: string | undefined,
    source: {
      device: unknown
      access: unknown
      config: unknown
      principals: {
        identity?: { type?: string; identifier?: string }
        credential?: { type?: string; content?: { token?: string; username?: string; password?: string } }
      }[]
    },
  ): string {
    if (!doc) return ''
    const firstPrincipal = source.principals[0] || {}
    const principal = {
      ...firstPrincipal,
      identityType: firstPrincipal?.identity?.type,
      identifier: firstPrincipal?.identity?.identifier,
      credentialType: firstPrincipal?.credential?.type,
      token: firstPrincipal?.credential?.content?.token,
      username: firstPrincipal?.credential?.content?.username,
      password: firstPrincipal?.credential?.content?.password,
    }
    const context = {
      device: source.device || {},
      access: source.access || {},
      config: source.config || {},
      principal,
      principals: source.principals || [],
    }
    const missing = new Set<string>()
    const rendered = doc.replace(/\$\{([^}]+)\}/g, (_, rawExpr: string) => {
      const expr = String(rawExpr || '').trim()
      if (!expr) return ''
      return resolveTemplateExpr(expr, context, missing)
    })
    if (import.meta.env?.DEV && missing.size) {
      console.warn('[InstanceAccessGuide] missing markdown template vars:', [...missing])
    }
    return rendered
  }
  return {
    getByPath,
    splitByPipe,
    splitArgs,
    parseLiteral,
    formatBytes,
    applyFilter,
    toTemplateText,
    resolveTemplateExpr,
    renderDocumentWithBuiltins,
  }
}
