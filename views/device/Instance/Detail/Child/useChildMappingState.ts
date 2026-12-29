import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useChildDeviceContext } from './useChildDeviceContext'
import type { ConditionFilterLegacySearchPayload, ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import type { ChildMappingAction, ChildMappingDevice } from './childMappingTypes'

/** 两侧列表、映射草稿和弹窗共享一个当前网关会话，其他 hooks 不复制这些状态。 */
export function useChildMappingState() {
  const { t: $t } = useI18n(), childContext = useChildDeviceContext(), { detail, edgeMapping } = childContext
  const _checked = ref(true), _selectedRowKeys = ref<string[]>([]), params = ref<ConditionFilterLegacySearchPayload>({ terms: [] })
  const childDeviceRef = ref<{ reload?: () => void }>(), menuVisible = ref(false), _customRow = ref<ChildMappingDevice>({ id: '' })
  const fold = ref(false), bindVisible = ref(false), createVisible = ref(false), emptyCreateSearch = ref(false)
  const parentIds = computed(() => [detail.value.id])
  const rightSearchTerms = ref<ConditionFilterTerm[]>([])
  const edgeList = ref<ChildMappingDevice[]>([]), _edgeInitList = ref<ChildMappingDevice[]>([])
  const _drop = ref<ChildMappingDevice>({ id: '' }), _dropList = ref<ChildMappingDevice[]>([]), _dataSource = ref<ChildMappingDevice[]>([]), _bindInitList = ref<ChildMappingDevice[]>([])
  const actionRef = reactive({ visible: false, type: 'unbind' as ChildMappingAction, rows: [] as string[], batch: false })
  const edgeVisible = ref(false), edgeCurrent = ref<ChildMappingDevice>({ id: '' }), editStatus = ref(false), isMap = ref(false), dropLoading = ref(false), isToDetail = ref(false)
  const saving = ref(false), loading = ref(false), failed = ref(false)
  return { $t, childContext, detail, edgeMapping, _checked, _selectedRowKeys, childDeviceRef, params, menuVisible, _customRow, fold, bindVisible, createVisible,
    parentIds, rightSearchTerms, edgeList, _edgeInitList, _drop, _dropList, _dataSource, _bindInitList, actionRef, edgeVisible, edgeCurrent,
    editStatus, isMap, dropLoading, isToDetail, saving, loading, failed, emptyCreateSearch }
}
export type ChildMappingState = ReturnType<typeof useChildMappingState>
