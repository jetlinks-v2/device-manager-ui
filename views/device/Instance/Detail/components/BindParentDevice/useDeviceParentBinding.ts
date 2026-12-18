import { computed, onScopeDispose, ref, type PropType, type ExtractPropTypes, type SetupContext } from 'vue'
import { query, bindDevice } from '../../../../../../api/instance'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import dayjs from 'dayjs'
import { useI18n } from 'vue-i18n'
import type { ConditionFilterLegacySearchPayload } from '@jetlinks-web-core/components/ConditionFilter'
export const DeviceParentBindingProps = { data: { type: Object as PropType<{ id?: string }>, default: () => ({}) } } as const
export type DeviceParentBindingProps = ExtractPropTypes<typeof DeviceParentBindingProps>
export type DeviceParentBindingEvents = ['cancel', 'ok']

/** 网关候选沿原范围请求，绑定使用当前子设备与已选网关快照，失败保留选择。 */
export function useDeviceParentBinding(props: Readonly<DeviceParentBindingProps>, emit: SetupContext<DeviceParentBindingEvents>['emit']) {
  const { t: $t } = useI18n(), bindDeviceRef = ref<{ reload?: () => void }>(), params = ref<ConditionFilterLegacySearchPayload>({ terms: [] })
  const _selectedRowKeys = ref<string[]>([]), btnLoading = ref(false), failed = ref(false)
  const statusMap = new Map<string, 'success' | 'error' | 'warning'>([['online', 'success'], ['offline', 'error'], ['notActive', 'warning']])
  let disposed = false, version = 0
  const defaultParams = {
      terms: [
          {
              column: 'productId$product-info',
              value: [
                  {
                      column: 'deviceType',
                      termType: 'eq',
                      value: 'gateway',
                  },
              ],
          },
      ],
  };
  const columns = computed(() => [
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
          title: $t('BindParentDevice.index.692574-1'),
          dataIndex: 'name',
          key: 'name',
          ellipsis: true,
          search: {
              type: 'string',
          },
      },
      {
          title: $t('BindParentDevice.index.692574-2'),
          dataIndex: 'productName',
          key: 'productName',
          search: {
              type: 'string',
          },
      },
      {
          title: $t('BindParentDevice.index.692574-3'),
          dataIndex: 'registryTime',
          key: 'registryTime',
          scopedSlots: true,
          search: {
              type: 'date',
          },
      },
      {
          title: $t('BindParentDevice.index.692574-4'),
          dataIndex: 'state',
          key: 'state',
          scopedSlots: true,
          search: {
              type: 'select',
              options: [
                  { label: $t('BindParentDevice.index.692574-5'), value: 'notActive' },
                  { label: $t('BindParentDevice.index.692574-6'), value: 'offline' },
                  { label: $t('BindParentDevice.index.692574-7'), value: 'online' },
              ],
          },
      },
  ]);
  function handleSearch(query: ConditionFilterLegacySearchPayload) { params.value = query }
  function onSelectChange(keys: string[]) { _selectedRowKeys.value = [...keys] }
  async function handleOk() {
    if (btnLoading.value) return
    const parentId = _selectedRowKeys.value[0], id = props.data?.id, current = version
    if (!parentId) { onlyMessage($t('BindParentDevice.index.692574-8'), 'warning'); return }
    if (!id) return
    btnLoading.value = true; failed.value = false
    try {
      const response = await bindDevice(parentId, [id])
      if (disposed || current !== version || props.data?.id !== id) return
      if (response.status !== 200) throw new Error('parent-device-bind')
      emit('ok', parentId); onlyMessage($t('BindParentDevice.index.692574-9'))
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) btnLoading.value = false }
  }
  function handleCancel() { version++; emit('cancel', false) }
  onScopeDispose(() => { disposed = true; version++ })
  return { query, dayjs, $t, bindDeviceRef, params, _selectedRowKeys, btnLoading, statusMap, defaultParams, columns, handleSearch, onSelectChange, handleOk, handleCancel, failed }
}
