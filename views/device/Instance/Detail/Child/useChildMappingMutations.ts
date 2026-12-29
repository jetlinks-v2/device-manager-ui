import { onScopeDispose } from 'vue'
import { cloneDeep } from 'lodash-es'
import { randomString, onlyMessage } from '@jetlinks-web/utils'
import { _commandByEdge, addDevice } from '../../../../../api/instance'
import { queryProductList } from '../../../../../api/product'
import type { ChildMappingState } from './useChildMappingState'
import type { ChildMappingDevice } from './childMappingTypes'
import { saveChildMapping } from './childMappingService'

/** 拖拽和批量保存都写入同一映射草稿，自动模式显式提交，手动模式仅改会话。 */
export function useChildMappingMutations(state: ChildMappingState, refresh: () => void) {
  const { $t, detail, _checked, _drop, _dataSource, _dropList, edgeList, _edgeInitList, _bindInitList, editStatus, dropLoading, saving, failed } = state
  let disposed = false
  const current = (id: string) => !disposed && detail.value.id === id
  function resolveRow(value: unknown) {
    if (!value || typeof value !== 'object' || !('id' in value)) return
    return _dataSource.value.find(row => row.id === value.id)
  }
  function removeAvailable(source: ChildMappingDevice) {
    edgeList.value = edgeList.value.filter(row => row.id !== source.id)
    _edgeInitList.value = _edgeInitList.value.filter(row => row.id !== source.id)
  }
  async function onSaveAll(callback?: unknown) {
    const id = detail.value.id
    if (!id || saving.value) return false
    saving.value = true; failed.value = false
    try {
      await saveChildMapping(id, cloneDeep(_dataSource.value), cloneDeep(_bindInitList.value))
      if (!current(id)) return false
      editStatus.value = false; refresh(); onlyMessage($t('Child.index.135369-24'))
      if (typeof callback === 'function') callback()
      return true
    } catch { if (current(id)) { failed.value = true; onlyMessage($t('Save.index.912481-23'), 'error') }; return false }
    finally { if (current(id)) saving.value = false }
  }
  async function bind(row: ChildMappingDevice, source: ChildMappingDevice) {
    const id = detail.value.id
    if (!id || !source.id || row.loading || dropLoading.value) return
    row.loading = true; dropLoading.value = true; row.Mapping = source
    try {
      const response = await _commandByEdge(id, 'BindMasterDevice', { deviceId: source.id, masterDeviceId: row.id })
      if (!current(id)) return
      row.MappingStatus = response.success ? 'success' : 'error'
      if (response.success) refresh()
    } catch (error) {
      if (current(id)) { row.MappingStatus = 'error'; row.MappingError = error instanceof Error ? error.message : $t('Save.index.912481-23'); removeAvailable(source) }
    } finally { if (current(id)) { row.loading = false; dropLoading.value = false } }
  }
  function onStart(row: ChildMappingDevice) { _drop.value = row }
  function onDrop(_event: unknown, value: unknown) {
    const row = resolveRow(value), source = _drop.value
    if (!row || !source.id) return
    if (_checked.value) return bind(row, source)
    row.Mapping = source; row.MappingStatus = 'warning'; row.action = 'drop'
    removeAvailable(source); _dropList.value.push(row); editStatus.value = true
  }
  function onCover(_event: unknown, value: unknown) {
    const row = resolveRow(value), source = _drop.value
    if (!row || !source.id) return
    if (_checked.value) return bind(row, source)
    const previous = cloneDeep(row.Mapping)
    row.Mapping = source; row.MappingStatus = 'warning'; row.action = 'drop'
    if (previous) edgeList.value.unshift(previous)
    removeAvailable(source); editStatus.value = true
  }
  async function onDelete(value: unknown, _reason?: string) {
    const row = resolveRow(value), id = detail.value.id
    if (!row || row.loading) return
    row.action = 'delete'
    if (row.parentId && _checked.value) {
      row.loading = true
      try {
        const response = await _commandByEdge(id, 'UnbindDevice', { key: row.id })
        if (!current(id)) return
        if (!response.success) throw new Error($t('Save.index.912481-23'))
        row.Mapping = undefined; row.MappingStatus = 'none'; refresh()
      } catch (error) { if (current(id)) { row.MappingStatus = 'error'; row.MappingError = error instanceof Error ? error.message : $t('Save.index.912481-23') } }
      finally { if (current(id)) row.loading = false }
      return
    }
    const previous = row.Mapping
    if (previous) { edgeList.value.unshift(previous); _edgeInitList.value.unshift(previous) }
    if (row.parentId) {
      _dataSource.value.forEach(item => { if (item.Mapping?.id === previous?.id) { item.Mapping = undefined; item.MappingStatus = 'none' } })
    } else _dataSource.value = _dataSource.value.filter(item => item.Mapping?.id !== previous?.id)
    _dropList.value = _dropList.value.filter(item => item.Mapping?.id !== previous?.id)
    editStatus.value = true
  }
  async function onDropAuto() {
    const source = _drop.value, id = detail.value.id
    if (!source.masterProductId) { onlyMessage($t('Child.index.135369-35'), 'warning'); return }
    if (dropLoading.value) return
    dropLoading.value = true
    try {
      const response = await queryProductList({ terms: [{ column: 'id', value: source.masterProductId, termType: 'eq' }] })
      if (!current(id)) return
      if (!response.success || !response.result?.data?.length) { onlyMessage($t('Child.index.135369-34'), 'error'); return }
      const row: ChildMappingDevice = { id: randomString(12), name: source.name, Mappingtype: 'auto', Mapping: source, MappingStatus: 'warning' }
      removeAvailable(source); _dataSource.value.unshift(row); _dropList.value.unshift(row); editStatus.value = true
      if (_checked.value) {
        row.loading = true
        try {
          const created = await addDevice({ id: row.id, name: row.name, parentId: id, productId: source.masterProductId, productName: source.productName })
          if (!current(id)) return
          if (!created.success) throw new Error($t('Save.index.912481-23'))
          const bound = await _commandByEdge(id, 'BindMasterDevice', { deviceId: source.id, masterDeviceId: row.id })
          if (!current(id)) return
          row.MappingStatus = bound.success ? 'success' : 'error'
          if (bound.success) refresh()
        } catch (error) { if (current(id)) { row.MappingStatus = 'error'; row.MappingError = error instanceof Error ? error.message : $t('Save.index.912481-23') } }
        finally { if (current(id)) row.loading = false }
      }
    } catch { if (current(id)) failed.value = true }
    finally { if (current(id)) dropLoading.value = false }
  }
  onScopeDispose(() => { disposed = true })
  return { onSaveAll, onStart, onDrop, onCover, onDelete, onDropAuto }
}
