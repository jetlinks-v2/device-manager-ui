import { computed, ref } from 'vue'
import { useInstanceStore } from '../../../../../../../store/instance'
import { tagDisplayValue, type DeviceInstanceTag } from './deviceTagValues'
/** 标签阅读直接使用当前实例来源，编辑草稿由弹窗单独持有。 */
export function useDeviceInstanceTags() {
  const instanceStore = useInstanceStore(), visible = ref(false)
  const dataSource = computed<DeviceInstanceTag[]>(() => instanceStore.current?.tags || [])
  async function saveBtn() { visible.value = false; if (instanceStore.current.id) await instanceStore.refresh(instanceStore.current.id) }
  return { dataSource, visible, saveBtn, findName: tagDisplayValue }
}
