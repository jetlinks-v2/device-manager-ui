import { clientToolOutput, clientToolResult } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import { createDomainAgentRecordSetCardinality, resolveDomainAgentMessage } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { IOT_DEVICE_STATES } from './deviceAnalysis/constants'

interface DeviceRow {
  id?: string
  state?: { value?: string; text?: string }
  deviceType?: { text?: string }
}

// Only the producer knows which dictionary values and columns represent the device list.
// Retain the original dictionaries, object reference and navigation for their existing consumers.
export const deviceRecordSet = <T>(select: (result: T) => DeviceRow[]) => clientToolOutput.recordSet<T>({
  name: 'device-records',
  shape: 'tabular.records',
  recordPath: '$',
  fields: [
    { name: 'name', type: 'string', role: 'label', label: resolveDomainAgentMessage('IotDeviceList.table.device') },
    { name: 'id', type: 'string', role: 'identifier', label: resolveDomainAgentMessage('IotDeviceDetail.detail.deviceId') },
    { name: 'stateText', type: 'string', role: 'state', label: resolveDomainAgentMessage('IotDeviceList.table.status') },
    { name: 'productName', type: 'string', role: 'label', label: resolveDomainAgentMessage('IotDeviceList.table.productName') },
    { name: 'deviceTypeText', type: 'string', role: 'label', label: resolveDomainAgentMessage('IotDeviceList.table.deviceType') },
  ],
  select,
})

export const withDeviceDisplayValues = <T extends DeviceRow>(row: T) => {
  const code = row.state?.value
  const stateText = IOT_DEVICE_STATES.some(value => value === code)
    ? resolveDomainAgentMessage(`IotDeviceDetail.connection.status.${code}`)
    : row.state?.text
  return {
    ...row,
    ...(stateText ? { stateText } : {}),
    ...(row.deviceType?.text ? { deviceTypeText: row.deviceType.text } : {}),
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
  const { items = [], summary: description, ...metadata } = page
  const total = page.total ?? items.length
  const pageIndex = page.pageIndex ?? 0
  const pageSize = page.pageSize ?? items.length
  const hasNextPage = (pageIndex + 1) * pageSize < total
  const needsSelection = page.needsOrganizationSelection === true
  const candidates = needsSelection ? items : items.map(summarizeItem)
  const options = {
    // Lookup answers need the bounded page's labels and links even when typed outputs become opaque resources.
    summary: {
      ...metadata, description,
      items: candidates,
      ...(hasNextPage ? { nextPage: pageIndex + 1 } : {}),
    },
    cardinality: createDomainAgentRecordSetCardinality({ returnedCount: items.length, totalCount: total }),
    requestSatisfied: !hasNextPage && !needsSelection,
    exhaustive: pageIndex === 0 && !hasNextPage && !needsSelection,
    displayTruncated: hasNextPage,
    supportsAbsenceClaim: !needsSelection && pageIndex === 0 && total === 0,
  }
  // Only partial pages expose the candidate list inline. Share the array with the summary so the
  // client compiler sends it once. Never replace complete records or unresolved selection details.
  if (hasNextPage || needsSelection) {
    return clientToolResult.partial(needsSelection ? page : { ...page, items: candidates }, {
      ...options, status: needsSelection ? 'needs-selection' : 'partial',
    })
  }
  return clientToolResult.success(page, { ...options, status: total === 0 ? 'empty' : 'ok' })
}
