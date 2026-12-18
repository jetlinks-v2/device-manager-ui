import { parseLosslessJson, stringifyLosslessJson } from '@jetlinks-web-core/utils/json'
import type { AiClientToolOutputField } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import { resolveDomainAgentMessage } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'

// Pages retain the nested dictionary. The reusable stream continues to carry its raw code.
const logTime: AiClientToolOutputField = {
  name: 'timestamp', type: 'timestamp', role: 'temporal_dimension', axis: 'time', encoding: 'epoch-millis', format: 'datetime',
}

export const logFields: AiClientToolOutputField[] = [
  { name: 'id', type: 'string', role: 'identifier' },
  logTime,
  { name: 'type', type: 'string', role: 'state' },
  { name: 'messageId', type: 'string', role: 'identifier' },
  { name: 'content', type: 'string', role: 'label' },
]

export const logPageOutput = {
  name: 'log-records', type: 'structured-data', shape: 'log.records',
  audience: 'model-evidence', mediaType: 'application/json', recordPath: '$',
  get fields(): AiClientToolOutputField[] {
    return [
      { ...logTime, label: resolveDomainAgentMessage('IotDeviceDetail.logs.column.time') },
      { name: 'typeText', type: 'string', role: 'state', label: resolveDomainAgentMessage('IotDeviceDetail.logs.column.type') },
    ]
  },
} as const

export const logSourceOutput = {
  name: 'log-source', type: 'structured-data', shape: 'log.records',
  audience: 'reusable-source', mediaType: 'application/x-ndjson', recordPath: '$', fields: logFields,
} as const

const secret = 'access[_-]?token|token|authorization|auth|signature|credential|password'
const sensitiveKey = new RegExp('^(?:' + secret + ')$', 'i')
const potentialSecret = new RegExp(secret + '|Bearer\\s|\\\\u', 'i')
const assignment = new RegExp('(["\\x27]?\\b(?:' + secret + ')["\\x27]?\\s*[=:]\\s*)[^\\r\\n,;&]*', 'gi')

const maskText = (text: string): string => {
  if (!potentialSecret.test(text)) return text
  const start = text.search(/[[{]/)
  if (start >= 0) {
    try {
      // Project JSON embedded in log lines and string-valued fields without rounding numbers.
      return maskText(text.slice(0, start)) + redactLogContent(parseLosslessJson(text.slice(start)))
    } catch {
      // Do not expose a possibly truncated nested credential.
      return '***'
    }
  }
  return text.replace(assignment, '$1***').replace(/\bBearer\s+[^\s,;&]+/gi, 'Bearer ***')
}

export const redactLogContent = (content: unknown): string => {
  if (typeof content === 'string') return maskText(content)
  return stringifyLosslessJson(content, (key, item) =>
    sensitiveKey.test(key) ? '***' : typeof item === 'string' ? maskText(item) : item) ?? ''
}

const incompletePage = () => new Error(resolveDomainAgentMessage('IotDeviceDetailAgent.errors.incompleteLogRecords'))

/** A missing or malformed count cannot establish either absence or coverage. */
export const logPageTotal = (value: unknown): number => {
  const total = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0) throw incompletePage()
  return total
}

type LogRow = Record<string, any>

export const readLogPreviewPage = (value: unknown) => {
  const response = value as LogRow
  const page = response?.total != null || response?.count != null || Array.isArray(response?.data)
    ? response : response?.result ?? response?.data ?? response
  const data: LogRow[] = Array.isArray(page) ? page : page?.data ?? page?.records ?? page?.result
  const count = page?.total ?? page?.count
  const total = count == null ? undefined : logPageTotal(count)
  if (!Array.isArray(data) || (total !== undefined && data.length > total)) throw incompletePage()
  return { data, total }
}

export const readLogPage = (value: unknown) => {
  const { data, total } = readLogPreviewPage(value)
  if (total === undefined) throw incompletePage()
  return { data, total }
}

/** Validate each contiguous page against the first total before any row is handed to a writer. */
export const createLogPageReader = (fetch: (index: number, size: number) => Promise<unknown>) => {
  const seen = new Set<string>()
  let expected: number | undefined
  return async (index: number, size: number) => {
    const { data, total } = readLogPage(await fetch(index, size))
    expected ??= total
    if (total !== expected || data.length !== Math.min(size, total - seen.size)) {
      throw incompletePage()
    }
    for (const row of data) {
      const id = String(row?.id ?? '').trim()
      if (!id || seen.has(id)) throw incompletePage()
      seen.add(id)
    }
    return { data, total }
  }
}

export const deviceLogRecord = (row: LogRow) => {
  const type = row.type ?? row.messageType
  const value = type?.value ?? type?.id ?? type?.key ?? type?.text ?? type?.name ?? type
  return {
    id: row.id,
    timestamp: row.timestamp ?? row.createTime,
    type: { value, text: type?.text ?? type?.name ?? type?.label ?? value },
    messageId: row.messageId,
    content: redactLogContent(row.content ?? row.message ?? ''),
  }
}

export const legacyDeviceLogRecord = (row: LogRow) => {
  const record = deviceLogRecord(row)
  const value = 'content' in row ? row.content : row.message
  return value == null || typeof value === 'boolean' || typeof value === 'number'
    ? { ...record, content: value } : record
}

export const logPreview = (row: ReturnType<typeof legacyDeviceLogRecord>, maxLength: number) => ({
  ...row,
  content: typeof row.content === 'string' && row.content.length > maxLength ? row.content.slice(0, maxLength) + '...' : row.content,
})
