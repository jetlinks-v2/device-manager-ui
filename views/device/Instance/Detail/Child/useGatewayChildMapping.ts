import { computed, onMounted, onScopeDispose, watch } from 'vue'
import dayjs from 'dayjs'
import { isSaaS } from '@jetlinks-web-core/utils/consts'
import type { ConditionFilterLegacySearchPayload } from '@jetlinks-web-core/components/ConditionFilter'
import { useChildMappingState } from './useChildMappingState'
import { useChildMappingQueries } from './useChildMappingQueries'
import { useChildMappingMutations } from './useChildMappingMutations'
import { useChildMappingActions } from './useChildMappingActions'
import { useChildMappingLeave } from './useChildMappingLeave'
import type { ChildMappingDevice } from './childMappingTypes'

export interface GatewayChildMappingProps { isRefresh?: object | boolean | number }

/** 网关映射容器组合两侧查询、拖拽、动作与离开确认，所有临时状态由同一会话持有。 */
export function useGatewayChildMapping(props: GatewayChildMappingProps) {
  const state = useChildMappingState(), queries = useChildMappingQueries(state)
  const mutations = useChildMappingMutations(state, queries.handleRefresh)
  const leave = useChildMappingLeave(state, mutations.onSaveAll)
  const actions = useChildMappingActions(state, mutations.onSaveAll, leave.TabsChange)
  const statusMap = new Map<string, 'warning' | 'error' | 'success'>([['notActive', 'warning'], ['offline', 'error'], ['online', 'success']])
  const stateMap = computed(() => new Map([
    ['success', { text: state.$t('Child.data.449454-0'), status: 'success' }],
    ['error', { text: state.$t('Child.data.449454-1'), status: 'error' }],
    ['warning', { text: state.$t('Child.data.449454-2'), status: 'warning' }],
    ['none', { text: state.$t('Child.data.449454-3'), status: 'default' }],
  ]))
  const columns = computed(() => [
    ...['id', 'name', 'productName', 'registryTime', 'describe', 'state'].map((dataIndex, index) => ({ title: state.$t(`Child.data.449454-${index + 4}`), dataIndex, key: dataIndex, scopedSlots: true,
      ...(dataIndex === 'describe' ? { width: 100 } : dataIndex === 'state' ? { width: 150 } : {}) })),
    { title: state.$t('Child.data.449454-10'), key: 'action', fixed: 'right', width: 350, scopedSlots: true },
  ])
  const tableColumns = computed(() => state.edgeMapping.value
    ? columns.value
    : columns.value.filter(column => column.key !== 'state' && column.key !== 'action'))
  const timers = new Set<ReturnType<typeof setTimeout>>()
  function onSelectChange(keys: (string | number)[]) { state._selectedRowKeys.value = keys.map(String) }
  function handleRow(event: MouseEvent, record: unknown) {
    event.preventDefault()
    if (!record || typeof record !== 'object' || !('id' in record)) return
    const row = state._dataSource.value.find(item => item.id === record.id)
    if (row) { state._customRow.value = row; state.menuVisible.value = true }
  }
  function handleVisible(open: boolean) { state.menuVisible.value = open; state._customRow.value = { id: '' } }
  function onChange(checked: unknown) { if (checked) void mutations.onSaveAll() }
  function onFold() { state.fold.value = !state.fold.value }
  function onClose() {
    state.createVisible.value = false; state.bindVisible.value = false; state.actionRef.visible = false
    state._selectedRowKeys.value = []; state.actionRef.batch = false; state.isMap.value = false; state.editStatus.value = false
    queries.handleRefresh()
  }
  function onDetail(row: ChildMappingDevice) {
    const id = state.detail.value.id
    const timer = setTimeout(() => { timers.delete(timer); if (state.detail.value.id === id) { state.edgeVisible.value = true; state.edgeCurrent.value = row } }, 300)
    timers.add(timer)
  }
  function onSearch(query: ConditionFilterLegacySearchPayload) { leave.TabsChange(() => { state._selectedRowKeys.value = []; state.params.value = query; void queries.handleSearch(query) }) }
  function onRightSearch(query: ConditionFilterLegacySearchPayload) { leave.TabsChange(() => { state.rightSearchTerms.value = query.terms || []; void queries.getNoMapping() }) }
  function onJump(id: string) { leave.TabsChange(() => { state.isToDetail.value = true; state.childContext.openDevice(id) }) }
  watch(() => props.isRefresh, queries.handleRefresh)
  // 边端能力可能晚于首屏数据到达，切换模式时清空旧选择和草稿，重新读取当前设备。
  watch([() => state.detail.value.id, state.edgeMapping], () => {
    state._checked.value = true; state.menuVisible.value = false; state.actionRef.visible = false; state.bindVisible.value = false
    timers.forEach(timer => clearTimeout(timer)); timers.clear()
    state.editStatus.value = false; state._selectedRowKeys.value = []; state._customRow.value = { id: '' }; state._drop.value = { id: '' }
    state._dataSource.value = []; state.edgeList.value = []; state._edgeInitList.value = []; state._dropList.value = []; state._bindInitList.value = []
    state.saving.value = false; state.dropLoading.value = false
    queries.handleRefresh()
  })
  onMounted(() => { if (state.detail.value.id) queries.handleRefresh() })
  onScopeDispose(() => { timers.forEach(timer => clearTimeout(timer)); timers.clear() })
  return { ...state, ...queries, ...mutations, ...actions, ...leave, dayjs, isSaaS, statusMap, stateMap, tableColumns,
    onSelectChange, handleRow, handleVisible, onChange, onFold, onClose, onDetail, onSearch, onRightSearch, onJump }
}
