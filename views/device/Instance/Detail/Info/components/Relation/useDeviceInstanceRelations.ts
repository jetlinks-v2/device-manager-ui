import { computed, ref } from 'vue'
import { useInstanceStore } from '../../../../../../../store/instance'
interface InstanceRelation { objectId?: string; relationName?: string; related?: { id: string; name?: string }[] }
/** 关系阅读从当前实例派生，编辑成功后由原详情刷新入口更新。 */
export function useDeviceInstanceRelations() {
  const instanceStore = useInstanceStore(), visible = ref(false)
  const dataSource = computed<InstanceRelation[]>(() => instanceStore.current?.relations || [])
  async function saveBtn() { visible.value = false; if (instanceStore.current.id) await instanceStore.refresh(instanceStore.current.id) }
  function relatedNames(value: unknown) { return Array.isArray(value) ? value.map(item => item?.name || '').join(',') : '' }
  return { relatedNames, dataSource, visible, saveBtn }
}
