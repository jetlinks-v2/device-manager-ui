import { computed, onScopeDispose, ref, watch, type ExtractPropTypes } from 'vue'
import dayjs from 'dayjs'
import { useInstanceStore } from '../../../../../store/instance'
import { useProductStore } from '../../../../../store/product'
import { queryPaginateNot, historyPaginateNot } from '../../../../../api/firmware'
interface FirmwareRecord { id: string; name?: string; description?: string; signMethod?: string; createTime?: string | number; version?: string }
export const DeviceFirmwareProps = { type: { type: String, default: 'device' } } as const
export type DeviceFirmwareProps = ExtractPropTypes<typeof DeviceFirmwareProps>

/** 固件列表按产品读取，设备详情再按升级历史关联过滤，不快照解构共享 Store。 */
export function useDeviceFirmware(props: Readonly<DeviceFirmwareProps>) {
  const instance = useInstanceStore(), product = useProductStore()
  const current = computed(() => props.type === 'device' ? instance.current : product.current)
  const productId = computed(() => props.type === 'device' ? instance.current.productId : product.current.id)
  const firmwareList = ref<FirmwareRecord[]>([]), firmwareId = ref(''), visibleTask = ref(false), loading = ref(false), failed = ref(false)
  let version = 0, disposed = false
  async function queryFirmwareList() {
    const id = productId.value, deviceId = current.value.id, generation = ++version
    firmwareList.value = []; loading.value = false
    if (!id) return
    loading.value = true; failed.value = false
    try {
      const response = await queryPaginateNot({ paging: false, sorts: [{ name: 'createTime', order: 'desc' }], terms: [{ terms: [{ type: 'or', value: id, termType: 'eq', column: 'productId' }] }] })
      if (disposed || generation !== version) return
      if (!response.success) throw new Error('firmware')
      const rows: FirmwareRecord[] = response.result || []
      if (props.type === 'device') {
        const history = await historyPaginateNot({ paging: false, sorts: [{ name: 'createTime', order: 'desc' }], terms: [{ terms: [{ column: 'productId', value: id }] }] })
        if (disposed || generation !== version) return
        if (!history.success) throw new Error('firmware-history')
        const records: { firmwareId: string; deviceId: string }[] = history.result || []
        firmwareList.value = rows.filter(firmware => records.some(record => record.firmwareId === firmware.id && record.deviceId === deviceId))
      } else firmwareList.value = rows
    } catch { if (!disposed && generation === version) failed.value = true }
    finally { if (!disposed && generation === version) loading.value = false }
  }
  function showTask(id: string) { firmwareId.value = id; visibleTask.value = true }
  watch(() => [props.type, current.value.id, productId.value], () => { void queryFirmwareList() }, { immediate: true })
  onScopeDispose(() => { disposed = true; version++ })
  return { dayjs, current, productId, firmwareList, firmwareId, visibleTask, showTask, loading, failed, queryFirmwareList }
}
