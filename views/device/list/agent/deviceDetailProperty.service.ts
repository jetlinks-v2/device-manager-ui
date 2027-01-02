import i18n from '@jetlinks-web-core/locales'
import {
  createDomainAgentRecordSetCardinality,
  createDomainAgentToolResult,
  resolveDomainAgentInteger,
  resolveDomainAgentStringList,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { deviceAnalysisService } from '../../../../agentCapabilities/deviceAnalysis/deviceAnalysis.service'
import type { AiClientToolCall } from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import { reportDeviceCheck, receiptText } from '../../../../agentCapabilities/deviceGuidance/receipt'
import { createDeviceMetadataResolver } from '../../../../agentCapabilities/deviceAnalysis/deviceAnalysis.shared'
import type { IotDevice } from '../types'
import {
  asRecord,
  inputError,
  normalizeText,
  runDetailTool,
  withDeviceDetailModelSample,
  type DeviceDetailAgentArgs,
} from './deviceDetailAgent.shared'
export const createDeviceDetailPropertyService = (
  device: IotDevice,
  resolveMetadata = createDeviceMetadataResolver(() => device),
) => {
  const withSubject = (args: DeviceDetailAgentArgs) => ({ ...args, deviceId: device.id })

  const modelGet = (args: DeviceDetailAgentArgs) => deviceAnalysisService.getModel(withSubject(args), resolveMetadata)

  const latestProperties = (args: DeviceDetailAgentArgs, call?: AiClientToolCall) => runDetailTool<Array<Record<string, unknown>>>([], async () => {
    let propertyIds = resolveDomainAgentStringList(args.propertyIds, { name: 'propertyIds', max: 20 })
    if (!propertyIds.length) {
      const limit = resolveDomainAgentInteger(args.limit, { name: 'limit', defaultValue: 10, min: 1, max: 20 })
      const { metadata } = await resolveMetadata(device.id)
      propertyIds = metadata.properties
        .map(value => normalizeText(asRecord(value).id || asRecord(value).property || asRecord(value).key))
        .filter(Boolean)
        .slice(0, limit)
    }
    if (!propertyIds.length) throw inputError('DEVICE_PROPERTY_REQUIRED', 'propertyListEmpty')
    return deviceAnalysisService.latestProperties({ deviceIds: [device.id], propertyIds }, call)
  })

  const propertyHistorySummary = (args: DeviceDetailAgentArgs, call?: AiClientToolCall) => runDetailTool<Record<string, unknown> | Record<string, unknown>[]>({}, async () => {
    const sampleLimit = resolveDomainAgentInteger(args.sampleLimit, {
      name: 'sampleLimit', defaultValue: 3, min: 0, max: 10,
    })
    const result = await deviceAnalysisService.propertyHistory({
      ...withSubject(args),
      pageIndex: 0,
      pageSize: Math.max(1, sampleLimit),
    }, resolveMetadata, call?.environment?.timeZone)
    if (result.success === false) return result
    const samples = Array.isArray(result.data) ? result.data.slice(0, sampleLimit) : []
    const total = result.total
    if (typeof result.summary?.queriedAt === 'number' && total !== undefined &&
      (total > 0 || result.evidence?.supportsAbsenceClaim === true)) {
      reportDeviceCheck(call, result.summary.queriedAt, () => receiptText('history', total))
    }
    const summary = {
      ...result.summary,
      returned: samples.length,
      sampleCount: samples.length,
    }
    if (total === undefined) {
      return withDeviceDetailModelSample({
        ...result, summary, data: { samples },
        evidence: result.evidence && { ...result.evidence, facts: summary },
      }, samples.length)
    }
    return withDeviceDetailModelSample(createDomainAgentToolResult({
      domain: 'device',
      status: total === 0 ? 'empty' : 'ok',
      timeRange: result.timeRange,
      summary: {
        ...summary,
        description: i18n.global.t('IotGeneralAgent.historyTotalCoverage', {}, { locale: call?.executionContext?.locale }),
      },
      facts: summary,
      claims: result.evidence?.claims,
      data: { total, samples },
      total,
      requestSatisfied: true,
      exhaustive: samples.length === total,
      cardinality: createDomainAgentRecordSetCardinality({
        returnedCount: samples.length,
        totalCount: total,
      }),
      supportsAbsenceClaim: result.evidence?.supportsAbsenceClaim,
      warnings: result.warnings,
    }), samples.length)
  })

  return {
    modelGet,
    latestProperties,
    propertyHistorySummary,
    propertyHistory: (
      args: DeviceDetailAgentArgs,
      locale?: string,
      timeZone?: string,
    ) => deviceAnalysisService.propertyHistoryRecords(withSubject(args), resolveMetadata, locale, timeZone),
    propertyAggregate: (args: DeviceDetailAgentArgs, locale?: string, timeZone?: string) => (
      deviceAnalysisService.propertyAggregate(withSubject(args), resolveMetadata, locale, timeZone)
    ),
  }
}
