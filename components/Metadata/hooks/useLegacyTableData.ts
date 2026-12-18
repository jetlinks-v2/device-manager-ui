import { computed, reactive, watch } from 'vue'
import { findIndex, get, sortBy } from 'lodash-es'
import { useI18n } from 'vue-i18n'
import { useGroup } from './useGroup'
import type { LegacyTableProps } from '../legacyTable.types'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
interface GroupOption { value: string | number; label: string; inherited: boolean; effective: number; len: number }

/** 旧表格兼容同对象编辑契约，分组/序号标记在同步阶段更新，计算属性只读取。 */
export function useLegacyTableData(props: LegacyTableProps) {
  const { t } = useI18n()
  const sortData = reactive<{ key?: string; order?: string; orderKeys: unknown[]; dataIndex?: string }>({ orderKeys: [] })
  const group = useGroup(props.openGroup)
  const orderedRows = computed(() => sortData.key
    ? sortBy(props.dataSource, row => {
      if (!row.id) return 99999999
      const index = findIndex(sortData.orderKeys, value => get(row, sortData.key!) === value)
      return sortData.order === 'desc' ? index : ~index + 1
    }) : props.dataSource)
  watch([orderedRows, () => props.openGroup, () => props.target], () => {
    const options = new Map<string | number, GroupOption>()
    orderedRows.value.forEach((row: MetadataItem, index) => {
      row.__dataIndex = index
      if (!props.openGroup) { row.__serial = index + 1; return }
      row.expands ||= {}
      if (!row.expands.groupId) {
        row.expands.groupId = group.groupActive.value || 'group_1'
        row.expands.groupName = group.groupActive.label || t('Metadata.Table.150159-1')
      }
      const id = row.expands.groupId
      let option = options.get(id)
      if (!option) {
        option = { value: id, label: row.expands.groupName, inherited: false, effective: 0, len: 0 }
        options.set(id, option)
      }
      option.len++
      if (row.id) option.effective++
      if (props.target === 'device' && row.expands.isProduct) { option.inherited = true; option.label = row.expands.groupName }
      row.__serial = option.len
    })
    if (props.openGroup) group.updateGroupOptions([...options.values()])
  }, { immediate: true, deep: true })
  const bodyDataSource = computed(() => props.openGroup ? orderedRows.value.filter(row => row.expands?.groupId === group.groupActive.value) : orderedRows.value)
  return { ...group, sortData, dataSource: orderedRows, bodyDataSource }
}
