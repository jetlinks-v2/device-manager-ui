import type { ProtocolTypeId } from './protocolTypes'

export type ProtocolTypeTone = 'neutral' | 'warning' | 'info'

export interface ProtocolPackageDisplay {
  text: string
  title: string
}

/** 列表行与表单共用的协议类型归一化：兼容 string / 数组 / { value } */
export function normalizeProtocolType(raw: unknown): string | undefined {
  if (raw == null || raw === '') return undefined
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    return trimmed || undefined
  }
  if (Array.isArray(raw) && raw.length) {
    const first = raw[0] as any
    if (typeof first === 'string') return first.trim() || undefined
    if (first?.value != null) return String(first.value).trim() || undefined
    return undefined
  }
  if (typeof raw === 'object' && (raw as any)?.value != null) {
    const value = String((raw as any).value).trim()
    return value || undefined
  }
  const text = String(raw).trim()
  return text || undefined
}

export function getProtocolTypeTone(type: string | undefined): ProtocolTypeTone {
  const normalized = type?.trim().toLowerCase() as ProtocolTypeId | undefined
  if (normalized === 'marketplace') return 'info'
  if (normalized === 'local') return 'warning'
  return 'neutral'
}

/** 去除文件地址中的敏感查询参数（如 accessKey），避免列表单元格明文暴露凭证 */
export function sanitizeProtocolLocation(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const queryIndex = trimmed.indexOf('?')
  if (queryIndex < 0) return trimmed
  const base = trimmed.slice(0, queryIndex)
  const search = trimmed.slice(queryIndex + 1)
  const kept = search
    .split('&')
    .filter((pair) => pair && !/^accesskey=/i.test(pair))
  return kept.length ? `${base}?${kept.join('&')}` : base
}

/** 提取独立「包名称 / 路径」列的展示文本与完整提示 */
export function getProtocolPackageDisplay(record: Record<string, any> | null | undefined): ProtocolPackageDisplay {
  const cfg = record?.configuration
  if (!cfg || typeof cfg !== 'object') {
    return { text: '', title: '' }
  }
  const type = normalizeProtocolType(record?.type)?.toLowerCase()
  const pkgName = typeof cfg.pkgName === 'string' ? cfg.pkgName.trim() : ''
  const fileName = typeof cfg.fileName === 'string' ? cfg.fileName.trim() : ''
  const cleanLocation = sanitizeProtocolLocation(cfg.location)

  if (type === 'marketplace') {
    const text = pkgName || cleanLocation
    return { text, title: text }
  }

  if (type === 'jar') {
    const text = fileName || cleanLocation
    return { text, title: cleanLocation || text }
  }

  return { text: cleanLocation || pkgName || fileName, title: cleanLocation || pkgName || fileName }
}

/** 提取独立「版本号」列的展示文本 */
export function getProtocolVersionDisplay(record: Record<string, any> | null | undefined): string {
  const cfg = record?.configuration
  if (!cfg || typeof cfg !== 'object') return ''
  const raw = cfg.pkgVersion ?? cfg.version
  return typeof raw === 'string' ? raw.trim() : raw != null && raw !== '' ? String(raw) : ''
}

/** 统一业务响应判真：避免 HTTP 200 且 success: false 被误判为成功 */
export function isProtocolResponseSuccess(response: any): boolean {
  if (!response || typeof response !== 'object') return false
  if (response.success === false) return false
  return response.success === true || response.status === 200
}

/** 合并协议 configuration，避免编辑提交时丢失表单未展示的后端扩展字段 */
export function mergeProtocolConfiguration(
  existing: Record<string, any> | undefined,
  patch: Record<string, any> | undefined,
): Record<string, any> {
  return {
    ...(existing && typeof existing === 'object' ? existing : {}),
    ...(patch && typeof patch === 'object' ? patch : {}),
  }
}
