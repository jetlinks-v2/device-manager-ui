import {
  createDomainAgentRecordSetCardinality,
  createDomainAgentToolResult,
  resolveDomainAgentEnum,
  resolveDomainAgentInteger,
  resolveDomainAgentMessage,
  resolveDomainAgentTimeRange,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { createAiClientToolRecordStream } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import { createLogPageReader, deviceLogRecord, logFields, logPageOutput, logPreview, logSourceOutput, readLogPage, readLogPreviewPage } from '../../agentTools/deviceLogRecords'
import { logSorts, normalizeOnlineOfflineTypes, resolveLogOrder, resolveQueryLogTypes } from '../../agentTools/deviceLogFilters'
import type { IotDevice } from '../types'
import { getRawDevice } from '../../../../agentCapabilities/deviceAnalysis/deviceAnalysis.shared'
import {
  iotDeviceDetailRealApi,
  parseMetadata,
} from '../services/iotDeviceDetailReal.service'
import {
  asRecord,
  inputError,
  normalizeText,
  pageCoverage,
  pageResult,
  runDetailTool,
  safePayload,
  safeText,
  withDeviceDetailModelSample,
  type DeviceDetailAgentArgs,
} from './deviceDetailAgent.shared'

const buildLogTerms = (
  args: DeviceDetailAgentArgs,
  range: { start: number; end: number },
  types: string[],
) => {
  const terms: Array<Record<string, unknown>> = [
    { column: 'timestamp', termType: 'btw', value: [range.start, range.end] },
  ]
  if (types.length) {
    terms.push({ column: 'type', termType: types.length > 1 ? 'in' : 'eq', value: types.length > 1 ? types : types[0] })
  }
  const keyword = normalizeText(args.keyword)
  if (keyword) terms.push({ column: 'content', termType: 'like', value: keyword })
  return terms
}

const mapLog = (value: unknown) => {
  const row = logPreview(deviceLogRecord(asRecord(value)), 1200)
  return typeof row.type.text === 'string' ? { ...row, typeText: row.type.text } : row
}

const recordStream = (
  deviceId: string,
  args: DeviceDetailAgentArgs,
  range: ReturnType<typeof resolveDomainAgentTimeRange>,
  types: string[],
) => {
  const terms = buildLogTerms(args, range, types)
  const sorts = logSorts(args)
  return createAiClientToolRecordStream({
    bindingName: logSourceOutput.name,
    outputShape: logSourceOutput.shape,
    recordPath: logSourceOutput.recordPath,
    fields: logFields,
    timeRange: { ...range },
    // The reusable source carries payloads for downstream readers. Expose bounded
    // facts to the model and leave row previews to paged reads.
    limits: { previewLimit: 0 },
    schema: {
      type: 'object',
      properties: Object.fromEntries(logFields.map(field => [field.name, {
        type: field.type === 'timestamp' ? 'number' : field.type,
        ...(field.role === 'temporal_dimension' ? { 'x-ai-role': 'timestamp' }
          : field.role === 'state' ? { 'x-ai-role': 'state' } : {}),
      }])),
    },
    ordering: { keys: [{ field: 'timestamp', direction: resolveLogOrder(args) }], producerGuaranteed: true },
    source: {
      async consume(accept, { signal }) {
        const pageSize = 500
        const read = createLogPageReader((pageIndex, size) => iotDeviceDetailRealApi.queryLog(deviceId, {
          paging: true, pageIndex, pageSize: size, sorts, terms,
        }, signal))
        for (let index = 0; ; index++) {
          signal.throwIfAborted()
          const { data, total } = await read(index, pageSize)
          for (const item of data) {
            signal.throwIfAborted()
            const row = deviceLogRecord(item)
            await accept({
              ...row,
              id: normalizeText(row.id),
              type: normalizeText(row.type.value),
              messageId: normalizeText(row.messageId),
            })
          }
          if ((index + 1) * pageSize >= total) return
        }
      },
    },
  })
}

export const createDeviceDetailLogService = (device: IotDevice) => {
  const subject = { type: 'device', id: device.id }
  const coverage = resolveDomainAgentMessage('IotDeviceDetailAgent.warnings.storedLogs')
  const logScope = { subject, warnings: [coverage] }
  const fetchLogPage = (
    args: DeviceDetailAgentArgs,
    range: ReturnType<typeof resolveDomainAgentTimeRange>,
    pageIndex: number,
    pageSize: number,
    typeOverride: string[],
  ) => iotDeviceDetailRealApi.queryLog(device.id, {
    paging: true,
    pageIndex,
    pageSize,
    sorts: logSorts(args),
    terms: buildLogTerms(args, range, typeOverride),
  })
  const queryLogPage = async (...params: Parameters<typeof fetchLogPage>) => readLogPage(await fetchLogPage(...params))

  const eventQuery = (args: DeviceDetailAgentArgs) => runDetailTool<Array<Record<string, unknown>>>([], async () => {
    const eventId = normalizeText(args.eventId)
    if (!eventId) throw inputError('DEVICE_EVENT_REQUIRED', 'eventIdRequired')
    let metadata = device.thingModelMetadata
    if (!metadata) {
      const raw = await getRawDevice(device.id)
      metadata = parseMetadata(raw.metadata || raw.deriveMetadata || raw.productMetadata)
    }
    const event = (metadata.events || []).map(asRecord)
      .find(item => normalizeText(item.id || item.event || item.key) === eventId)
    if (!event) throw inputError('DEVICE_EVENT_NOT_FOUND', 'eventNotFound', { eventId })
    const range = resolveDomainAgentTimeRange(args)
    const pageIndex = resolveDomainAgentInteger(args.pageIndex, { name: 'pageIndex', defaultValue: 0, min: 0, max: 10000 })
    const pageSize = resolveDomainAgentInteger(args.pageSize ?? args.limit, { name: 'pageSize', defaultValue: 20, min: 1, max: 50 })
    const page = pageResult(await iotDeviceDetailRealApi.queryEvent(device.id, eventId, {
      paging: true,
      pageIndex,
      pageSize,
      sorts: [{ name: 'timestamp', order: 'desc' }],
      terms: [{ column: 'timestamp', termType: 'btw', value: [range.start, range.end] }],
    }))
    const data = page.data.map((value, index) => {
      const row = asRecord(value)
      return {
        id: normalizeText(row.id || row.messageId || `${eventId}-${row.timestamp || index}`),
        eventId,
        eventName: safeText(event.name || eventId, 300),
        timestamp: row.timestamp || row.time || row.createTime,
        payload: safePayload(row.value ?? row.data ?? row.payload),
      }
    })
    return createDomainAgentToolResult({
      domain: 'device',
      subject,
      timeRange: range,
      summary: { deviceId: device.id, eventId, returned: data.length, total: page.total },
      data,
      ...pageCoverage(page, pageIndex, pageSize),
    })
  })

  const onlineOfflineSummary = (args: DeviceDetailAgentArgs) => runDetailTool<Record<string, unknown>>({}, async () => {
    const range = resolveDomainAgentTimeRange(args)
    const sampleLimit = resolveDomainAgentInteger(args.sampleLimit, { name: 'sampleLimit', defaultValue: 5, min: 1, max: 20 })
    const types = normalizeOnlineOfflineTypes(args.type)
    const [onlinePage, offlinePage, samplePage] = await Promise.all([
      types.includes('online') ? queryLogPage(args, range, 0, 1, ['online']) : undefined,
      types.includes('offline') ? queryLogPage(args, range, 0, 1, ['offline']) : undefined,
      queryLogPage(args, range, 0, sampleLimit, types),
    ])
    const data = {
      online: onlinePage?.total,
      offline: offlinePage?.total,
      samples: samplePage.data.map(mapLog),
    }
    const total = Number(data.online || 0) + Number(data.offline || 0)
    return withDeviceDetailModelSample(createDomainAgentToolResult({
      domain: 'device',
      ...logScope,
      timeRange: range,
      filters: { types },
      summary: { deviceId: device.id, online: data.online, offline: data.offline, sampleCount: data.samples.length },
      data,
      total,
      cardinality: createDomainAgentRecordSetCardinality({
        returnedCount: 1,
        totalCount: 1,
      }),
      supportsAbsenceClaim: total === 0,
    }), data.samples.length)
  })

  const logsSummary = (args: DeviceDetailAgentArgs) => runDetailTool<Record<string, unknown>>({}, async () => {
    const range = resolveDomainAgentTimeRange(args)
    const sampleLimit = resolveDomainAgentInteger(args.sampleLimit ?? args.pageSize, { name: 'sampleLimit', defaultValue: 5, min: 1, max: 20 })
    const types = await resolveQueryLogTypes(args, iotDeviceDetailRealApi.queryLogsType)
    const page = await queryLogPage(args, range, 0, sampleLimit, types)
    const samples = page.data.map(mapLog)
    return withDeviceDetailModelSample(createDomainAgentToolResult({
      domain: 'device',
      ...logScope,
      timeRange: range,
      filters: { types, direction: args.direction, keyword: args.keyword },
      supportsAbsenceClaim: page.total === 0,
      summary: { deviceId: device.id, total: page.total, sampleCount: samples.length },
      data: { total: page.total, samples },
      total: page.total,
      cardinality: createDomainAgentRecordSetCardinality({
        returnedCount: 1,
        totalCount: 1,
      }),
    }), samples.length)
  })

  const logsQuery = (args: DeviceDetailAgentArgs) => runDetailTool<
    Array<Record<string, unknown>> | ReturnType<typeof recordStream>
  >([], async () => {
    const range = resolveDomainAgentTimeRange(args)
    const types = await resolveQueryLogTypes(args, iotDeviceDetailRealApi.queryLogsType)
    const mode = resolveDomainAgentEnum(args.mode, ['page', 'all'], { name: 'mode', defaultValue: 'page' })
    const filters = { ...(args.type ? { types } : {}), direction: args.direction, keyword: args.keyword }
    if (mode === 'all') {
      return createDomainAgentToolResult({
        domain: 'device',
        ...logScope,
        timeRange: range,
        filters,
        summary: { deviceId: device.id, ...filters, order: resolveLogOrder(args), coverage },
        data: recordStream(device.id, args, range, types),
      })
    }
    const pageIndex = resolveDomainAgentInteger(args.pageIndex, { name: 'pageIndex', defaultValue: 0, min: 0, max: 10000 })
    const pageSize = resolveDomainAgentInteger(args.pageSize ?? args.limit, { name: 'pageSize', defaultValue: 20, min: 1, max: 50 })
    const page = readLogPreviewPage(await fetchLogPage(args, range, pageIndex, pageSize, types))
    const data = page.data.map(mapLog)
    const paging = pageCoverage(page, pageIndex, pageSize)
    return createDomainAgentToolResult({
      domain: 'device',
      ...paging,
      ...logScope,
      timeRange: range,
      filters,
      outputBindings: [{
        ...logPageOutput, path: '$.data', recordCount: data.length, totalCount: page.total,
        complete: data.length === page.total, truncated: data.length !== page.total,
      }],
      summary: { deviceId: device.id, total: page.total, returned: data.length, ...filters, pageIndex, pageSize, hasNext: paging.truncated },
      data,
    })
  })

  return { eventQuery, onlineOfflineSummary, logsSummary, logsQuery }
}
