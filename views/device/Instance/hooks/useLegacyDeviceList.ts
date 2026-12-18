import { onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import { useRouterParams } from '@jetlinks-web/hooks'
import { deviceListQueryContext, queryDetails as requestDevices } from '../../../../api/instance'
import { prepareLegacyDeviceSearch } from '../../../../utils/deviceLegacyQuery'
import { useLegacyDeviceColumns } from './useLegacyDeviceColumns'
import { useLegacyDeviceActions } from './useLegacyDeviceActions'
import { useLegacyDeviceBatch } from './useLegacyDeviceBatch'
import { useLegacyDeviceSelection } from './useLegacyDeviceSelection'
import type { DeviceQueryParams } from '../../../../api/device'
import type { DeviceInstance } from '../typings'
import type { LegacyDeviceContext, LegacyDeviceTable } from './legacyDeviceList.types'
interface LegacyDeviceResponse { status: number; success?: boolean; result: { data: DeviceInstance[]; total: number; pageIndex?: number; pageSize?: number } }

/** 旧列表页面只持有组合所需的会话状态，请求由 ProTable 调度，避免额外初始化查询。 */
export function useLegacyDeviceList() {
  const { t } = useI18n(), menu = useMenuStore(), router = useRouterParams()
  const instanceRef = ref<LegacyDeviceTable>(), params = ref<DeviceQueryParams>({}), _selectedRowKeys = ref<string[]>([])
  const visible = ref(false), current = ref<Partial<DeviceInstance>>({}), requestError = ref('')
  const handleView = (id: string) => menu.jumpPage('device/Instance/Detail', { params: { id } })
  const context: LegacyDeviceContext = { table: instanceRef, selected: _selectedRowKeys, params, editing: { visible, current }, handleView }
  const { columns } = useLegacyDeviceColumns(params), actions = useLegacyDeviceActions(context), batch = useLegacyDeviceBatch(context), selection = useLegacyDeviceSelection(context)
  let disposed = false, generation = 0
  const queryDetails = async (query: DeviceQueryParams): Promise<LegacyDeviceResponse> => {
    const version = ++generation
    requestError.value = ''
    try { return await requestDevices(query) }
    catch (reason) {
      if (!disposed && version === generation) requestError.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed')
      throw reason
    }
  }
  const handleAdd = () => { current.value = {}; visible.value = true }
  const onRefresh = () => instanceRef.value?.reload()
  watch(() => router.params.value?.type, type => { if (type === 'add') handleAdd(); if (type === 'import') batch.importVisible.value = true }, { immediate: true })
  onScopeDispose(() => { disposed = true; generation++ })
  return { $t: t, instanceRef, params, _selectedRowKeys, visible, current, columns, requestError, queryDetails, deviceListQueryContext,
    ...actions, ...batch, ...selection, handleAdd, onRefresh,
    saveBtn: () => { visible.value = false; onRefresh() }, handleSearch: (query: DeviceQueryParams) => { params.value = prepareLegacyDeviceSearch(query) } }
}
