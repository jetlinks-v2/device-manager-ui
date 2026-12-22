import { computed, onScopeDispose, ref, watch } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import dayjs from 'dayjs'
import { query, unbindDevice, unbindBatchDevice, deleteDeviceMapping } from '../../../../../api/instance'
import { useInstanceStore } from '../../../../../store/instance'
import { storeToRefs } from 'pinia'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { useI18n } from 'vue-i18n'
import { useMenuStore } from '@jetlinks-web-core/store'
import type { ChildDeviceChoice, ChildDevicePageQuery } from './childDeviceTypes'

/** 子设备查询由 ProTable 管理，解绑命令持有当前宿主与已选 ID 的快照。 */
export function useDeviceChildren() {
  const { t: $t } = useI18n(), instanceStore = useInstanceStore(), { detail } = storeToRefs(instanceStore), menuStore = useMenuStore()
  const childDeviceRef = ref<{ reload: () => void }>(), params = ref<ChildDevicePageQuery>({})
  const _selectedRowKeys = ref<string[]>([]), _current = ref<Partial<ChildDeviceChoice>>({}), parentIds = computed(() => [detail.value.id])
  const visible = ref(false), childVisible = ref(false), busy = ref(false), failed = ref(false)
  const statusMap = new Map<string, 'success' | 'error' | 'warning'>([['online', 'success'], ['offline', 'error'], ['notActive', 'warning']])
  let version = 0, disposed = false
  const columns = computed(() => [
      {
          title: 'ID',
          dataIndex: 'id',
          key: 'id',
          ellipsis: true,
          search: {
              type: 'string',
              defaultTermType: 'eq',
          },
      },
      {
          title: $t('ChildDevice.index.370771-4'),
          dataIndex: 'name',
          key: 'name',
          ellipsis: true,
          search: {
              type: 'string',
          },
      },
      {
          title: $t('ChildDevice.index.370771-5'),
          dataIndex: 'productName',
          key: 'productName',
          search: {
              type: 'string',
          },
      },
      {
          title: $t('ChildDevice.index.370771-6'),
          dataIndex: 'registryTime',
          key: 'registryTime',
          scopedSlots: true,
          search: {
              type: 'date',
          },
      },
      {
          title: $t('ChildDevice.index.370771-7'),
          dataIndex: 'state',
          key: 'state',
          scopedSlots: true,
          search: {
              type: 'select',
              options: [
                  { label: $t('ChildDevice.index.370771-8'), value: 'notActive' },
                  { label: $t('ChildDevice.index.370771-9'), value: 'offline' },
                  { label: $t('ChildDevice.index.370771-10'), value: 'online' },
              ],
          },
      },
      {
          title: $t('ChildDevice.index.370771-11'),
          dataIndex: 'describe',
          key: 'describe',
          ellipsis: true,
          search: {
              type: 'string',
          },
      },
      {
          title: $t('ChildDevice.index.370771-12'),
          key: 'action',
          fixed: 'right',
          width: 200,
          scopedSlots: true,
      },
  ]);
  async function unbind(ids: string[]) {
    if (!ids.length || busy.value) return
    const parentId = detail.value.id, current = version
    if (!parentId) return
    busy.value = true; failed.value = false
    try {
      // 边端设备映射与云端父子关系属于同一确认动作，失败保持选择供重试。
      if (instanceStore.current.accessProvider === 'official-edge-gateway') {
        const mapped = await deleteDeviceMapping(parentId, { ids })
        if (!mapped.success) throw new Error('device-mapping')
      }
      const response = ids.length === 1 ? await unbindDevice(parentId, ids[0], {}) : await unbindBatchDevice(parentId, ids)
      if (disposed || current !== version || detail.value.id !== parentId) return
      if (response.status !== 200) throw new Error('device-unbind')
      _selectedRowKeys.value = _selectedRowKeys.value.filter(id => !ids.includes(id))
      childDeviceRef.value?.reload(); onlyMessage($t('ChildDevice.index.370771-17'))
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) busy.value = false }
  }
  function getActions(record: Partial<ChildDeviceChoice>) {
    const id = record?.id
    if (!id) return []
    return [
      { key: 'view', text: $t('ChildDevice.index.370771-13'), tooltip: { title: $t('ChildDevice.index.370771-13') }, icon: 'EyeOutlined', onClick: () => menuStore.jumpPage('device/Instance/Detail', { params: { id } }) },
      { key: 'action', text: $t('ChildDevice.index.370771-14'), tooltip: { title: $t('ChildDevice.index.370771-14') }, icon: 'DisconnectOutlined', disabled: busy.value,
        popConfirm: { title: $t('ChildDevice.index.370771-2'), okText: $t('ChildDevice.index.370771-15'), cancelText: $t('ChildDevice.index.370771-16'), onConfirm: () => unbind([id]) } },
      { key: 'update', text: $t('ChildDevice.index.370771-18'), tooltip: { title: $t('ChildDevice.index.370771-18') }, icon: 'EditOutlined', onClick: () => { _current.value = { ...record, id }; childVisible.value = true } },
    ]
  }
  function handleSearch(query: ChildDevicePageQuery) { params.value = query }
  function onSelectChange(keys: string[]) { _selectedRowKeys.value = [...keys] }
  function cancelSelect() { _selectedRowKeys.value = [] }
  function handleUnBind() { if (_selectedRowKeys.value.length) return unbind([..._selectedRowKeys.value]); onlyMessage($t('ChildDevice.index.370771-19'), 'warning') }
  function closeBindDevice(saved: boolean) { visible.value = false; if (saved) childDeviceRef.value?.reload() }
  function closeChildSave(saved?: boolean) { childVisible.value = false; if (saved) childDeviceRef.value?.reload() }
  watch(() => detail.value.id, () => { version++; _selectedRowKeys.value = []; childDeviceRef.value?.reload() })
  onScopeDispose(() => { disposed = true; version++ })
  const [DefineEmptyCreateAction1, EmptyCreateButtonAction1] = createReusableTemplate()
  const [DefineEmptyCreateAction2, EmptyCreateButtonAction2] = createReusableTemplate()
  return { query, dayjs, $t, instanceStore, detail, childVisible, statusMap, childDeviceRef, params, _selectedRowKeys, visible, _current, parentIds, columns,
    getActions, handleSearch, onSelectChange, cancelSelect, handleUnBind, closeBindDevice, closeChildSave, busy, failed,
    DefineEmptyCreateAction1, EmptyCreateButtonAction1, DefineEmptyCreateAction2, EmptyCreateButtonAction2 }
}
