import i18n from '@jetlinks-web-core/locales'
import type { AiClientToolCall } from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import {
  createDomainAgentRecordSetCardinality,
  createDomainAgentToolResult,
  resolveDomainAgentMessage,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { queryDeviceInstanceStates } from '../../api/deviceInstanceMonitoring'
import { iotDeviceDetailRealApi } from '../../views/device/list/services/iotDeviceDetailReal.service'
import { resolveSearchPage } from '../deviceSearchResult'
import { formatDeviceInstant } from '../deviceStateFields'
import { reportDeviceCheck, receiptText } from '../deviceGuidance/receipt'
import { asRecord, inputError, isRecord, normalizeText, runDeviceTool, unwrapResult } from './deviceAnalysis.shared'

const MAX_SESSION_ITEMS = 20
const MAX_CONNECTION_ITEMS = 20

const timestamp = (value: unknown): number | undefined => {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined
  const result = Number(value)
  return result > 0 && Number.isFinite(new Date(result).getTime()) ? result : undefined
}

const latestTimestamp = (values: unknown[]): number | undefined => {
  const times = values.map(timestamp).filter((value): value is number => value !== undefined)
  return times.length ? Math.max(...times) : undefined
}

/** Read the stored state without reconciling live connections. checkedAt is the platform read time. */
export async function readDeviceState(deviceId: string) {
  const response = await queryDeviceInstanceStates({
    paging: false, includes: ['id', 'state'],
    terms: [{ column: 'id', termType: 'in', value: [deviceId] }],
  }, { hiddenError: true })
  const { success, status } = asRecord(response)
  if (success === false || (status != null && Number(status) !== 200)) {
    throw Object.assign(new Error(resolveDomainAgentMessage('DeviceConnectionAgent.stateUnavailable')), { status })
  }
  const { list, total } = resolveSearchPage(response)
  const row = list.length === 1 ? asRecord(list[0]) : undefined
  const state = asRecord(row?.state)
  const value = typeof row?.state === 'string' ? row.state : state.value
  if (!row || row.id !== deviceId || (total != null && total !== 1) ||
    (value !== 'online' && value !== 'offline' && value !== 'notActive')) {
    throw new Error(resolveDomainAgentMessage('DeviceConnectionAgent.stateUnavailable'))
  }
  return {
    value,
    text: normalizeText(state.text) || value,
    checkedAt: Date.now(),
  }
}

/** Keep concrete connection facts separate from online state; no session never establishes that a device is offline. */
export const queryDeviceConnectionSessions = (deviceId: string, call?: AiClientToolCall) => runDeviceTool<Array<Record<string, unknown>>>([], async () => {
  const timeZone = call?.environment?.timeZone
  const locale = call?.executionContext?.locale
  const response = await iotDeviceDetailRealApi.getDeviceSessions(deviceId)
  const { success, status } = asRecord(response)
  const sessions = unwrapResult<unknown>(response)
  if (success === false || (status != null && Number(status) !== 200)
    || !Array.isArray(sessions) || !sessions.every(isRecord)) {
    throw Object.assign(new Error(resolveDomainAgentMessage('DeviceConnectionAgent.sessionsUnavailable')), { status })
  }
  const connectionsOf = (session: Record<string, unknown>) => Array.isArray(session.connections)
    ? session.connections.map(asRecord) : undefined
  const connectionCount = sessions.every(session => Array.isArray(session.connections))
    ? sessions.reduce((count, session) => count + connectionsOf(session)!.length, 0) : undefined
  const lastCommunicationAt = latestTimestamp(sessions.flatMap(session => [
    session.lastCommTime,
    ...(connectionsOf(session) ?? []).map(connection => asRecord(connection.metrics).lastCommTime),
  ]))
  // Session/node identifiers and arbitrary metrics stay out of the agent result.
  const data = sessions.slice(0, MAX_SESSION_ITEMS).map(session => {
    const connections = connectionsOf(session)
    const connectedAt = timestamp(session.connectTime)
    return {
      transport: normalizeText(session.transport) || undefined,
      address: normalizeText(session.address).slice(0, 500) || undefined,
      connectedAt,
      ...(connectedAt && timeZone ? { connectedAtText: formatDeviceInstant(connectedAt, timeZone) } : {}),
      lastCommunicationAt: timestamp(session.lastCommTime),
      connectionCount: connections?.length,
      connections: connections?.slice(0, MAX_CONNECTION_ITEMS).map(connection => ({
        address: normalizeText(connection.address).slice(0, 500) || undefined,
        connectedAt: timestamp(asRecord(connection.metrics).connectTime),
        lastCommunicationAt: timestamp(asRecord(connection.metrics).lastCommTime),
      })),
      truncated: Boolean(connections && connections.length > MAX_CONNECTION_ITEMS),
    }
  })
  const queriedAt = Date.now()
  reportDeviceCheck(call, queriedAt, () => sessions.length
    ? receiptText('sessions', sessions.length) : receiptText('noSessions'))
  return createDomainAgentToolResult({
    domain: 'device',
    status: sessions.length ? undefined : 'empty',
    summary: {
      deviceId, queriedAt, sessionCount: sessions.length, connectionCount, lastCommunicationAt,
      ...(timeZone ? { queriedAtText: formatDeviceInstant(queriedAt, timeZone) } : {}),
      ...(lastCommunicationAt && timeZone ? { lastCommunicationAtText: formatDeviceInstant(lastCommunicationAt, timeZone) } : {}),
    },
    data,
    cardinality: createDomainAgentRecordSetCardinality({ returnedCount: data.length, totalCount: sessions.length }),
    truncated: data.length < sessions.length || data.some(session => session.truncated),
    supportsAbsenceClaim: false,
    warnings: [i18n.global.t('DeviceConnectionAgent.sessionSemantics', {}, { locale })],
  })
})

export const deviceConnectionService = {
  stateGet: (args: Record<string, unknown>, call?: AiClientToolCall) => runDeviceTool<Record<string, unknown>>({}, async () => {
    const deviceId = normalizeText(args.deviceId)
    if (!deviceId) throw inputError('DEVICE_ID_REQUIRED', 'deviceIdRequired')
    const status = await readDeviceState(deviceId)
    reportDeviceCheck(call, status.checkedAt, () => receiptText('stored',
      i18n.global.t(`DeviceDataCapability.state.${status.value}`)))
    const locale = call?.executionContext?.locale
    const description = i18n.global.t('DeviceConnectionAgent.stateFact', [
      i18n.global.t(`DeviceDataCapability.state.${status.value}`, {}, { locale }),
      formatDeviceInstant(status.checkedAt, call?.environment?.timeZone),
    ], { locale })
    return createDomainAgentToolResult({ domain: 'device', summary: { deviceId, status: status.value, description }, data: { deviceId, status } })
  }),
  connectionSessions: async (args: Record<string, unknown>, call?: AiClientToolCall) => {
    const deviceId = normalizeText(args.deviceId)
    if (!deviceId) throw inputError('DEVICE_ID_REQUIRED', 'deviceIdRequired')
    return queryDeviceConnectionSessions(deviceId, call)
  },
}
