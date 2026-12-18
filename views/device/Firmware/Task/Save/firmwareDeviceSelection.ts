import { computed, ref } from 'vue'
import type { ConditionFilterField, ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import type { FirmwareDeviceChoice } from '../firmwareTaskTypes'

/** 固件版本查询仅转换叶节点，保留搜索分组、0/false 与原始编辑条件。 */
export function firmwareSelectionTerms(terms: ConditionFilterTerm[] = []): ConditionFilterTerm[] {
  return terms.map(term => Array.isArray(term.terms) ? { ...term, terms: firmwareSelectionTerms(term.terms) }
    : term.column === 'version' ? { column: 'id$dev-firmware', value: [{ ...term }] } : { ...term })
}
export function firmwareDeviceColumns(t: (key: string) => string): ConditionFilterField[] {
  return [
    { title: 'ID', key: 'id', dataIndex: 'id', fixed: 'left', width: 200, ellipsis: true, search: { type: 'string' } },
    { title: t('Save.SelectDevices.386303-5'), key: 'name', dataIndex: 'name', ellipsis: true, search: { type: 'string' } },
    { title: t('Save.SelectDevices.386303-6'), key: 'version', dataIndex: 'version', ellipsis: true, search: { type: 'string' }, scopedSlots: true },
    { title: t('Save.SelectDevices.386303-7'), key: 'registerTime', dataIndex: 'registerTime', width: 200, search: { type: 'date', rename: 'registryTime' }, scopedSlots: true },
    { title: t('Save.SelectDevices.386303-8'), key: 'state', dataIndex: 'state', width: 150, search: { type: 'select', options: [{ label: t('Save.SelectDevices.386303-9'), value: 'online' }, { label: t('Save.SelectDevices.386303-10'), value: 'offline' }, { label: t('Save.SelectDevices.386303-11'), value: 'notActive' }] }, scopedSlots: true },
  ]
}
/** 跨页选择只保存一份 ID 集合，取消勾选不影响其他页。 */
export function useFirmwareRowSelection() {
  const _selectedRowKeys = ref<string[]>([])
  const keys = (rows: FirmwareDeviceChoice[]) => rows.map(row => row.id).filter(Boolean)
  function onSelectChange(record: Partial<FirmwareDeviceChoice>, selected: boolean, rows: FirmwareDeviceChoice[]) {
    _selectedRowKeys.value = selected ? [...new Set([..._selectedRowKeys.value, ...keys(rows)])] : _selectedRowKeys.value.filter(id => id !== record.id)
  }
  function onSelectAllChange(selected: boolean, rows: FirmwareDeviceChoice[], changed: FirmwareDeviceChoice[]) {
    const excluded = keys(changed)
    _selectedRowKeys.value = selected ? [...new Set([..._selectedRowKeys.value, ...keys(rows)])] : _selectedRowKeys.value.filter(id => !excluded.includes(id))
  }
  function onChange(selected: (string | number)[]) { if (!selected.length) _selectedRowKeys.value = [] }
  return { _selectedRowKeys, onSelectChange, onSelectAllChange, onChange }
}
export function firmwareProductScope(productId: string) {
  return { terms: productId ? [{ terms: [{ column: 'productId', value: productId }], type: 'and' as const }] : [], sorts: [{ name: 'createTime', order: 'desc' }] }
}

export type FirmwareSelectionKind = 'Self' | 'All' | 'Org'
export type FirmwareSelectionResult = string[] | { terms?: ConditionFilterTerm[] } | string | false
/** 选择方式只在确认时编码为后端条件，空条件数组代表显式确认的全部当前产品设备。 */
export function firmwareSelectionResultTerms(value: FirmwareSelectionResult, kind: FirmwareSelectionKind): ConditionFilterTerm[] {
  if (kind === 'Self' && Array.isArray(value)) return [{ column: 'id', termType: 'in', value }]
  if (kind === 'All' && value && typeof value === 'object' && !Array.isArray(value)) return value.terms || []
  if (kind === 'Org' && typeof value === 'string') return [{ column: 'id$dim-assets', value: JSON.stringify({ assetType: 'device', targets: [{ type: 'org', id: value }] }) }]
  return []
}
