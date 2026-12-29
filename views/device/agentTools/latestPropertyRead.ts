import type { ClientToolInput } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import {
  domainAgentIntegerValueType,
  domainAgentStringArrayValueType,
  resolveDomainAgentStringList,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { asRecord, inputError } from '../../../agentCapabilities/deviceAnalysis/deviceAnalysis.shared'
import { mapModelPropertyAccess } from '../../../agentCapabilities/deviceAnalysis/deviceModel.service'
import { parseIotDevicePropertyQueryPage, propertyUnits } from '../../../agentCapabilities/deviceAnalysis/devicePropertyAggregate.support'
import { metadataFields, metadataItemId } from './deviceMetadata'
import { getProperty } from '../../../api/instance'
import { propertyHistoryQuery, propertyReading } from './propertyHistoryRead'
import {
  createDeviceLatestPropertiesTool,
  devicePropertyAnalysisResult,
  type DevicePropertyAnalysisCopy,
} from './devicePropertyAnalysisTools'

type Row = Record<string, any>

const responseValue = (response: any) => {
  if (response?.success === false || (response?.status && response.status !== 200)) throw response
  return response && typeof response === 'object' && 'result' in response
    ? response.result
    : response?.data ?? response
}

const readLatestProperty = async (deviceId: string, propertyId: string, policy: 'snapshot' | 'reported' | 'live', formatError: (error: any) => Row) => {
  let readError: Row | undefined
  if (policy === 'live') {
    try {
      const result = responseValue(await getProperty(deviceId, propertyId))
      return { propertyId, success: result != null, source: 'read', result, empty: result == null }
    } catch (error) {
      readError = formatError(error)
      if (readError.status === 401 || readError.status === 403) {
        return { propertyId, success: false, source: 'none', error: readError }
      }
    }
  }
  try {
    const response = await propertyHistoryQuery(deviceId, propertyId, {}).fetchPage(0, 1)
    const { records, total } = parseIotDevicePropertyQueryPage(response)
    const row = records[0]
    // DeviceProperty.timestamp is the measurement time. createTime only dates the stored row.
    const value = asRecord(row)
    if (policy === 'snapshot' && ((value.deviceId != null && value.deviceId !== '' && value.deviceId !== deviceId)
      || (value.property != null && value.property !== '' && value.property !== propertyId))) {
      throw new Error('Invalid device property query response')
    }
    const success = policy === 'snapshot'
      ? value.timestamp != null && value.value != null
      : row != null
    return { propertyId, success, source: 'history', result: row, readError, empty: !records.length && total === 0 }
  } catch (historyError) {
    return { propertyId, success: false, source: 'none', error: formatError(historyError), readError }
  }
}

/** Both entry points keep their own authorization, selected fields and error redaction. */
const readLatestProperties = async (
  deviceId: string,
  propertyIds: string[],
  properties: Row[],
  mode: 'snapshot' | 'legacy',
  formatError: (error: any) => Row,
  compact: (value: unknown, maxLength: number) => unknown,
  deviceName?: string,
) => {
  const metadata = new Map(properties.map(field => [metadataItemId(field), field]))
  const reads = await Promise.all(propertyIds.map(id => {
    const field = metadata.get(id)
    if (mode === 'snapshot') {
      const access = mapModelPropertyAccess(field)
      if (!field || !(access.reportable || access.deviceReadable)) {
        return { propertyId: id, success: false, source: 'none', empty: false,
          error: formatError(inputError('PROPERTY_SNAPSHOT_UNAVAILABLE', 'propertySnapshotUnavailable', { propertyId: id })) }
      }
      return readLatestProperty(deviceId, id, 'snapshot', formatError)
    }
    // Existing calls retain their live-first policy, including older metadata encodings.
    const modes = field?.expands?.type
    const reportOnly = Array.isArray(modes) && modes.includes('report') && !modes.includes('read')
    return readLatestProperty(deviceId, id, reportOnly ? 'reported' : 'live', formatError)
  }))
  const successCount = reads.filter(item => item.success).length
  const summary = { deviceId, ...(deviceName ? { deviceName } : {}), count: reads.length, successCount }
  // A successful empty history for a guessed identifier cannot prove absence.
  const empty = !successCount && (mode === 'legacy' || reads.length > 0) && reads.every(item => item.empty && metadata.has(item.propertyId))
  const complete = empty || (reads.length > 0 && successCount === reads.length)
  const data = reads.map((item: Row) => {
    const result = item.result && typeof item.result === 'object' ? item.result : { value: item.result }
    const { propertyId, success, source, error, readError } = item
    const field = metadata.get(propertyId) ?? {}
    const reading = success ? propertyReading(result, propertyId, compact, mode, propertyUnits(field)) : undefined
    return {
      propertyId, success, source, error,
      ...reading,
      ...(mode === 'snapshot' && success && typeof field.name === 'string' ? { propertyName: field.name } : {}),
      readError: readError?.detail === undefined ? readError : { ...readError, detail: compact(readError.detail, 1000) },
    }
  })
  return devicePropertyAnalysisResult({ ...summary, data }, {
    summary, complete, status: empty ? 'empty' : complete ? 'ok' : 'partial',
  })
}

const PROPERTY_LIMIT = 30

/** A missing selection must never turn a new snapshot request into a device-wide read. */
const snapshotIds = (args: Row, fields: Row[]) => {
  if (args.limit === undefined && Array.isArray(args.propertyIds) && args.propertyIds.length
    && args.propertyIds.every((id: unknown) => typeof id === 'string' && id.trim())) {
    return resolveDomainAgentStringList(args.propertyIds, { name: 'propertyIds', max: PROPERTY_LIMIT })
  }
  if (args.propertyIds === undefined && Number.isInteger(args.limit) && args.limit >= 1 && args.limit <= PROPERTY_LIMIT) {
    return fields.map(metadataItemId).filter(Boolean).slice(0, args.limit)
  }
  throw inputError('PROPERTY_SELECTION_REQUIRED', 'propertySelectionRequired')
}

type PropertySubject = { deviceId: string; deviceName?: string; properties: Row[] }

export const createPropertyReadTools = <TContext>(options: {
  t: (key: string) => string
  legacyCopy: DevicePropertyAnalysisCopy & { propertyIds: string; limit: string }
  subjectInputs?: ClientToolInput[]
  resolve: (args: Row, context: TContext) => PropertySubject | Promise<PropertySubject>
  legacyIds: (value: unknown) => string[]
  clampNumber: (value: unknown, min: number, max: number, defaultValue: number) => number
  normalizeToolError: (error: any) => Row
  compactInlineValue: (value: unknown, maxLength: number) => unknown
}) => {
  const { t, legacyCopy, subjectInputs = [] } = options
  const fields = domainAgentStringArrayValueType(PROPERTY_LIMIT)
  fields.expands = { ...asRecord(fields.expands), minItems: 1 }
  const build = (mode: 'snapshot' | 'legacy') => {
    const snapshot = mode === 'snapshot'
    const copy = snapshot ? {
      displayName: t('DeviceDetail.agentTools.propertySnapshot.displayName'),
      description: t('DeviceDetail.agentTools.propertySnapshot.description'),
      propertyIds: t('DeviceDetail.agentTools.propertySnapshot.propertyIds'),
      limit: t('DeviceDetail.agentTools.propertySnapshot.limit'),
    } : legacyCopy
    return createDeviceLatestPropertiesTool<TContext, Row>({
      copy,
      inputs: [
        ...subjectInputs,
        {
          id: 'propertyIds', name: 'propertyIds', description: copy.propertyIds, required: false,
          valueType: snapshot
            ? fields
            : { type: 'array', elementType: { type: 'string' } },
        },
        {
          id: 'limit', name: 'limit', description: copy.limit, required: false,
          // Preserve the original wire schema for legacy clients and replay.
          valueType: snapshot ? domainAgentIntegerValueType(1, PROPERTY_LIMIT) : 'int',
        },
      ],
      inputAlternatives: snapshot ? [
        { required: ['propertyIds'], forbidden: ['limit'] },
        { required: ['limit'], forbidden: ['propertyIds'] },
      ] : undefined,
      execute: async (args, context) => {
        const { deviceId, deviceName, properties: rawProperties } = await options.resolve(args, context)
        const properties = metadataFields(rawProperties)
        const ids = snapshot ? snapshotIds(args, properties) : options.legacyIds(args.propertyIds)
        const selected = !snapshot && !ids.length
          ? properties.map(metadataItemId).filter(Boolean).slice(0, options.clampNumber(args.limit, 1, PROPERTY_LIMIT, 15))
          : ids
        return readLatestProperties(deviceId, selected, properties, mode, options.normalizeToolError,
          options.compactInlineValue, snapshot ? deviceName : undefined)
      },
    }, mode)
  }
  const snapshot = build('snapshot')
  const legacy = build('legacy')
  return [snapshot, {
    ...legacy,
    expands: { ...legacy.expands, 'x-model-compatibility': { replacementTool: snapshot.id } },
  }]
}
