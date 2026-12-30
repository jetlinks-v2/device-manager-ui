import i18n from '@jetlinks-web-core/locales'
import { getDataCapabilityRequest } from '@jetlinks-web-core/data-capability'
import type {
  CapabilityOption,
  DataCapabilityProvider,
  DataSourceDefinition,
  DataSourceRequest,
  OptionSourceDefinition,
  RuntimeContext,
} from '@jetlinks-web-core/data-capability'
import { defer, map } from 'rxjs'
import {
  createDeviceRealtimePropertiesStream,
  loadDevicePropertyHistory,
  loadDevicePropertyOptions,
} from './devicePropertyMonitoring.service'
import type {
  DevicePropertyHistoryAgg,
  DevicePropertyHistoryInterval,
  DevicePropertyHistoryQuery,
  DevicePropertyRealtimeQuery,
} from './devicePropertyMonitoring.types'

const MODULE_ID = 'device-manager-ui'
const PROVIDER_ID = 'device-manager:property-monitoring'
const PROPERTY_OPTION_SOURCE_ID = 'device.property.options'
const REALTIME_SOURCE_ID = 'device.property.realtime'
const HISTORY_SOURCE_ID = 'device.property.history'

const MAX_REALTIME_PROPERTIES = 50
const DEFAULT_HISTORY_LIMIT = 200
const MAX_HISTORY_LIMIT = 500
const AGG_TYPES: DevicePropertyHistoryAgg[] = ['AVG', 'MAX', 'MIN', 'SUM', 'COUNT', 'RAW']
const INTERVAL_TYPES: DevicePropertyHistoryInterval[] = ['1m', '5m', '15m', '1h', '6h', '1d']

const owner = { moduleId: MODULE_ID, providerId: PROVIDER_ID }
const t = (key: string) => String(i18n.global.t(key))

const textOutput = (key: string) => ({
  type: 'string' as const,
  title: t(`DevicePropertyDataCapability.output.${key}`),
})
const numberOutput = (key: string) => ({
  type: 'number' as const,
  title: t(`DevicePropertyDataCapability.output.${key}`),
})
const integerOutput = (key: string, format?: string) => ({
  type: 'integer' as const,
  title: t(`DevicePropertyDataCapability.output.${key}`),
  ...(format ? { format } : {}),
})

const propertyOptionRef = {
  type: 'provider' as const,
  capability: {
    capabilityId: PROPERTY_OPTION_SOURCE_ID,
    version: 1,
  },
  query: {
    deviceId: { kind: 'parameter' as const, parameterId: 'deviceId' },
  },
}

const aggOptions = {
  type: 'static' as const,
  options: AGG_TYPES.map(value => ({
    label: t(`DevicePropertyDataCapability.agg.${value}`),
    value,
  })),
}

const intervalOptions = {
  type: 'static' as const,
  options: INTERVAL_TYPES.map(value => ({
    label: t(`DevicePropertyDataCapability.interval.${value}`),
    value,
  })),
}

const realtimeRowProperties = {
  deviceId: textOutput('deviceId'),
  deviceName: textOutput('deviceName'),
  property: textOutput('property'),
  propertyName: textOutput('propertyName'),
  value: textOutput('value'),
  numberValue: numberOutput('numberValue'),
  formatValue: textOutput('formatValue'),
  unit: textOutput('unit'),
  timestamp: integerOutput('timestamp', 'timestamp-ms'),
}

const realtimeOutputSchema = {
  type: 'object' as const,
  properties: {
    ...realtimeRowProperties,
    items: {
      type: 'array' as const,
      title: t('DevicePropertyDataCapability.output.items'),
      items: {
        type: 'object' as const,
        properties: realtimeRowProperties,
      },
    },
  },
}

const historyOutputSchema = {
  type: 'array' as const,
  items: {
    type: 'object' as const,
    properties: {
      time: textOutput('time'),
      timestamp: integerOutput('timestamp', 'timestamp-ms'),
      value: numberOutput('value'),
      numberValue: numberOutput('numberValue'),
      formatValue: textOutput('formatValue'),
      property: textOutput('property'),
      propertyName: textOutput('propertyName'),
      unit: textOutput('unit'),
      deviceId: textOutput('deviceId'),
      deviceName: textOutput('deviceName'),
    },
  },
}

