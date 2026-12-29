import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDiagnosticQuery } from '@jetlinks-web-core/hooks'
import { getPropertyData } from '@device-manager-ui/api/instance'
import { useDeviceDetail } from '../useDeviceDetail'
import { propertyHistoryPage, type PropertyHistoryProps } from './propertyHistoryModel'
interface MapPath { start(): void; pause(): void; resume(): void }
interface HistoryPath { name?: string; path: unknown[][] }

/** 地理轨迹查询与播放意图独立于地图展示组件。 */
export function usePropertyHistoryMap(props: PropertyHistoryProps) {
  const { t } = useI18n(), device = useDeviceDetail(), query = useDiagnosticQuery<HistoryPath[]>()
  const stop = ref(false), amapPath = ref<MapPath>()
  const reload = () => {
    const id = device.value.id, propertyId = props.data.id, name = props.data.name, time = [...props.time]
    if (!id || !propertyId || time.length !== 2) { query.clear(); return }
    return query.run(async () => {
      const response = await getPropertyData(id, propertyId, { paging: false, sorts: [{ name: 'timestamp', order: 'asc' }], terms: [{ terms: [{ column: 'timestamp', termType: 'btw', value: time }] }] })
      if (response.status !== 200 || response.success === false) throw new Error()
      return [{ name, path: propertyHistoryPage(response.result).data.flatMap(record => {
        if (!record.value || typeof record.value !== 'object' || !('lon' in record.value) || !('lat' in record.value)) return []
        return [[record.value.lon, record.value.lat]]
      }) }]
    }, true)
  }
  watch([() => props.data.id, () => props.time, () => device.value.id], () => { stop.value = false; void reload() }, { immediate: true, deep: true })
  let paused = false
  onDeactivated(() => { paused = true; amapPath.value?.pause() })
  onActivated(() => { if (paused) { paused = false; void reload() } })
  return { stop, amapPath, hasPoints: computed(() => !!query.data.value?.some(item => item.path.length)), geoList: computed(() => query.data.value || []), reload,
    loading: computed(() => query.state.value.status === 'loading'), error: computed(() => query.state.value.status === 'error' ? t('DeviceDataCapability.error.loadFailed') : ''),
    onStart: () => { amapPath.value?.start(); stop.value = false }, onStop: () => { amapPath.value?.pause(); stop.value = true }, onResume: () => { amapPath.value?.resume(); stop.value = false } }
}
