import { clientToolResult } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import { createDomainAgentRecordSetCardinality } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'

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
