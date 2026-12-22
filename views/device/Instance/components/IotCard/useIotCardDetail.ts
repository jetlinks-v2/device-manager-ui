import { onScopeDispose, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useMenuStore } from '@jetlinks-web-core/store'
import { onlyMessage } from '@jetlinks-web/utils'
import { queryDeactivate, queryDetailById, query } from '../../../../../api/iot-card/cardManagement'
import { getPositionById, queryLocationById } from '@device-manager-ui/api/iot-card/realtimePositioning'
import { useIotCardTraffic } from './useIotCardTraffic'
import type { IotNetworkCard, IotCardLocation } from './iotCardTypes'
export interface IotCardDetailProps { type?: string; deviceId?: string }

/** 设备关联物联卡与旧独立物联卡入口共享读取会话，明细与定位分别隔离旧响应。 */
export function useIotCardDetail(props: IotCardDetailProps) {
  const { t: $t } = useI18n(), route = useRoute(), menuStore = useMenuStore()
  const cardId = ref<string>(), visible = ref(false), current = ref<IotNetworkCard>({}), saveType = ref('')
  const detail = ref<IotNetworkCard>({}), marks = ref<IotCardLocation[]>([]), loading = ref(false), detailLoading = ref(false), failed = ref(false)
  const deactivateData = reactive({ show: false, tip: '' }), sync = reactive({ visible: false, data: {} as IotNetworkCard })
  const traffic = useIotCardTraffic(cardId)
  let version = 0, positionVersion = 0, disposed = false
  const accepts = (current: number) => !disposed && current === version
  async function getDetail() {
    const id = cardId.value, generation = version
    if (!id) return
    detailLoading.value = true; failed.value = false; deactivateData.show = false; deactivateData.tip = ''
    try {
      const response = await queryDetailById(id)
      if (!accepts(generation) || cardId.value !== id) return
      if (!response.success) throw new Error('card-detail')
      detail.value = response.result || {}
      if (detail.value.cardStateType?.value === 'deactivate' && detail.value.operatorName === 'onelink') {
        deactivateData.show = true
        try {
          const reason = await queryDeactivate(id)
          if (accepts(generation) && reason.success && reason.result?.message) deactivateData.tip = String(reason.result.message)
        } catch { /* 停机原因失败时保留已取得的物联卡资料。 */ }
      }
      if (accepts(generation) && detail.value.platformType?.value !== 'unicom') void getPositionsHistory(id)
    } catch { if (accepts(generation)) failed.value = true }
    finally { if (accepts(generation)) detailLoading.value = false }
  }
  async function loadPosition(id: string, active: boolean) {
    const current = ++positionVersion, generation = version
    loading.value = true
    if (!active) marks.value = []
    try {
      const response = active ? await getPositionById(id) : await queryLocationById(id)
      if (!accepts(generation) || current !== positionVersion || cardId.value !== id) return
      marks.value = response.success && response.result?.error === false ? [response.result] : []
      if (active && !marks.value.length) onlyMessage($t('RealtimePositioning.index.390590-14'), 'error')
    } catch { if (accepts(generation) && current === positionVersion) onlyMessage($t('Product.directory.loadFailed'), 'error') }
    finally { if (accepts(generation) && current === positionVersion) loading.value = false }
  }
  const getPositions = (id: string | undefined) => id ? loadPosition(id, true) : Promise.resolve()
  const getPositionsHistory = (id: string) => loadPosition(id, false)
  function openEdit() { current.value = { ...detail.value }; saveType.value = 'edit'; visible.value = true }
  function saveChange(saved: boolean) { visible.value = false; current.value = {}; if (saved) void getDetail() }
  function onSyncRecord() { sync.data = detail.value; sync.visible = true }
  function onClick() { if (detail.value.poolId) menuStore.jumpPage('iot-card/TrafficPoolManagement/Detail', { params: { id: detail.value.poolId } }) }
  async function initialize() {
    const generation = ++version
    positionVersion++; cardId.value = undefined; detail.value = {}; marks.value = []; failed.value = false
    detailLoading.value = true
    try {
      const id = props.deviceId || (typeof route.params.id === 'string' ? route.params.id : '')
      if (props.type === 'device') {
        if (!id) return
        const response = await query({ terms: [{ column: 'deviceId', termType: 'eq', value: id }] })
        if (!accepts(generation)) return
        if (!response.success) throw new Error('device-card')
        cardId.value = response.result?.data?.[0]?.id
      } else cardId.value = id || undefined
      if (accepts(generation) && cardId.value) await getDetail()
    } catch { if (accepts(generation)) failed.value = true }
    finally { if (accepts(generation)) detailLoading.value = false }
  }
  watch(() => [props.type, props.deviceId, route.params.id], () => { void initialize() }, { immediate: true })
  onScopeDispose(() => { disposed = true; version++; positionVersion++ })
  return { ...traffic, $t, cardId, visible, current, saveType, detail, marks, loading, detailLoading, failed, deactivateData, sync,
    getDetail, getPositions, getPositionsHistory, openEdit, saveChange, onSyncRecord, onClick, initialize }
}
