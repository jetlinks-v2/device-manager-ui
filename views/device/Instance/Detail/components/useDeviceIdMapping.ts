import { computed, onActivated, onDeactivated, onScopeDispose, ref, watch } from 'vue'
import { useInstanceStore } from '../../../../../store/instance'
import { detail } from '../../../../../api/instance'
import { loadDeviceMappingContext } from '../../../../../services/inklingDevice'

export interface DeviceIdMappingTarget {
  id: string
  accessId?: string
  accessProvider?: string
}

export interface DeviceIdMappingProps {
  device?: DeviceIdMappingTarget
  canUpdate?: boolean
}

/**
 * 入口持有映射状态与开窗意图。首次、换目标、恢复、点击和保存后都重读当前映射。
 * 目标变化、停用或卸载同步关窗并使查询和旧详情刷新失效；恢复只读状态，权限恢复不重放编辑。
 * 统一详情显式传入设备并通过 saved 刷新，传统页头与 Info 共用实例 Store。
 */
export function useDeviceIdMapping(props: DeviceIdMappingProps, saved: (deviceId: string) => void) {
  const instanceStore = useInstanceStore()
  const target = computed(() => props.device ?? instanceStore.current)
  const isPluginGateway = computed(() => target.value?.accessProvider === 'plugin_gateway')
  const inkingVisible = ref(false)
  const inklingDeviceId = ref<string>()
  const channelId = ref<string>()
  const loading = ref(false)
  const loadFailed = ref(false)
  let version = 0
  let editVersion = 0
  let refreshVersion = 0
  let active = true
  let disposed = false
  const targetKey = () => JSON.stringify([!!props.device, target.value?.id, target.value?.accessId, target.value?.accessProvider])
  const current = (request: number, key: string) => active && !disposed && request === version && key === targetKey()

  // === 1. 状态读取与编辑权限分开。撤权不阻断只读回显，但同一次点击不能跨过撤权再授权。 ===
  async function queryInkling(open = false) {
    if (!active || disposed) return
    const request = ++version
    const edit = editVersion
    const key = targetKey()
    const { id, accessId } = target.value
    inklingDeviceId.value = undefined
    channelId.value = undefined
    loadFailed.value = false
    loading.value = false
    if (!isPluginGateway.value || !id || !accessId) return
    loading.value = true
    try {
      const result = await loadDeviceMappingContext(accessId, id)
      if (!current(request, key)) return
      channelId.value = result.channelId
      inklingDeviceId.value = result.externalId
      if (open && edit === editVersion && props.canUpdate !== false) inkingVisible.value = true
    } catch {
      if (current(request, key)) loadFailed.value = true
    } finally {
      if (current(request, key)) loading.value = false
    }
  }

  function openInklingModal() {
    if (props.canUpdate === false || loading.value || !isPluginGateway.value || inkingVisible.value) return
    return queryInkling(true)
  }

  // === 2. 旧 Store.refresh 在返回前就会改写全局状态，必须把代次检查放在 setCurrent 之前。 ===
  async function saveInkling() {
    if (!active || disposed || props.canUpdate === false) return
    const id = target.value.id
    const key = targetKey()
    const refresh = ++refreshVersion
    const query = version
    const canNotify = () => active && !disposed && refresh === refreshVersion && key === targetKey()
    inkingVisible.value = false
    if (!id) return
    if (!props.device) {
      // PATCH 已成功。仅缺少 success 的旧接口可回退到 200，刷新失败仍通知 Info。
      const response = await detail(id).catch(() => undefined)
      if (!canNotify()) return
      if (response && (response.success === true || (response.success === undefined && response.status === 200))
        && response.result?.id === id) instanceStore.setCurrent(response.result)
    }
    if (!canNotify()) return
    saved(id)
    // 同设备重开已发起更新的映射查询，不能吞掉本次通知，也不能再清空新编辑器的初值。
    if (canNotify() && query === version) await queryInkling()
  }

  // 同一轮更新内 A → B → A 也必须经过失效点，不能只比较最终键。
  watch(targetKey, () => {
    refreshVersion++
    inkingVisible.value = false
    void queryInkling()
  }, { immediate: true, flush: 'sync' })
  watch(() => props.canUpdate, allowed => {
    if (allowed === false) {
      editVersion++
      inkingVisible.value = false
    }
  }, { flush: 'sync' })
  function deactivate() {
    active = false
    refreshVersion++
    version++
    inkingVisible.value = false
    loading.value = false
  }
  onDeactivated(deactivate)
  onActivated(() => {
    if (active || disposed) return
    active = true
    void queryInkling()
  })
  onScopeDispose(() => {
    disposed = true
    deactivate()
  })

  return { target, isPluginGateway, inkingVisible, inklingDeviceId, channelId, loading, loadFailed, openInklingModal, saveInkling }
}
