import {
  createDomainAgentPreviewCardinality,
  createDomainAgentRecordSetCardinality,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'

export const sourceCount = (value: unknown) => {
  const count = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : undefined
}

/** A full page without a count permits another read, never a claim about the whole set. */
export const pageCoverage = (page: { data: unknown[]; total?: number }, pageIndex: number, pageSize: number) => {
  const { total, data } = page
  const hasNext = total === undefined ? data.length === pageSize : (pageIndex + 1) * pageSize < total
  const paging = {
    truncated: hasNext,
    nextPage: hasNext ? pageIndex + 1 : undefined,
    supportsAbsenceClaim: pageIndex === 0 && total === 0 && !data.length,
  }
  if (total === undefined) {
    return {
      ...paging, status: 'partial' as const, requestSatisfied: false, exhaustive: false,
      cardinality: createDomainAgentPreviewCardinality({ displayedCount: data.length }),
    }
  }
  // A complete page can still have a continuation. An out-of-range empty page does not prove absence.
  const offset = pageIndex * pageSize
  const requestSatisfied = (offset < total || (offset === 0 && total === 0))
    && data.length === Math.min(pageSize, total - offset)
  return {
    ...paging, total, requestSatisfied,
    facts: { hasMore: hasNext },
    exhaustive: offset === 0 && data.length === total,
    displayTruncated: data.length < total,
    cardinality: createDomainAgentRecordSetCardinality({ returnedCount: data.length, totalCount: total }),
  }
}
