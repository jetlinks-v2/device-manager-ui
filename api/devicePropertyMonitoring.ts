import { request } from '@jetlinks-web/core'
import type { DataCapabilityRequest } from '@jetlinks-web-core/data-capability'

type RequestConfig = Record<string, unknown>

export const queryDevicePropertyDashboard = (
  data: Record<string, unknown>[],
  config?: RequestConfig,
  client: DataCapabilityRequest = request,
) => client.post('/dashboard/_multi', data, config)

export const queryDevicePropertyHistory = (
  deviceId: string,
  propertyId: string,
  data: Record<string, unknown>,
  config?: RequestConfig,
  client: DataCapabilityRequest = request,
) => client.post(
  `/device/instance/${encodeURIComponent(deviceId)}/property/${encodeURIComponent(propertyId)}/_query`,
  data,
  config,
)

export const queryDevicePropertyAggregation = (
  deviceId: string,
  data: Record<string, unknown>,
  config?: RequestConfig,
  client: DataCapabilityRequest = request,
) => client.post(
  `/device-instance/${encodeURIComponent(deviceId)}/agg/_query`,
  data,
  config,
)
