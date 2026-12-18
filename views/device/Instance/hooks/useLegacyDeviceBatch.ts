import { computed, inject, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { mergeObjectArrays } from '@jetlinks-web-core/utils'
import { isSaaS } from '@jetlinks-web-core/utils/consts'
import { batchDeleteDevice, batchUndeployDevice } from '../../../../api/instance'
import { legacyDeviceBatchUrl } from '../../../../api/legacyDeviceBatch'
import type { BatchActionsType } from '@jetlinks-web-core/components/BatchDropdown/types'
import type { LegacyDeviceContext, LegacyDeviceExtensions } from './legacyDeviceList.types'

/** 传统列表批量动作共享当前已提交条件和已选 ID，流式地址继续走 API 层。 */
export function useLegacyDeviceBatch(context: LegacyDeviceContext) {
  const { t } = useI18n(), extensions = inject<LegacyDeviceExtensions>('getActions', {})
  const importVisible = ref(false), exportVisible = ref(false), operationVisible = ref(false), api = ref(''), type = ref(''), busy = ref(false)
  let disposed = false
  const openOperation = (action: 'active' | 'sync') => { type.value = action; api.value = legacyDeviceBatchUrl(action, context.params.value); operationVisible.value = true }
  const activeAllDevice = () => openOperation('active'), syncDeviceStatus = () => openOperation('sync')
  const mutateSelected = async (action: 'delete' | 'disable') => {
    if (busy.value) return
    const ids = [...context.selected.value]
    if (!ids.length) { onlyMessage(t('Instance.index.133466-29'), 'error'); return }
    busy.value = true
    try {
      const response = await (action === 'delete' ? batchDeleteDevice(ids) : batchUndeployDevice(ids))
      if (disposed) return
      if (response.status === 200) {
        const completed = new Set(ids)
        context.selected.value = context.selected.value.filter(id => !completed.has(id))
        onlyMessage(t('Instance.index.133466-24')); context.table.value?.reload()
      } else onlyMessage(t('Instance.index.133466-25'), 'error')
    } finally { if (!disposed) busy.value = false }
  }
  const disabledSelectedDevice = () => mutateSelected('disable')
  const batchActions = computed<BatchActionsType[]>(() => {
    let actions: BatchActionsType[] = [
      { key: 'export', text: t('Instance.index.133466-30'), permission: 'device/Instance:export', icon: 'ExportOutlined', onClick: () => { exportVisible.value = true } },
      { key: 'activeAll', text: t('Instance.index.133466-32'), ghost: true, type: 'primary', permission: 'device/Instance:action', icon: 'CheckCircleOutlined', popConfirm: { title: t('Instance.index.133466-33'), onConfirm: activeAllDevice } },
      { key: 'sync', text: t('Instance.index.133466-34'), ghost: true, type: 'primary', icon: 'SyncOutlined', onClick: syncDeviceStatus },
      { key: 'delete', text: t('Instance.index.133466-35'), danger: true, disabled: busy.value, permission: 'device/Instance:delete', icon: 'DeleteOutlined', selected: { popConfirm: { title: t('Instance.index.133466-36'), onConfirm: () => mutateSelected('delete') } } },
      { key: 'disable', text: t('Instance.index.133466-37'), danger: true, disabled: busy.value, permission: 'device/Instance:action', icon: 'StopOutlined', selected: { popConfirm: { title: t('Instance.index.133466-38'), onConfirm: disabledSelectedDevice } } },
    ]
    if (!isSaaS) actions.unshift({ key: 'import', text: t('Instance.index.133466-31'), permission: 'device/Instance:import', icon: 'ImportOutlined', onClick: () => { importVisible.value = true } })
    if (extensions.batchActions?.length) actions = mergeObjectArrays(actions, extensions.batchActions)
    return actions
  })
  onScopeDispose(() => { disposed = true })
  return { importVisible, exportVisible, operationVisible, api, type, batchActions, activeAllDevice, disabledSelectedDevice }
}