function resolveRuntimeScopeKey(context?: RuntimeContext): string | undefined {
  if (!context) return undefined
  const params = context.parameters || {}
  const attrs = context.attributes || {}
  const scopeParts = [
    optionalText(params.projectId),
    optionalText(params.tenantId),
    optionalText(attrs.projectId),
    optionalText(attrs.releaseId),
  ].filter(Boolean)
  return scopeParts.length ? scopeParts.join(':') : undefined
}

const propertyOptionSource: OptionSourceDefinition = {
  id: PROPERTY_OPTION_SOURCE_ID,
  kind: 'option-source',
  version: 1,
  name: t('DevicePropertyDataCapability.options.name'),
  owner,
  querySchema: {
    type: 'object',
    properties: {
      deviceId: {
        type: 'string',
      },
    },
  },
  query: async (request, context): Promise<{ options: CapabilityOption[]; total: number }> => {
    const options = await loadDevicePropertyOptions(
      {
        deviceId: optionalText(request.query?.deviceId),
        keyword: optionalText(request.keyword),
      },
      request.signal || context.signal,
      getDataCapabilityRequest(context),
      resolveRuntimeScopeKey(context),
    )
    return {
      options,
      total: options.length,
    }
  },
}

const realtimePropertySource: DataSourceDefinition = {
  id: REALTIME_SOURCE_ID,
  kind: 'data-source',
  version: 1,
  name: t('DevicePropertyDataCapability.realtime.name'),
  description: t('DevicePropertyDataCapability.realtime.description'),
  owner,
  tags: ['device', 'property', 'realtime', 'stream'],
  facets: { category: 'device-property-monitoring' },
  modes: ['snapshot', 'poll', 'stream'],
  defaults: { pollInterval: 10_000 },
  querySchema: {
    type: 'object',
    required: ['deviceId'],
    properties: {
      deviceId: {
        type: 'string',
        format: 'device-id',
        title: t('DevicePropertyDataCapability.query.deviceId'),
        description: t('DevicePropertyDataCapability.query.deviceIdDescription'),
      },
      propertyIds: {
        type: 'array',
        items: { type: 'string' },
        title: t('DevicePropertyDataCapability.query.propertyIds'),
        description: t('DevicePropertyDataCapability.query.propertyIdsDescription'),
        optionSource: propertyOptionRef,
      },
    },
  },
  outputSchema: realtimeOutputSchema,
  create: () => ({
    query<T = unknown>(request: DataSourceRequest, context: RuntimeContext) {
      return createDeviceRealtimePropertiesStream(
        toRealtimeQuery(request),
        {
          live: request.live === true,
          signal: request.signal || context.signal,
          scopeKey: resolveRuntimeScopeKey(context),
        },
        getDataCapabilityRequest(context),
      ).pipe(map(result => ({ ...result, data: result.data as T })))
    },
  }),
}

const historyPropertySource: DataSourceDefinition = {
  id: HISTORY_SOURCE_ID,
  kind: 'data-source',
  version: 1,
  name: t('DevicePropertyDataCapability.history.name'),
  description: t('DevicePropertyDataCapability.history.description'),
  owner,
  tags: ['device', 'property', 'history', 'trend', 'aggregate'],
  facets: { category: 'device-property-monitoring' },
  modes: ['snapshot', 'poll'],
  defaults: { pollInterval: 60_000, limit: DEFAULT_HISTORY_LIMIT },
  querySchema: {
    type: 'object',
    required: ['deviceId', 'propertyId'],
    properties: {
      deviceId: {
        type: 'string',
        format: 'device-id',
        title: t('DevicePropertyDataCapability.query.deviceId'),
        description: t('DevicePropertyDataCapability.query.deviceIdDescription'),
      },
      propertyId: {
        type: 'string',
        title: t('DevicePropertyDataCapability.query.propertyId'),
        description: t('DevicePropertyDataCapability.query.propertyIdDescription'),
        optionSource: propertyOptionRef,
      },
      agg: {
        type: 'string',
        enum: AGG_TYPES,
        default: 'AVG',
        title: t('DevicePropertyDataCapability.query.agg'),
        optionSource: aggOptions,
      },
      interval: {
        type: 'string',
        enum: INTERVAL_TYPES,
        title: t('DevicePropertyDataCapability.query.interval'),
        description: t('DevicePropertyDataCapability.query.intervalDescription'),
        optionSource: intervalOptions,
      },
      startTime: {
        type: 'integer',
        format: 'timestamp-ms',
        title: t('DevicePropertyDataCapability.query.startTime'),
      },
      endTime: {
        type: 'integer',
        format: 'timestamp-ms',
        title: t('DevicePropertyDataCapability.query.endTime'),
      },
    },
  },
  outputSchema: historyOutputSchema,
  create: () => ({
    query<T = unknown>(request: DataSourceRequest, context: RuntimeContext) {
      return defer(() => loadDevicePropertyHistory(
        toHistoryQuery(request),
        request.signal || context.signal,
        getDataCapabilityRequest(context),
        resolveRuntimeScopeKey(context),
      )).pipe(map(data => ({ data: data as T })))
    },
  }),
}

