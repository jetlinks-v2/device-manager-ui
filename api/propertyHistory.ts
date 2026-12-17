import { request } from '@jetlinks-web/core'

export const getPropertyData = (deviceId: string, property: string, params: Record<string, unknown>) =>
  request.post(`/device/instance/${encodeURIComponent(deviceId)}/property/${encodeURIComponent(property)}/_query`, params)
