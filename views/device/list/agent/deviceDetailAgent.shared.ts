import { clientToolResult } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import {
  createDomainAgentErrorResult,
  createDomainAgentInputError,
  DomainAgentInputError,
  resolveDomainAgentMessage,
  type DomainAgentToolResult,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { redactLogContent } from '../../agentTools/deviceLogRecords'
import { extractRows } from '../services/iotDeviceDetailReal.service'
import { sourceCount } from '../../../../agentCapabilities/devicePage'

export { pageCoverage, sourceCount } from '../../../../agentCapabilities/devicePage'

export type DeviceDetailAgentArgs = Record<string, unknown>

export const isRecord = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
)

export const asRecord = (value: unknown): Record<string, unknown> => isRecord(value) ? value : {}
export const normalizeText = (value: unknown) => String(value || '').trim()

export const inputError = (
  code: string,
  key: string,
  params?: Record<string, string | number>,
) => createDomainAgentInputError(code, `IotDeviceDetailAgent.errors.${key}`, params)

/** Typed prepare/execute failure that skips confirmation and does not send a backend request. */
export const commandRequestFailure = (
  code: string,
  key: string,
  details?: Record<string, unknown>,
  params?: Record<string, string | number>,
) => clientToolResult.failure({
  code,
  message: resolveDomainAgentMessage(`IotDeviceDetailAgent.errors.${key}`, params),
  failureDisposition: 'request',
  recoveryAction: 'repair',
  retryable: true,
  ...(details ? { details } : {}),
})

export const commandInputErrorFailure = (error: DomainAgentInputError) => clientToolResult.failure({
  code: error.code,
  message: error.message,
  failureDisposition: error.failureDisposition,
  recoveryAction: error.recoveryAction,
  retryable: error.retryable,
  repair: error.repair,
})

export const isCommandFailure = (value: unknown): value is { outcome: 'failure' } => (
  Boolean(value) && typeof value === 'object' && (value as { outcome?: unknown }).outcome === 'failure'
)

export const unwrapResult = (value: unknown): unknown => {
  const record = asRecord(value)
  return 'result' in record ? record.result : value
}

export const pageResult = (value: unknown) => {
  const payload = unwrapResult(value)
  const result = asRecord(payload)
  const data = extractRows(payload) as unknown[]
  const total = sourceCount(result.total ?? result.count)
  return { data, total: total !== undefined && total >= data.length ? total : undefined }
}

export const dictValue = (value: unknown) => {
  const record = asRecord(value)
  return normalizeText(record.value || value)
}

export const dictText = (value: unknown) => {
  const record = asRecord(value)
  return normalizeText(record.text || record.name || record.label || record.value || value)
}

export const safeText = (value: unknown, maxLength = 1000) =>
  redactLogContent(normalizeText(value)).slice(0, maxLength)

export const safePayload = (value: unknown, maxLength = 1200) => {
  try {
    return safeText(typeof value === 'string' ? value : JSON.stringify(value), maxLength)
  } catch {
    return safeText(value, maxLength)
  }
}

/** Marks bounded representative records as model samples without reducing the summary's complete query coverage. */
export const withDeviceDetailModelSample = <T>(
  result: DomainAgentToolResult<T>,
  sampleCount: number,
): DomainAgentToolResult<T> => {
  if (!result.evidence || !Number.isFinite(sampleCount)) return result
  return {
    ...result,
    evidence: {
      ...result.evidence,
      modelSample: {
        count: Math.max(0, Math.trunc(sampleCount)),
        userVisible: false,
      },
    },
  }
}

export const runDetailTool = async <T>(
  data: T,
  action: () => Promise<DomainAgentToolResult<T>>,
): Promise<DomainAgentToolResult<T>> => {
  try {
    return await action()
  } catch (error) {
    if (error instanceof DomainAgentInputError) throw error
    return createDomainAgentErrorResult('device', data, error)
  }
}

export const enumValue = (value: unknown) => ({
  value: dictValue(value),
  text: dictText(value),
})
