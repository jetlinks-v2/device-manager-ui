import type { AiClientToolCall } from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import { createDomainAgentRecordSetCardinality, resolveDomainAgentMessage } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { pageCoverage } from '../../../agentCapabilities/devicePage'
import { formatDeviceInstant } from '../../../agentCapabilities/deviceStateFields'
import { parseIotDevicePropertyQueryPage } from '../../../agentCapabilities/deviceAnalysis/devicePropertyAggregate.support'
import { getPropertyData } from '../../../api/instance'
import { isNumericPropertyType } from './deviceMetadata'
import { devicePropertyAnalysisResult } from './devicePropertyAnalysisTools'
import { withDevicePropertyAggregateTimeZone } from './propertyAggregateTimeZone'
import { describeDeviceToolTimeRange, resolveDeviceToolTimeRange } from './timeRangeSupport'

type Row = Record<string, any>
type Compact = (value: unknown, maxLength: number) => unknown

const VALUE_LIMIT = 1600

// A null reading is a source value. Never replace it with the formatted text or the row envelope.
const propertyValue = (item: Row, propertyId: string) => {
  const key = ['value', 'propertyValue', propertyId, 'data', 'result'].find(name => Object.hasOwn(item, name))
  return key === undefined ? undefined : item[key]
}

type ReadingUnits = { unit?: string; unitLabel?: string }
const unitText = (value: unknown) => typeof value === 'string' ? value.trim() || undefined : undefined

export const formatPropertyReadingValue = (value: unknown, { unit, unitLabel }: ReadingUnits, history = false) => {
  if (value == null) return undefined
  if (typeof value === 'object') {
    // Structured history remains JSON text for display, never a numeric operand.
    if (!history) return undefined
    const text = JSON.stringify(value)
    return text.length <= VALUE_LIMIT ? text : undefined
  }
  if (typeof value !== 'string' && typeof value !== 'boolean' && !Number.isFinite(value)) return undefined
  const text = String(value)
  if (!text.trim() || text.length > VALUE_LIMIT) return undefined
  const suffix = unitLabel || unit
  if (!suffix || [unit, unitLabel].some(part => part && text.trimEnd().endsWith(part))) return text
  return `${text} ${suffix}`
}

export const propertyReading = (
  item: Row,
  propertyId: string,
  compact: Compact,
  mode: 'history' | 'snapshot' | 'legacy',
  modelUnits: ReadingUnits = {},
) => {
  const value = propertyValue(item, propertyId)
  const formatValue = Object.hasOwn(item, 'formatValue') ? item.formatValue : item[`${propertyId}_format`]
  // The model may have changed after sampling. A reading's symbol and label belong together.
  const unit = unitText(item.unit)
  const unitLabel = unitText(item.unitLabel)
  const units = unit || unitLabel ? { unit, unitLabel } : modelUnits
  const history = mode === 'history'
  const rawDisplay = mode === 'legacy' ? undefined : formatPropertyReadingValue(value, units, history)
  const formattedValue = value !== null && (history || rawDisplay !== undefined)
    ? formatPropertyReadingValue(formatValue, units, history) ?? rawDisplay
    : undefined
  return {
    timestamp: item.timestamp ?? item.time,
    value: compact(value, VALUE_LIMIT),
    ...(item.originValue !== undefined ? { originValue: compact(item.originValue, VALUE_LIMIT) } : {}),
    ...(formatValue !== undefined ? { formatValue: compact(formatValue, VALUE_LIMIT) } : {}),
    ...units,
    ...(formattedValue !== undefined ? { formattedValue } : {}),
  }
}

export const propertyHistoryRecord = (item: Row, propertyId: string, compact: Compact) => ({
  ...propertyReading(item, propertyId, compact, 'history'),
  messageId: item.messageId,
})

// Only the returned observations can prove a shared measure. A current model or a formatted label cannot.
const historyValueUnits = (rows: Record<string, unknown>[]) => {
  const first = rows[0]
  if (!first || !isNumericPropertyType(first.type)) return
  const unit = unitText(first.unit)
  const unitLabel = unitText(first.unitLabel)
  if (unit && rows.every(row => row.type === first.type && Number.isFinite(row.value)
    && unitText(row.unit) === unit && unitText(row.unitLabel) === unitLabel)) {
    // Keep the source symbol for display. The binding normalizes unit codes.
    return { unit, unitLabel: unitLabel ?? unit }
  }
}

