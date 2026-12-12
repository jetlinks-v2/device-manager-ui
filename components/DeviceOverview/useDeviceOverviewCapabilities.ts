import { computed, onScopeDispose, shallowRef, watch, type Ref } from 'vue'
import { objectCapabilitiesApi } from '@jetlinks-web-core/object-capability/api'
import { useDataCapabilityRequest } from '@jetlinks-web-core/data-capability/request'
import type { ObjectPropertyMetadata } from '@jetlinks-web-core/object-capability/types'
import type { RealtimePropertyRow } from '../../views/device/list/components/device-detail/iotDeviceDetail.types'

/** Only the actual device-data provider declares available aggregation operations. */
export function useDeviceOverviewCapabilities(
  deviceId: Readonly<Ref<string>>, scope: Readonly<Ref<string>>, preview: Readonly<Ref<boolean>>, rows: Readonly<Ref<RealtimePropertyRow[]>>,
) {
  const request = useDataCapabilityRequest()
  const metadata = shallowRef<Map<string, ObjectPropertyMetadata>>()
  let current: AbortController | undefined, generation = 0
  watch([deviceId, scope, preview], async () => {
    current?.abort(); const ticket = ++generation; metadata.value = undefined
    if (preview.value || !deviceId.value) return
    const controller = new AbortController(); current = controller
    try {
      const sources = await objectCapabilitiesApi({ request }).models('device', deviceId.value, controller.signal)
      if (ticket !== generation) return
      const source = sources.find(source => source.providerId === 'device-data' && source.status !== 'unavailable')
      metadata.value = new Map(source?.metadata.properties?.map(property => [property.id, property]) ?? [])
    } catch { /* The existing AVG view remains usable when capability discovery is unavailable. */ }
  }, { immediate: true })
  onScopeDispose(() => { generation++; current?.abort() })
  return computed(() => rows.value.map(row => {
    if (!metadata.value) return row
    const definition = metadata.value.get(row.identifier)
    return { ...row, expands: { ...row.expands, dataAccess: definition?.expands?.dataAccess ?? null } }
  }))
}
