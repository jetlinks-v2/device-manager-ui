import { onScopeDispose, provide, ref, watch, type Ref } from 'vue'
import { getUnit } from '../../../../../../api/instance'
import { METADATA_UNIT } from '../../../../../../components/Metadata/consts'
interface UnitRecord { id: string; description: string; symbol?: string }
interface UnitOption { label: string; value: string; symbol?: string }
let pending: ReturnType<typeof getUnit> | undefined

/** 同时挂载的编辑器合并单位字典请求，请求结束即释放，避免跨会话永久缓存。 */
function requestUnits() {
  if (!pending) pending = getUnit().finally(() => { pending = undefined })
  return pending
}
function useUnitOptions() {
  const unitOptions = ref<UnitOption[]>([]), loading = ref(false), error = ref('')
  let disposed = false
  const load = async () => {
    if (loading.value) return
    loading.value = true
    error.value = ''
    try {
      const result = await requestUnits()
      if (disposed) return
      if (result.success || result.status === 200) unitOptions.value = result.result.map((item: UnitRecord) => ({ label: item.description, value: item.id, symbol: item.symbol }))
      else error.value = 'ThingModelEditor.saveFailed'
    } catch (reason) { if (!disposed) error.value = reason instanceof Error ? reason.message : 'ThingModelEditor.saveFailed' }
    finally { if (!disposed) loading.value = false }
  }
  onScopeDispose(() => { disposed = true })
  return { unitOptions, loading, error, load }
}
/** 旧值类型弹层只在数值类型首次出现时加载单位。 */
export function useUnit(type: Ref<string>) {
  const state = useUnitOptions()
  watch(type, value => { if (['float', 'double', 'int', 'long'].includes(value) && !state.unitOptions.value.length) void state.load() }, { immediate: true })
  return state
}
/** 完整物模型编辑器向递归字段共享同一份单位字典。 */
export function useSaveUnit() {
  const state = useUnitOptions()
  provide(METADATA_UNIT, state.unitOptions)
  void state.load()
  return state
}