export function toRealtimeQuery(request: DataSourceRequest): DevicePropertyRealtimeQuery {
  const deviceId = optionalText(request.query?.deviceId)
  if (!deviceId) {
    throw new Error(t('DevicePropertyDataCapability.error.invalidDeviceId'))
  }
  const propertyIds = optionalUniqueTexts(request.query?.propertyIds)
  if (propertyIds && propertyIds.length > MAX_REALTIME_PROPERTIES) {
    throw new Error(t('DevicePropertyDataCapability.error.tooManyProperties'))
  }
  return { deviceId, propertyIds }
}

export function toHistoryQuery(request: DataSourceRequest): DevicePropertyHistoryQuery {
  const deviceId = optionalText(request.query?.deviceId)
  if (!deviceId) {
    throw new Error(t('DevicePropertyDataCapability.error.invalidDeviceId'))
  }
  const propertyId = optionalText(request.query?.propertyId)
  if (!propertyId) {
    throw new Error(t('DevicePropertyDataCapability.error.invalidPropertyId'))
  }
  const rawAgg = optionalText(request.query?.agg) || 'AVG'
  if (!AGG_TYPES.includes(rawAgg as DevicePropertyHistoryAgg)) {
    throw new Error(t('DevicePropertyDataCapability.error.invalidAgg'))
  }
  const rawInterval = optionalText(request.query?.interval)
  if (rawInterval && !INTERVAL_TYPES.includes(rawInterval as DevicePropertyHistoryInterval)) {
    throw new Error(t('DevicePropertyDataCapability.error.invalidInterval'))
  }
  const startTime = optionalTimestamp(request.query?.startTime)
  const endTime = optionalTimestamp(request.query?.endTime)
  if (startTime !== undefined && endTime !== undefined && startTime > endTime) {
    throw new Error(t('DevicePropertyDataCapability.error.invalidTimeRange'))
  }
  return {
    deviceId,
    propertyId,
    agg: rawAgg as DevicePropertyHistoryAgg,
    interval: rawInterval as DevicePropertyHistoryInterval | undefined,
    startTime,
    endTime,
    limit: integerInRange(request.limit, DEFAULT_HISTORY_LIMIT, 1, MAX_HISTORY_LIMIT),
  }
}

function optionalText(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  const text = String(value).trim()
  return text || undefined
}

function optionalUniqueTexts(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value)) {
    throw new Error(t('DevicePropertyDataCapability.error.invalidPropertyId'))
  }
  const items = Array.from(new Set(
    value.map(optionalText).filter((item): item is string => Boolean(item)),
  ))
  return items.length ? items : undefined
}

function optionalTimestamp(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const timestamp = Number(value)
  if (!Number.isInteger(timestamp) || timestamp < 0) {
    throw new Error(t('DevicePropertyDataCapability.error.invalidTimeRange'))
  }
  return timestamp
}

function integerInRange(value: unknown, fallback: number, min: number, max: number): number {
  if (value === undefined || value === null || value === '') return fallback
  const num = Number(value)
  if (!Number.isInteger(num) || num < min || num > max) return fallback
  return num
}

const devicePropertyMonitoringProvider: DataCapabilityProvider = {
  id: PROVIDER_ID,
  owner,
  capabilityIds: [
    PROPERTY_OPTION_SOURCE_ID,
    REALTIME_SOURCE_ID,
    HISTORY_SOURCE_ID,
  ],
  load: () => ({
    sources: [realtimePropertySource, historyPropertySource],
    optionSources: [propertyOptionSource],
  }),
}

export default devicePropertyMonitoringProvider
