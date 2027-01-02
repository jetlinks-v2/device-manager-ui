import { clientToolOutput, clientToolResult } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import { resolveDomainAgentMessage } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import i18n from '@jetlinks-web-core/locales'
import { parseDeviceTypeValue } from '../utils/deviceType'
import { IOT_DEVICE_STATES } from './deviceAnalysis/constants'
import { pageCoverage, sourceCount } from './devicePage'

interface DeviceRow {
  id?: string
  state?: { value?: string; text?: string }
  deviceType?: { value?: string; text?: string }
}

// Only the producer knows which dictionary values and columns represent the device list.
// Retain the original dictionaries, object reference and navigation for their existing consumers.
const deviceColumns = [
  { name: 'name', role: 'label', key: 'IotDeviceList.table.device' },
  { name: 'id', role: 'identifier', key: 'IotDeviceDetail.detail.deviceId' },
  { name: 'stateText', role: 'state', key: 'IotGeneralAgent.columns.storedState' },
  { name: 'productName', role: 'label', key: 'IotDeviceList.table.productName' },
  { name: 'deviceTypeText', role: 'label', key: 'IotDeviceList.table.deviceType' },
] as const

export const deviceRecordSet = <T>(select: (result: T) => DeviceRow[]) => clientToolOutput.recordSet<T>({
  name: 'device-records',
  shape: 'tabular.records',
  resolveLabel: (_result, _value, _fields, locale) => i18n.global.t('UnifiedDeviceList.title', {}, { locale }),
  recordPath: '$',
  fields: deviceColumns.map(({ name, role, key }) => ({
    name, type: 'string', role, label: resolveDomainAgentMessage(key),
  })),
  fieldLabels: (field, locale) => {
    const column = deviceColumns.find(item => item.name === field.name)
    return column ? { label: i18n.global.t(column.key, {}, { locale }) } : undefined
  },
  select,
})

export const withDeviceDisplayValues = <T extends DeviceRow>(row: T, locale?: string) => {
  const code = row.state?.value
  const stateText = IOT_DEVICE_STATES.some(value => value === code)
    ? i18n.global.t(`IotDeviceDetail.connection.status.${code}`, {}, { locale })
    : row.state?.text
  const type = parseDeviceTypeValue(row.deviceType?.value)
  const deviceTypeText = type ? i18n.global.t(`IotDeviceList.deviceType.${type}`, {}, { locale }) : row.deviceType?.text
  return {
    ...row,
    ...(stateText ? { stateText } : {}),
    ...(deviceTypeText ? { deviceTypeText } : {}),
  }
}

interface SearchItem {
  id: string
  detailRoute?: unknown
  detailLink?: string
  markdownLink?: string
}

// Both search providers build the route, URI and Markdown link from the same authorized target.
// Keep structured navigation on reusable records and one usable link on model-visible candidates.
const summarizeItem = (item: SearchItem) => {
  const { detailRoute, detailLink, ...facts } = item
  return detailRoute && detailLink && item.markdownLink?.endsWith(`](${detailLink})`) ? facts : item
}

// Both endpoints accept the same paging envelopes. A row count alone cannot prove the match count.
export const resolveSearchPage = (response: unknown) => {
  const envelope = (response ?? {}) as Record<string, unknown>
  const result = Array.isArray(envelope.data) || Array.isArray(envelope.records)
    ? envelope : envelope.result ?? envelope.data ?? envelope
  const page = result as Record<string, unknown>
  const list = Array.isArray(result) ? result : page.data ?? page.records ?? page.result
  if (envelope.success === false || !Array.isArray(list) || Number(envelope.status) >= 400) {
    throw Object.assign(new Error(String(envelope.message || 'Invalid search page')), { status: envelope.status })
  }
  const total = sourceCount(page.total ?? page.count ?? envelope.total ?? envelope.count)
  return { list, total: total !== undefined && total >= list.length ? total : undefined }
}

interface DeviceSearchPage {
  ok: boolean
  error?: string
  items?: SearchItem[]
  total?: number
  pageIndex?: number
  pageSize?: number
  summary?: string
  needsOrganizationSelection?: boolean
}

/** Preserve search guidance while keeping a page, a full population and pending selection distinct. */
export const adaptDeviceSearchPage = <T extends DeviceSearchPage>(page: T) => {
  if (!page.ok) return clientToolResult.failure({
    code: 'DEVICE_SEARCH_FORBIDDEN', message: page.error || 'Device search unavailable',
    failureDisposition: 'permission/user', retryable: false,
  })
  const { items = [], summary: description, total, ...metadata } = page
  if (page.needsOrganizationSelection) {
    return clientToolResult.partial(page, {
      status: 'needs-selection', summary: { ...metadata, description, items },
      requestSatisfied: false, exhaustive: false, displayTruncated: false, supportsAbsenceClaim: false,
    })
  }
  const coverage = pageCoverage({ data: items, total }, page.pageIndex ?? 0, page.pageSize ?? Math.max(1, items.length))
  const facts = 'facts' in coverage ? coverage.facts : undefined
  const options = {
    // A fulfilled page may be replaced by a resource reference. Retain its readable candidates
    // separately, keeping the original dictionaries and authorized navigation on the typed rows.
    summary: {
      ...metadata, description, total, ...facts,
      items: coverage.requestSatisfied ? items.map(summarizeItem) : items,
      ...(coverage.nextPage !== undefined ? { nextPage: coverage.nextPage } : {}),
    },
    cardinality: coverage.cardinality,
    facts,
    requestSatisfied: coverage.requestSatisfied,
    exhaustive: coverage.exhaustive,
    displayTruncated: 'displayTruncated' in coverage && coverage.displayTruncated,
    supportsAbsenceClaim: coverage.supportsAbsenceClaim,
  }
  if (!coverage.requestSatisfied) return clientToolResult.partial(page, options)
  return clientToolResult.success(page, { ...options, status: total === 0 ? 'empty' : 'ok' })
}
