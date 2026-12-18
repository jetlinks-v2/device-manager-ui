import { inject, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Modal } from 'ant-design-vue'
import { onlyMessage } from '@jetlinks-web/utils'
import { mergeObjectArrays } from '@jetlinks-web-core/utils'
import { _delete, _deploy, _undeploy, detail } from '../../../../api/instance'
import type { DeviceInstance, ActionsType } from '../typings'
import type { LegacyDeviceContext, LegacyDeviceExtensions } from './legacyDeviceList.types'

/** 单设备动作保留原状态/确认与扩展合并契约，失败和关闭总能释放删除锁。 */
export function useLegacyDeviceActions(context: LegacyDeviceContext) {
  const { t } = useI18n(), extensions = inject<LegacyDeviceExtensions>('getActions', {})
  const deleting = ref(false), busy = ref(new Set<string>())
  let disposed = false, dialog: ReturnType<typeof Modal.confirm> | undefined
  const mutateState = async (record: DeviceInstance) => {
    if (busy.value.has(record.id)) return
    busy.value.add(record.id)
    try {
      const response = await (record.state.value !== 'notActive' ? _undeploy(record.id) : _deploy(record.id))
      if (disposed) return
      if (response.status === 200) { onlyMessage(t('Instance.index.133466-24')); context.table.value?.reload() }
      else onlyMessage(t('Instance.index.133466-25'), 'error')
    } finally { busy.value.delete(record.id) }
  }
  const confirmDelete = async (record: DeviceInstance) => {
    if (deleting.value || record.state.value !== 'notActive') return
    deleting.value = true
    try {
      const response = await detail(record.id)
      if (disposed) return
      dialog = Modal.confirm({ title: t(response.success && response.result?.accessProvider === 'Ctwing' ? 'Instance.index.133466-28' : 'Instance.index.133466-3'),
        onOk: async () => {
          try {
            const deleted = await _delete(record.id)
            if (!disposed && deleted.status === 200) {
              onlyMessage(t('Instance.index.133466-24')); context.selected.value = context.selected.value.filter(id => id !== record.id); context.table.value?.reload()
            } else if (!disposed) onlyMessage(t('Instance.index.133466-25'), 'error')
          } finally { deleting.value = false }
        }, onCancel: () => { deleting.value = false },
      })
    } catch { deleting.value = false }
  }
  const getActions = (record: DeviceInstance, appearance: 'card' | 'table'): ActionsType[] => {
    const activated = record.state?.value !== 'notActive'
    let actions: ActionsType[] = [
      { key: 'view', text: t('Instance.index.133466-20'), tooltip: { title: t('Instance.index.133466-20') }, icon: 'EyeOutlined', onClick: () => context.handleView(record.id) },
      { key: 'update', text: t('Instance.index.133466-21'), tooltip: { title: t('Instance.index.133466-21') }, icon: 'EditOutlined', onClick: () => { context.editing.current.value = record; context.editing.visible.value = true } },
      { key: 'action', text: t(activated ? 'Instance.index.133466-7' : 'Instance.index.133466-22'), disabled: busy.value.has(record.id), tooltip: { title: t(activated ? 'Instance.index.133466-7' : 'Instance.index.133466-22') }, icon: activated ? 'StopOutlined' : 'CheckCircleOutlined',
        popConfirm: { title: t('Instance.index.133466-23', [t(activated ? 'Instance.index.133466-7' : 'Instance.index.133466-22')]), onConfirm: () => mutateState(record) } },
      { key: 'delete', text: t('Instance.index.133466-26'), disabled: activated || deleting.value, tooltip: { title: t(activated ? 'Instance.index.133466-27' : 'Instance.index.133466-26') }, icon: 'DeleteOutlined', onClick: () => { void confirmDelete(record) } },
    ]
    const custom = extensions.getActions?.(record) || []
    if (custom.length) actions = mergeObjectArrays(actions, custom)
    return appearance === 'card' ? actions.filter(action => action.key !== 'view') : actions
  }
  onScopeDispose(() => { disposed = true; dialog?.destroy() })
  return { getActions }
}
