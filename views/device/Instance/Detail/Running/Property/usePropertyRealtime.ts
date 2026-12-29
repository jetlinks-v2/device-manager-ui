import { computed, nextTick, onActivated, onDeactivated, onUnmounted, ref, unref, watch, type Ref } from 'vue'
import { throttle } from 'lodash-es'
import { useI18n } from 'vue-i18n'
import { dashboard } from '../../../../../../api/dashboard'
import { useInstanceStore } from '../../../../../../store/instance'
import { subscribeDeviceProperties, type DevicePropertyValue } from '../../../../list/services/iotDeviceDetailReal.service'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
interface PropertyFrame { timestamp?: number; value: DevicePropertyValue; [key: string]: unknown }
interface SnapshotResponse { status: number; success?: boolean; result?: Array<{ data?: { value?: DevicePropertyValue; timestamp?: number; timeString?: string } }> }

/** 属性快照与实时订阅共享请求代次；切页、换设备、停用及卸载立即释放旧资源。 */
export function usePropertyRealtime(dataSource: Ref<MetadataItem[]>) {
  const { t } = useI18n(), instanceStore = useInstanceStore(), loading = ref(false), failed = ref(false), failureDetail = ref('')
  const error = computed(() => failed.value ? `${t('DeviceDataCapability.error.loadFailed')}${failureDetail.value ? ' · ' + failureDetail.value : ''}` : '')
  const propertyValue = ref<Record<string, DevicePropertyValue>>({}), subRef = ref<ReturnType<typeof subscribeDeviceProperties>>()
  let disposed = false, active = true, dashboardRequest = 0
  const messageCache = new Map<string, PropertyFrame>()
  const valueChange = (frames: PropertyFrame[]) => {
    [...frames].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0)).forEach(frame => {
      if (frame.value?.property) propertyValue.value[frame.value.property] = { ...frame, ...frame.value }
    })
  }
  const throttleFn = throttle(() => valueChange([...messageCache.values()]), 500)
  const clear = () => {
    dashboardRequest++; subRef.value?.unsubscribe(); subRef.value = undefined
    throttleFn.cancel(); messageCache.clear(); propertyValue.value = {}; loading.value = false; failed.value = false; failureDetail.value = ''
  }
  const getDashboard = async () => {
    failed.value = false; failureDetail.value = ''
    const request = ++dashboardRequest
    subRef.value?.unsubscribe(); subRef.value = undefined; throttleFn.cancel(); messageCache.clear()
    const { id: deviceId, productId } = instanceStore.current
    const properties = dataSource.value.map(item => item.id).filter((id): id is string => typeof id === 'string' && !!id)
    const isCurrent = () => !disposed && active && request === dashboardRequest && deviceId === instanceStore.current.id && productId === instanceStore.current.productId
    if (!isCurrent() || !deviceId || !productId || !properties.length) { loading.value = false; return }
    const params = [{ dashboard: 'device', object: productId, measurement: 'properties', dimension: 'history', params: { deviceId, history: 1, properties } }]
    loading.value = true
    try {
      const response: SnapshotResponse = await dashboard(params)
      if (!isCurrent()) return
      if (response.status !== 200 || response.success === false) { failed.value = true; return }
      const latest: Record<string, DevicePropertyValue> = {}
      for (const item of response.result || []) {
        const value = item.data?.value
        if (!value?.property) continue
        const row = { timeString: item.data?.timeString, timestamp: item.data?.timestamp, ...value }
        const previous = latest[value.property]
        if (!previous || (row.timestamp || 0) >= (previous.timestamp || 0)) latest[value.property] = row
      }
      propertyValue.value = { ...unref(propertyValue), ...latest }
      subRef.value = subscribeDeviceProperties(deviceId, productId, properties, value => {
        if (!isCurrent()) return
        messageCache.set(value.property, { ...value, value }); throttleFn()
      })
    } catch (reason) {
      if (isCurrent()) { failed.value = true; failureDetail.value = reason instanceof Error ? reason.message : '' }
      throw reason
    } finally { if (isCurrent()) loading.value = false }
  }
  watch([() => instanceStore.current.id, () => instanceStore.current.productId], clear, { flush: 'sync' })
  onDeactivated(() => { active = false; clear() })
  onActivated(() => {
    if (active) return
    active = true
    const version = dashboardRequest
    void nextTick(() => { if (!disposed && active && version === dashboardRequest) void getDashboard().catch(() => {}) })
  })
  onUnmounted(() => { disposed = true; clear() })
  return { loading, error, propertyValue, subRef, getDashboard, clear, messageCache }
}
