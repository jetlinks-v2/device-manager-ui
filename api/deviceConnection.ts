import { request } from '@jetlinks-web/core'
import type { DeviceSessionInfo } from '@jetlinks-web-core/components/RuntimeDiagnostics/types'
import { objectCapabilitiesApi } from '@jetlinks-web-core/object-capability/api'

export const queryDeviceConnectionSessions_api = (deviceId: string) =>
  request.get(`/device/instance/${encodeURIComponent(deviceId)}/sessions`) as Promise<{ status: number; result?: DeviceSessionInfo[] }>

/** Connection details and schema-defined counter captures share the existing observation lifecycle. */
export async function queryDeviceConnectionSnapshot_api(deviceId: string) {
  const [sessions, values] = await Promise.all([
    queryDeviceConnectionSessions_api(deviceId),
    objectCapabilitiesApi({}).properties({ type: 'device', id: deviceId }, 'device-data', ['$connectionObservation'])
      .catch((error: { status?: number }) => {
        if (error.status === 404 || error.status === 501) return []
        throw error
      }),
  ])
  return { ...sessions, observation: values.find(item => item.property === '$connectionObservation')?.value }
}
