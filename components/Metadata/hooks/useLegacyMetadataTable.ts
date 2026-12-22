import { computed, onScopeDispose, provide, reactive, ref, watch } from 'vue'
import { useFullscreen } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useLegacyTableData } from './useLegacyTableData'
import { useLegacyTableValidation } from './useLegacyTableValidation'
import { useResizeObserver } from './useResizeObserver'
import { canManageMetadataGroup } from '../groupPolicy'
import { handleColumnsWidth } from '../utils'
import type { LegacyTableColumn } from '../legacyTable.types'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import type { LegacyTableProps, LegacyTableBody } from '../legacyTable.types'
import { FULL_SCREEN, RIGHT_MENU, TABLE_DATA_SOURCE, TABLE_ERROR, TABLE_GROUP_ACTIVE, TABLE_GROUP_ERROR,
  TABLE_GROUP_OPTIONS, TABLE_OPEN_GROUP, TABLE_TOOL, TABLE_WRAPPER } from '../consts'

type TableEmit = (event: 'scrollDown' | 'rightMenuClick' | 'editChange' | 'groupDelete' | 'groupEdit', ...args: unknown[]) => void

/** 旧表格只保留布局/滚动协调和公开 ref，分组与校验分别持有各自状态。 */
export function useLegacyMetadataTable(props: LegacyTableProps, emit: TableEmit) {
  const { t } = useI18n(), tableWrapper = ref<HTMLElement>(), tableViewport = ref<HTMLElement>(), tableBody = ref<LegacyTableBody>()
  const myColumns = ref<LegacyTableColumn[]>([]), viewportWidth = ref(0)
  const tableStyle = reactive({ width: '100%' as string | number, height: props.height })
  const state = useLegacyTableData(props)
  const { dataSource, bodyDataSource, groupActive, groupOptions, updateGroupActive, sortData } = state
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const later = (callback: () => void) => { const timer = setTimeout(() => { timers.delete(timer); callback() }, 10); timers.add(timer) }
  const { validate, fieldsErrMap, fieldsGroupError, removeField, removeFieldError } = useLegacyTableValidation(props, dataSource, error => {
    const row = dataSource.value[error.__dataIndex]
    if (props.openGroup && row) updateGroupActive(row.expands.groupId, row.expands.groupName)
    later(() => tableBody.value?.scrollTo(error.__serial - 1))
  }, () => emit('editChange', true))
  const scrollWidth = computed(() => props.dataSource.length * props.cellHeight > props.height ? 17 : 0)
  const { isFullscreen, toggle } = useFullscreen(tableWrapper)
  const onResize = ({ width = 0 }: { width?: number }) => {
    viewportWidth.value = width
    tableStyle.width = width || '100%'
    let columns = [...props.columns]
    if (props.serial) {
      const serial = typeof props.serial === 'object' ? props.serial : {}
      columns = [{ dataIndex: '__serial', title: serial.title || t('Metadata.Table.150159-0'), width: serial.width,
        minWidth: serial.width, customRender: data => serial.customRender?.(data) ?? data.index + 1 }, ...columns]
    }
    myColumns.value = handleColumnsWidth(columns, width - scrollWidth.value)
  }
  useResizeObserver(tableViewport, onResize)
  watch([scrollWidth, () => props.columns], () => onResize({ width: viewportWidth.value }), { deep: true })
  provide(TABLE_WRAPPER, tableWrapper); provide(FULL_SCREEN, isFullscreen)
  provide(RIGHT_MENU, { click: (...args: unknown[]) => emit('rightMenuClick', ...args), getPopupContainer: () => tableWrapper.value })
  provide(TABLE_ERROR, fieldsErrMap); provide(TABLE_GROUP_ERROR, fieldsGroupError)
  provide(TABLE_DATA_SOURCE, dataSource); provide(TABLE_OPEN_GROUP, props.openGroup)
  provide(TABLE_GROUP_OPTIONS, groupOptions); provide(TABLE_GROUP_ACTIVE, groupActive)
  provide(TABLE_TOOL, {
    scrollTo: (record: MetadataItem) => {
      if (props.openGroup) updateGroupActive(record.expands.groupId, record.expands.groupName)
      later(() => tableBody.value?.scrollTo(record.__serial))
    },
    selected: (keys: Array<string | number>) => tableBody.value?.updateSelectedKeys(keys),
    order: (order: string, key: string, orderKeys: unknown[], dataIndex: string) => Object.assign(sortData, { order, key, orderKeys, dataIndex }),
    cleanOrder: () => Object.assign(sortData, { key: undefined, order: undefined, orderKeys: [], dataIndex: undefined }), sortData,
  })
  const groupDelete = (id: string | number, index: number) => {
    const group = groupOptions.value.find(item => item.value === id)
    if (!group || !canManageMetadataGroup(group, props.target, props.readonly)) return
    state.removeGroup(index)
    Object.keys(fieldsErrMap.value).forEach(key => {
      if (dataSource.value[Number(key.split('-')[0])]?.expands?.groupId === id) { removeFieldError(key); removeField(key) }
    })
    emit('groupDelete', id)
  }
  const groupEdit = (record: { oldValue: string | number }) => {
    const group = groupOptions.value.find(item => item.value === record.oldValue)
    if (group && canManageMetadataGroup(group, props.target, props.readonly)) emit('groupEdit', record)
  }
  const scrollToByIndex = (index: number) => tableBody.value?.scrollTo(index)
  onScopeDispose(() => { for (const timer of timers) clearTimeout(timer) })
  return { ...state, myColumns, tableWrapper, tableViewport, tableBody, tableStyle, bodyDataSource, scrollWidth,
    isFullscreen, toggle, groupDelete, groupEdit, validate, scrollToByIndex,
    onScrollDown: (length?: number) => emit('scrollDown', length),
    scrollToById: (key: string | number) => scrollToByIndex(dataSource.value.findIndex(item => item[props.rowKey] === key)),
    getTableWrapperRef: () => tableWrapper.value, getGroupActive: () => groupActive.value }
}
