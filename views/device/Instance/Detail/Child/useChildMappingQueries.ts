import { computed, onScopeDispose } from 'vue'
import { queryNoPagingPost, _queryByEdge, getProductListNoPage } from '../../../../../api/instance'
import type { ConditionFilterField, ConditionFilterLegacySearchPayload } from '@jetlinks-web-core/components/ConditionFilter'
import type { ChildMappingState } from './useChildMappingState'
import type { ChildMappingDevice } from './childMappingTypes'
import { mappedChildRows } from './childMappingService'

/** 映射与未映射查询保持独立代次，过期网关或旧搜索响应不能覆盖当前列表。 */
export function useChildMappingQueries(state: ChildMappingState) {
  const { $t, detail, params, edgeList, _edgeInitList, _dropList, _bindInitList, _dataSource, rightSearchTerms, editStatus, emptyCreateSearch, loading, failed } = state
  let mappedVersion = 0, availableVersion = 0, disposed = false
  const rightSearchColumns = computed<ConditionFilterField[]>(() => [
    { title: 'ID', dataIndex: 'id', search: { type: 'string' } },
    { title: $t('BindChildDevice.index.146415-1'), dataIndex: 'name', search: { type: 'string' } },
    { title: $t('BindChildDevice.index.146415-2'), dataIndex: 'productName', search: { type: 'string', rename: '_product.name' } },
    { title: $t('Child.index.135369-23'), dataIndex: 'describe', search: { type: 'string' } },
  ])
  const searchColumns = computed<ConditionFilterField[]>(() => [
    { title: $t('Child.index.135369-19'), dataIndex: 'name', key: 'name', search: { type: 'string' } },
    { title: $t('Child.index.135369-20'), dataIndex: 'id', key: 'id', search: { type: 'string' } },
    { title: $t('Child.index.135369-21'), dataIndex: 'productName', key: 'productName', search: { type: 'select', rename: 'productId', options: async () => {
      const response = await getProductListNoPage({ paging: false, sorts: [{ name: 'createTime', order: 'desc' }], terms: [{ termType: 'eq', column: 'deviceType', value: 'childrenDevice' }] })
      return (response.result || []).map((product: { id: string; name: string }) => ({ label: product.name, value: product.id }))
    } } },
    { title: $t('Child.index.135369-22'), dataIndex: 'registryTime', key: 'registryTime', search: { type: 'date' } },
    { title: $t('Child.index.135369-23'), dataIndex: 'describe', key: 'describe', search: { type: 'string' } },
  ])
  async function handleSearch(query: ConditionFilterLegacySearchPayload = params.value) {
    const id = detail.value.id, current = ++mappedVersion
    emptyCreateSearch.value = Boolean(query.terms?.length)
    if (!id) return
    loading.value = true; failed.value = false
    try {
      const response = await queryNoPagingPost({ paging: false, sorts: [{ name: 'createTime', order: 'desc' }], terms: [
        { column: 'parentId', value: id, termType: 'eq', type: 'and' }, ...(query.terms?.length ? [query.terms[0]] : []),
      ] })
      if (disposed || current !== mappedVersion || detail.value.id !== id) return
      if (!response.success) throw new Error('cloud-devices')
      let bindings: ChildMappingDevice[] = _dropList.value
      try {
        const mapped = await _queryByEdge(id, { sorts: [{ name: '_bind.createTime', order: 'desc' }], terms: [{ column: 'key', value: '', termType: 'notnull' }] })
        if (disposed || current !== mappedVersion || detail.value.id !== id) return
        if (mapped.success) { bindings = mapped.result || []; _dropList.value = [...bindings]; _bindInitList.value = [...bindings] }
      } catch { /* 保留已经读取的绑定信息，沿原云端列表回退显示。 */ }
      if (disposed || current !== mappedVersion || detail.value.id !== id) return
      _dataSource.value = mappedChildRows(response.result || [], bindings)
      editStatus.value = false
    } catch { if (!disposed && current === mappedVersion) failed.value = true }
    finally { if (!disposed && current === mappedVersion) loading.value = false }
  }
  async function getNoMapping() {
    const id = detail.value.id, current = ++availableVersion
    if (!id) return
    try {
      const response = await _queryByEdge(id, { sorts: [{ name: 'createTime', order: 'desc' }], terms: [
        { column: 'key', value: '', termType: 'isnull' },
        { column: '_product.accessProvider', termType: 'nin', type: 'and', value: ['fixed-media', 'gb28181-2016', 'media-plugin', 'onvif', 'agent-media-device-gateway'] },
        ...(rightSearchTerms.value.length ? [{ type: 'and', terms: rightSearchTerms.value }] : []),
      ] })
      if (disposed || current !== availableVersion || id !== detail.value.id) return
      if (!response.success) throw new Error('edge-devices')
      edgeList.value = [...(response.result || [])]; _edgeInitList.value = [...edgeList.value]
    } catch { if (!disposed && current === availableVersion) failed.value = true }
  }
  function handleRefresh() { void getNoMapping(); void handleSearch(params.value) }
  onScopeDispose(() => { disposed = true; mappedVersion++; availableVersion++ })
  return { rightSearchColumns, searchColumns, handleSearch, getNoMapping, handleRefresh }
}
