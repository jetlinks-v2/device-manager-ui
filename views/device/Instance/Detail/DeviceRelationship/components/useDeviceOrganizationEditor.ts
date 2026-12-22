import { computed, onScopeDispose, ref, type PropType, type ExtractPropTypes } from 'vue'
import { useI18n } from 'vue-i18n'
import { bindDeviceToOrgAll } from '@device-manager-ui/api/instance'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { onlyMessage } from '@jetlinks-web/utils'
import { organizationNodes, useDeviceOrganizationDirectory, type DeviceOrganization } from '../organizationDirectory'

export const DeviceOrganizationEditorProps = { bindOrgList: { type: Array as PropType<DeviceOrganization[]>, default: () => [] } } as const
export type DeviceOrganizationEditorProps = ExtractPropTypes<typeof DeviceOrganizationEditorProps>
export type DeviceOrganizationEditorEvents = { (event: 'close'): void; (event: 'save', value: { checkedKeys: { checked: string[]; halfChecked: string[] }; selectedGroups: string[]; batchActions: string[] }): void }

/** 组织授权草稿独立于父列表，保存失败保留选择，关闭后不再报告已过期结果。 */
export function useDeviceOrganizationEditor(props: Readonly<DeviceOrganizationEditorProps>, emit: DeviceOrganizationEditorEvents) {
  const { t } = useI18n(), instanceStore = useInstanceStore(), directory = useDeviceOrganizationDirectory()
  const organizationTree = directory.nodes, loadingOrganization = directory.loading
  const loading = ref(false), searchText = ref(''), failed = ref(false)
  const checkedKeys = ref({ checked: props.bindOrgList.map(item => item.id), halfChecked: [] as string[] })
  const checkedMaps = ref<DeviceOrganization[]>(props.bindOrgList.map(item => ({ ...item, actions: [...(item.actions || [])] })))
  const batchActions = ref<string[]>(['read']), enableBatchActions = ref(false)
  let disposed = false, version = 0
  const actionOptions = computed(() => [
    { label: t('DeviceRelationship.index.710824-8'), value: 'read', disabled: true },
    { label: t('DeviceRelationship.index.710824-9'), value: 'save' },
    { label: t('DeviceRelationship.index.710824-10'), value: 'delete' },
    { label: t('DeviceRelationship.index.710824-11'), value: 'share' },
  ])
  function handleCancel() { version++; emit('close') }
  async function handleOk() {
    if (loading.value) return
    const id = instanceStore.current?.id, current = version
    if (!id) return
    loading.value = true; failed.value = false
    try {
      const payload = checkedMaps.value.map(item => ({ assetType: 'device', targetId: item.id, assetIdList: [id], targetType: 'org', permission: [...(item.actions || [])] }))
      const response = await bindDeviceToOrgAll('device', id, 'org', payload)
      if (disposed || current !== version || instanceStore.current?.id !== id) return
      if (!response.success) throw new Error('organization-bind')
      onlyMessage(t('Product.index.660348-27'))
      emit('save', { checkedKeys: checkedKeys.value, selectedGroups: [], batchActions: batchActions.value })
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.value = false }
  }
  function removeItem(id: string) { checkedMaps.value = checkedMaps.value.filter(item => item.id !== id); checkedKeys.value.checked = checkedKeys.value.checked.filter(key => key !== id) }
  function handleBatchActionsChange(values: unknown[]) {
    if (enableBatchActions.value) checkedMaps.value.forEach(item => { item.actions = values.filter((value): value is string => typeof value === 'string') })
  }
  function handleCheckedKeysChange(_keys: unknown, info: unknown) {
    if (!info || typeof info !== 'object' || !('node' in info) || !info.node || typeof info.node !== 'object' || !('dataRef' in info.node)) return
    const node = organizationNodes([info.node.dataRef])[0]
    if (!node) return
    if ('checked' in info && info.checked) {
      if (!checkedMaps.value.some(item => item.id === node.id)) checkedMaps.value.push({ ...node, actions: enableBatchActions.value ? [...batchActions.value] : ['read'] })
    } else checkedMaps.value = checkedMaps.value.filter(item => item.id !== node.id)
  }
  function handleEnableBatchActionsChange(value: unknown) {
    enableBatchActions.value = value === true
    checkedMaps.value.forEach(item => { item.actions = enableBatchActions.value ? [...batchActions.value] : ['read'] })
  }
  onScopeDispose(() => { disposed = true; version++ })
  return { t, organizationTree, loadingOrganization, loading, searchText, checkedKeys, checkedMaps, batchActions, enableBatchActions, actionOptions,
    handleCancel, handleOk, removeItem, handleBatchActionsChange, handleCheckedKeysChange, handleEnableBatchActionsChange,
    failed, directoryFailed: directory.failed, reloadDirectory: directory.reload }
}
