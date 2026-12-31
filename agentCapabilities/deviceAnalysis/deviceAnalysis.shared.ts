import {
  createDomainAgentErrorResult,
  createDomainAgentInputError,
  DomainAgentInputError,
  resolveDomainAgentMessage,
  type DomainAgentToolResult,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import type { HomeAgentCapabilityContext } from '@jetlinks-web-core/layout/components/AiChat/homeAgentContracts'
import { resolveDeviceAgentDetailNavigation } from '../deviceAgentNavigation'
import {
  iotDeviceDetailRealApi,
  parseMetadata,
  type ThingModelMetadata,
} from '@device-manager-ui/views/device/list/services/iotDeviceDetailReal.service'
import type { IotDevice } from '@device-manager-ui/views/device/list/types'

export type RawDevice = Record<string, unknown> & {
  id: string
  name?: string
  productId?: string
  productName?: string
  metadata?: unknown
  deriveMetadata?: unknown
  productMetadata?: unknown
}

export const isRecord = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
)

export const asRecord = (value: unknown): Record<string, unknown> => isRecord(value) ? value : {}

export const unwrapResult = <T>(value: unknown): T => (
  isRecord(value) && 'result' in value ? value.result as T : value as T
)

export const normalizeText = (value: unknown) => String(value || '').trim()

export const isDeviceDetailHandoffRequested = (value: unknown) => (
  value === true || normalizeText(value).toLowerCase() === 'true'
)

export const inputError = (
  code: string,
  key: string,
  params?: Record<string, string | number>,
) => createDomainAgentInputError(code, `IotGeneralAgent.errors.${key}`, params)

/** Only expose explicit event/report times; page lastSeen is derived from connection events, not observed communication. */
export const mapDeviceTimeContext = (device: IotDevice) => ({
  onlineAt: device.onlineAt,
  offlineAt: device.offlineAt,
  lastReportAt: device.lastReportAt,
  timeSemantics: {
    onlineAt: resolveDomainAgentMessage('DeviceConnectionAgent.time.onlineAt'),
    offlineAt: resolveDomainAgentMessage('DeviceConnectionAgent.time.offlineAt'),
    lastReportAt: resolveDomainAgentMessage('DeviceConnectionAgent.time.lastReportAt'),
  },
})

export const mapDevice = (device: IotDevice, context?: HomeAgentCapabilityContext) => ({
  id: device.id,
  name: device.name,
  productId: device.productId,
  productName: device.productName,
  state: { value: device.connectionStatus || device.status, text: device.status },
  deviceType: { value: device.deviceTypeValue, text: device.deviceType },
  areaId: device.areaId,
  area: device.area,
  groupId: device.groupId,
  groupName: device.groupName,
  ...mapDeviceTimeContext(device),
  ...(context ? { navigation: resolveDeviceAgentDetailNavigation(context, device)?.path } : {}),
})

/** 拒绝回执也可能带有 result。先保留 HTTP 状态供工具映射错误，再核验主体，避免跨设备复用。 */
export const getRawDevice = async (deviceId: string) => {
  const response = await iotDeviceDetailRealApi.getStoredDeviceModel(deviceId)
  if (isRecord(response)) {
    const { status, success } = response
    if (success === false || (typeof status === 'number' && !(status >= 200 && status < 300))) {
      throw Object.assign(new Error(typeof response.message === 'string' ? response.message : 'Device model request rejected'), { status })
    }
  }
  const device = asRecord(unwrapResult<unknown>(response))
  const id = normalizeText(device.id)
  if (!id) throw inputError('DEVICE_NOT_FOUND', 'deviceNotFound', { deviceId })
  if (id !== normalizeText(deviceId)) throw new Error('Device model ID mismatch')
  return { ...device, id } as RawDevice
}

/** 补查仍缺失或无法解析时让加载失败，避免展示用的空分区被缓存为“确无定义”。 */
export const getMetadata = async (deviceId: string) => {
  const device = await getRawDevice(deviceId)
  const raw = device.metadata || device.deriveMetadata || device.productMetadata
  const source: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (!isRecord(source)) throw new Error('Device metadata unavailable')
  return { device, metadata: parseMetadata(source) }
}

export type DeviceMetadataResolver = (deviceId: string) => Promise<{
  device: Pick<RawDevice, 'id' | 'name'>
  metadata: ThingModelMetadata
}>

/** 页面拥有物模型的新鲜度；缺省加载只在当前助手实例内复用。 */
export const createDeviceMetadataResolver = (
  getDevice: () => Pick<IotDevice, 'id' | 'name' | 'thingModelMetadata' | 'thingModelMetadataLoaded'> | null | undefined,
): DeviceMetadataResolver => {
  let cached: { deviceId: string, promise: ReturnType<DeviceMetadataResolver> } | undefined
  let previousDevice: ReturnType<typeof getDevice>
  return async (deviceId) => {
    const device = getDevice()
    if (device !== previousDevice) {
      cached = undefined
      previousDevice = device
    }
    // 旧宿主可能只传部分分区，和补查结果统一补齐后再供全区读取。
    if (device?.id === deviceId && device.thingModelMetadataLoaded !== false && isRecord(device.thingModelMetadata)) {
      return { device: { id: device.id, name: device.name }, metadata: parseMetadata(device.thingModelMetadata) }
    }
    if (cached?.deviceId !== deviceId) {
      const promise = getMetadata(deviceId).then(({ device, metadata }) => ({
        device: { id: device.id, name: device.name }, metadata,
      }))
      cached = { deviceId, promise }
      void promise.catch(() => {
        if (cached?.promise === promise) cached = undefined
      })
    }
    return cached.promise
  }
}

export const findProperty = (metadata: ThingModelMetadata, propertyId: string) => {
  const property = metadata.properties
    .map(asRecord)
    .find(item => normalizeText(item.id || item.property || item.key) === propertyId)
  if (!property) throw inputError('PROPERTY_NOT_FOUND', 'propertyNotFound', { propertyId })
  return property
}

export const runDeviceTool = async <T>(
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

/** Preserves the device-domain error receipt for results materialized later by the shared runtime. */
export const runDeviceToolExecution = async <T, TErrorData>(
  errorData: TErrorData,
  action: () => Promise<T>,
): Promise<T | DomainAgentToolResult<TErrorData>> => {
  try {
    return await action()
  } catch (error) {
    if (error instanceof DomainAgentInputError) throw error
    return createDomainAgentErrorResult('device', errorData, error)
  }
}
