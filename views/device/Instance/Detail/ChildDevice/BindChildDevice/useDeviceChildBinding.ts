import { computed, onScopeDispose, ref, type ExtractPropTypes, type PropType, type SetupContext } from 'vue'
import { query, bindDevice, queryDeviceMapping, saveDeviceMapping } from '../../../../../../api/instance'
import { queryNoPagingPost } from '@device-manager-ui/api/product'
import dayjs from 'dayjs'
import { useChildDeviceContext } from '../../Child/useChildDeviceContext'
import { onlyMessage } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'
import i18n from '@jetlinks-web-core/locales'
import type { ConditionFilterField, ConditionFilterLegacySearchPayload } from '@jetlinks-web-core/components/ConditionFilter'
import type { ChildDeviceChoice, ChildDevicePageQuery } from '../childDeviceTypes'
export const DeviceChildBindingProps = { parentIds: { type: Array as PropType<string[]>, default: () => [] }, title: { type: String, default: i18n.global.t('BindChildDevice.index.146415-0') } } as const
export type DeviceChildBindingProps = ExtractPropTypes<typeof DeviceChildBindingProps>
export type DeviceChildBindingEvents = ['change']

/** 绑定候选与选择由表格持有，网关映射先保存再绑定，失败保留选择。 */
export function useDeviceChildBinding(_props: Readonly<DeviceChildBindingProps>, emit: SetupContext<DeviceChildBindingEvents>['emit']) {
  const { t: $t } = useI18n(), { detail, edgeMapping } = useChildDeviceContext()
  const bindDeviceRef = ref<{ _dataSource: ChildDeviceChoice[] }>(), params = ref<ConditionFilterLegacySearchPayload>({ terms: [] })
  const _selectedRowKeys = ref<string[]>([]), btnLoading = ref(false), failed = ref(false)
  const statusMap = new Map<string, 'success' | 'error' | 'warning'>([['online', 'success'], ['offline', 'error'], ['notActive', 'warning']])
  let version = 0, disposed = false
  const columns = computed<ConditionFilterField[]>(() => [









      {
          title: 'ID',
          dataIndex: 'id',
          key: 'id',
          ellipsis: true,
          fixed: 'left',
          search: {
              type: 'string',
          },
      },
      {
          title: $t('BindChildDevice.index.146415-1'),
          dataIndex: 'name',
          key: 'name',
          ellipsis: true,
          search: {
              type: 'string',
          },
      },
      {
          title: $t('BindChildDevice.index.146415-2'),
          dataIndex: 'productName',
          key: 'productName',
          ellipsis: true,
          search: {
              type: 'select',
              rename: 'productId',
              options: () =>
                  new Promise((resolve) => {
                      queryNoPagingPost({
                          paging: false,
                          terms: [
                              {
                                  termType: 'eq',
                                  column: 'deviceType',
                                  value: 'childrenDevice',
                              },
                          ],
                      }).then((resp: { result: { id: string; name: string }[] }) => {
                          resolve(
                              resp.result.map((item) => ({
                                  label: item.name,
                                  value: item.id,
                              })),
                          );
                      });
                  }),
          },
      },
      {
          title: $t('BindChildDevice.index.146415-3'),
          dataIndex: 'registryTime',
          key: 'registryTime',
          scopedSlots: true,
          search: {
              type: 'date',
          },
      },
      {
          title: $t('BindChildDevice.index.146415-4'),
          dataIndex: 'state',
          key: 'state',
          scopedSlots: true,
          search: {
              type: 'select',
              options: [
                  { label: $t('BindChildDevice.index.146415-5'), value: 'notActive' },
                  { label: $t('BindChildDevice.index.146415-6'), value: 'offline' },
                  { label: $t('BindChildDevice.index.146415-7'), value: 'online' },
              ],
          },
      },
  ]);
  function handleSearch(query: ConditionFilterLegacySearchPayload) { params.value = query }
  function onSelectChange(record: ChildDeviceChoice, selected: boolean) {
    _selectedRowKeys.value = selected ? [...new Set([..._selectedRowKeys.value, record.id])] : _selectedRowKeys.value.filter(id => id !== record.id)
  }
  function onSelectAll(selected: boolean, _selectedRows: ChildDeviceChoice[], changedRows: ChildDeviceChoice[]) {
    const changed = changedRows.map(row => row.id)
    _selectedRowKeys.value = selected ? [...new Set([..._selectedRowKeys.value, ...changed])] : _selectedRowKeys.value.filter(id => !changed.includes(id))
  }
  function cancelSelect() { _selectedRowKeys.value = [] }
  async function handleOk() {
    if (btnLoading.value) return
    if (!_selectedRowKeys.value.length) { onlyMessage($t('BindChildDevice.index.146415-8'), 'warning'); return }
    const id = detail.value.id, current = version, ids = [..._selectedRowKeys.value]
    if (!id) return
    btnLoading.value = true; failed.value = false
    try {
      if (edgeMapping.value && detail.value.accessProvider === 'official-edge-gateway') {
        const response = await queryDeviceMapping(id)
        if (disposed || current !== version || id !== detail.value.id || !edgeMapping.value) return
        const bindings: { deviceId: string }[] = response.result?.[0] || []
        const info = (bindDeviceRef.value?._dataSource || []).filter(row => ids.includes(row.id) && !bindings.some(binding => binding.deviceId === row.id)).map(row => ({ deviceId: row.id, deviceName: row.name }))
        if (info.length) {
          const mapped = await saveDeviceMapping(id, { info })
          if (!mapped.success) throw new Error('mapping')
        }
      }
      if (disposed || current !== version || id !== detail.value.id) return
      const response = await bindDevice(id, ids)
      if (disposed || current !== version || id !== detail.value.id) return
      if (!response.success) throw new Error('binding')
      emit('change', true); cancelSelect(); onlyMessage($t('BindChildDevice.index.146415-9'))
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) btnLoading.value = false }
  }
  function handleCancel() { version++; emit('change', false) }
  onScopeDispose(() => { disposed = true; version++ })
  return { query, dayjs, $t, detail, handleCancel, selectAll: onSelectAll, bindDeviceRef, params, _selectedRowKeys, btnLoading, failed, statusMap, columns, handleSearch, onSelectChange, onSelectAll, cancelSelect, handleOk }
}
