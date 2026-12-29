import { ref } from 'vue'
import type { LegacyDeviceContext } from './legacyDeviceList.types'
import type { DeviceInstance } from '../typings'

/** 表格与卡片共享唯一选中集合，切换批量模式按原行为清空选择。 */
export function useLegacyDeviceSelection(context: LegacyDeviceContext) {
  const isCheck = ref(false)
  const onSelectChange = (item: DeviceInstance, selected: boolean) => {
    const ids = new Set(context.selected.value)
    if (selected) ids.add(item.id)
    else ids.delete(item.id)
    context.selected.value = [...ids]
  }
  const selectAll = (selected: boolean, _rows: DeviceInstance[], changed: DeviceInstance[]) => {
    const ids = new Set(context.selected.value)
    changed.forEach(item => { if (selected) ids.add(item.id); else ids.delete(item.id) })
    context.selected.value = [...ids]
  }
  const handleClick = (item: DeviceInstance) => {
    if (isCheck.value) onSelectChange(item, !context.selected.value.includes(item.id))
    else context.handleView(item.id)
  }
  return { isCheck, onSelectChange, selectAll, handleClick, onCheckChange: () => { context.selected.value = [] } }
}