/** Resolve open bounds once so the evidence and every page refer to the same interval. */
export const propertyHistoryQuery = (
  deviceId: string,
  propertyId: string,
  args: Record<string, unknown>,
  environment?: AiClientToolCall['environment'],
  invalidInputMessage?: string,
) => {
  const startedAt = Date.now()
  const now = environment?.turnStartedAt ?? startedAt
  const range = resolveDeviceToolTimeRange(args, { now: () => now, invalidInputMessage })
  const bounds = range.start === undefined && range.end === undefined
    ? undefined
    : { start: range.start ?? 0, end: range.end ?? now }
  const requestedRange = bounds && withDevicePropertyAggregateTimeZone({
    ...describeDeviceToolTimeRange(range), ...bounds,
  }, environment?.timeZone)
  const fetchPage = (pageIndex: number, pageSize: number) => getPropertyData(deviceId, propertyId, {
    paging: true, pageIndex, pageSize, sorts: [{ name: 'timestamp', order: 'desc' }],
    terms: bounds ? [{ column: 'timestamp', termType: 'btw', value: [bounds.start, bounds.end] }] : [],
  })
  return { deviceId, propertyId, requestedRange, fetchPage, queriedAt: formatDeviceInstant(startedAt, environment?.timeZone) }
}

/** The summary promises a count and sample. The detail only covers all rows when the count proves it. */
export const propertyHistoryPage = (
  query: ReturnType<typeof propertyHistoryQuery>,
  response: unknown,
  compact: Compact,
  rowLimit?: number,
) => {
  const { deviceId, propertyId, requestedRange } = query
  const page = parseIotDevicePropertyQueryPage(response)
  // Validate the source page before hiding the one-row probe for count-only requests.
  if (page.records.some(row => (row.deviceId != null && row.deviceId !== '' && row.deviceId !== deviceId)
    || (row.property != null && row.property !== '' && row.property !== propertyId))) {
    throw new Error('Invalid device property query response')
  }
  const total = page.total !== undefined && page.total >= page.records.length ? page.total : undefined
  const records = page.records.slice(0, rowLimit).map(row => propertyHistoryRecord(row as Row, propertyId, compact))
  const returned = records.length
  const facts = { deviceId, propertyId, ...(total === undefined ? {} : { total }) }
  const summary = { ...facts, returned }
  const scope = {
    summary: { ...summary, queriedAt: query.queriedAt, coverage: resolveDomainAgentMessage('Domain.homeAgent.tool.history.coverage') },
    facts, requestedRange,
    status: total === undefined ? 'partial' : total === 0 ? 'empty' : 'ok',
    cardinality: total === undefined ? undefined : createDomainAgentRecordSetCardinality({ returnedCount: returned, totalCount: total }),
  }
  const truncated = total !== undefined && returned < total
  return {
    summary: () => devicePropertyAnalysisResult({ ...summary, timeRange: requestedRange, samples: records }, {
      ...scope, complete: total !== undefined, truncated,
    }),
    detail: async (
      userMessage?: string,
      resolveLabel?: (deviceId: string, propertyId: string) => Promise<string | undefined>,
    ) => {
      const sameSource = returned > 0 && page.records.every(row => row.deviceId === deviceId && row.property === propertyId)
      // A verified empty result still identifies the queried series. An empty preview does not.
      const label = resolveLabel && (sameSource || total === 0)
        ? await resolveLabel(deviceId, propertyId).catch(() => undefined)
        : undefined
      // Check the original page so a local slice cannot make an oversized response look complete.
      const pageScope = truncated && label && rowLimit
        ? pageCoverage({ data: page.records, total }, 0, rowLimit)
        : undefined
      // Only echo a complete device ID already supplied by the user. A query argument alone is not display evidence.
      const named = sameSource && deviceId.length <= 64 && userMessage?.match(/[a-zA-Z0-9_-]+/g)?.includes(deviceId)
      return devicePropertyAnalysisResult({
        records,
        label,
        valueUnits: sameSource ? historyValueUnits(page.records) : undefined,
        ...(named ? { displayDeviceId: deviceId } : {}),
      }, {
        ...scope,
        ...(pageScope?.requestSatisfied && 'facts' in pageScope
          ? { complete: true, facts: { ...facts, ...pageScope.facts } }
          : { complete: total === returned }),
        truncated, limitReason: truncated ? 'records' : undefined,
      })
    },
  }
}
