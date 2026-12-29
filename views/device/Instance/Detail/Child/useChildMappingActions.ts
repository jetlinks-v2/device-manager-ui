import { computed } from 'vue'
import { isSaaS } from '@jetlinks-web-core/utils/consts'
import type { ChildMappingState } from './useChildMappingState'
import type { ChildMappingAction, ChildMappingDevice } from './childMappingTypes'

interface ChildMappingMenuAction { key: string; text: string; tooltip: { title: string }; disabled: boolean; icon: string; popConfirm?: { title: string }; onClick: () => unknown }

/** 同一声明描述单行与批量动作；映射差异通过显式参数传递，保留原禁用条件。 */
export function useChildMappingActions(state: ChildMappingState, saveAll: (callback?: unknown) => Promise<boolean | void>, beforeLeave: (next: () => void) => void) {
  const { $t, detail, menuVisible, actionRef, isMap, _selectedRowKeys, _customRow, _checked, bindVisible, createVisible } = state
  function openAction(type: ChildMappingAction, rows: string[], mapped: boolean, batch: boolean) {
    menuVisible.value = false; actionRef.visible = true; actionRef.type = type; actionRef.rows = rows; actionRef.batch = batch; isMap.value = mapped
  }
  function getActions(type: 'batch' | 'action', data: Partial<ChildMappingDevice>): ChildMappingMenuAction[] {
    const online = detail.value.state?.value === 'online'
    if (type === 'batch') {
      const definitions: { key: ChildMappingAction; message: string; icon: string }[] = [
        { key: 'unbind', message: 'Child.index.135369-30', icon: 'DisconnectOutlined' },
        { key: 'undeploy', message: 'Child.index.135369-31', icon: 'StopOutlined' },
        { key: 'deploy', message: 'Child.index.135369-32', icon: 'CheckCircleOutlined' },
        { key: 'delete', message: 'Child.index.135369-33', icon: 'DeleteOutlined' },
      ]
      return definitions.map(item => ({ key: item.key, text: $t(item.message), tooltip: { title: $t(online ? item.message : 'Child.index.135369-26') }, disabled: !online, icon: item.icon,
        onClick: () => {
          // 手动模式先保存映射，弹窗仍使用点击时选中的设备。
          const rows = [..._selectedRowKeys.value]
          const next = () => openAction(item.key, rows, item.key !== 'unbind', true)
          if (_checked.value) next()
          else void saveAll(next)
        } }))
    }
    const active = data.state?.value !== 'notActive'
    return [
      { key: 'view', text: $t('Child.index.135369-25'), tooltip: { title: $t(online ? 'Child.index.135369-25' : 'Child.index.135369-26') }, disabled: !online, icon: 'DisconnectOutlined',
        onClick: () => openAction('unbind', [_customRow.value.id], false, false) },
      { key: 'action', text: $t(active ? 'Child.index.135369-11' : 'Child.index.135369-27'), tooltip: { title: $t(!online ? 'Child.index.135369-26' : active ? 'Child.index.135369-11' : 'Child.index.135369-27') }, disabled: !online, icon: active ? 'StopOutlined' : 'CheckCircleOutlined',
        onClick: () => openAction(active ? 'undeploy' : 'deploy', [_customRow.value.id], data.MappingStatus === 'success', false) },
      { key: 'delete', text: $t('Child.index.135369-28'), tooltip: { title: $t(!online ? 'Child.index.135369-26' : active ? 'Child.index.135369-29' : 'Child.index.135369-28') }, disabled: !online || active, icon: 'DeleteOutlined',
        onClick: () => openAction('delete', [_customRow.value.id], data.MappingStatus === 'success', false) },
    ]
  }
  const batchActions = computed(() => getActions('batch', {}))
  const action = computed(() => _selectedRowKeys.value.length ? batchActions.value : getActions('action', _customRow.value))
  function onClick(type: string) { beforeLeave(() => { if (type === 'add') { if (!isSaaS) createVisible.value = true } else bindVisible.value = true }) }
  return { action, batchActions, onClick }
}
