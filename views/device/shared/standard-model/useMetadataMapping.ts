import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getMetadataMapById, metadataMapById, getProtocolMetadata } from '../../../../api/instance'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { managementErrorMessage } from '../services/managementError'
import { createMappingRows, mappingProperties, type MappingRow, type MappingOption } from './metadataMapping'

export interface MetadataMappingContext {
  target: 'product' | 'device'
  entity: () => { id?: string; metadata?: string; protocol?: string; transport?: string }
  readonly?: () => boolean
  labels: { index: string; name: string; original: string; saved: string }
  defaultMappings: (rows: MappingRow[]) => { metadataType: string; metadataId: string; originalId: string | null }[]
}
/** 产品与设备共用映射会话、排序和提交机制，来源字段与默认保存载荷由领域入口提供。 */
export function useMetadataMapping(context: MetadataMappingContext) {
  const { t: $t } = useI18n()
  const isProject = computed(() => context.readonly?.() ?? false)
  const dataSourceCache = ref<MappingRow[]>([]), pluginOptions = ref<MappingOption[]>([])
  const filterValue = ref<boolean>(), searchValue = ref<string>(), highlighted = ref<string>()
  const loading = ref(false), failed = ref(false), pendingIds = reactive(new Set<string>())
  let generation = 0, productId: string | undefined, persistDefaults = false, disposed = false
  const acceptedMappings = new Map<string, string | undefined>()
  const columns = computed(() => [
    { title: $t(context.labels.index), dataIndex: 'index', width: 100 },
    { title: $t(context.labels.name), dataIndex: 'name' },
    { title: $t(context.labels.original), dataIndex: 'original', width: 250 },
  ])
  const dataSource = computed(() => filterValue.value === undefined ? dataSourceCache.value : [...dataSourceCache.value].sort((a, b) => {
    const first = (a.original ? 1 : -1) - (b.original ? 1 : -1)
    return filterValue.value ? -first : first
  }))
  const selectedKeys = computed(() => dataSourceCache.value.filter(item => item.original).map(item => item.id))
  async function load() {
    const current = ++generation, product = context.entity()
    productId = product.id
    loading.value = true
    failed.value = false
    persistDefaults = false
    dataSourceCache.value = []
    pluginOptions.value = []
    acceptedMappings.clear()
    try {
      if (!product.id || !product.protocol) return
      const [mapping, protocol] = await Promise.all([
        getMetadataMapById(context.target, product.id),
        getProtocolMetadata(product.protocol || '', product.transport || ''),
      ])
      if (disposed || current !== generation) return
      if (!mapping.success || !protocol.success) throw new Error($t('Product.directory.loadFailed'))
      const protocolProperties = mappingProperties(protocol.result)
      const result = createMappingRows(mappingProperties(product.metadata), protocolProperties, mapping.result || [])
      pluginOptions.value = protocolProperties.map(item => ({ ...item, label: item.name, value: item.id }))
      dataSourceCache.value = result.rows
      persistDefaults = result.persistDefaults
      result.rows.forEach(item => acceptedMappings.set(item.id, item.original))
    } catch { if (!disposed && current === generation) failed.value = true }
    finally { if (!disposed && current === generation) loading.value = false }
  }
  function customRow(record: MappingRow) { return { id: record.id, class: highlighted.value === record.name ? 'metadata-search-row' : '' } }
  function onSearchChange(value: unknown) { searchValue.value = dataSourceCache.value.find(row => row.id === value)?.name }
  function onSearch() {
    const row = dataSourceCache.value.find(item => item.name === searchValue.value)
    highlighted.value = row?.name
    if (row) document.getElementById(row.id)?.scrollIntoView()
  }
  async function pluginChange(record: MappingRow, id?: string) {
    if (isProject.value || !productId || pendingIds.has(record.id) || (!id && !record.customMapping)) return
    const current = generation, target = productId
    pendingIds.add(record.id)
    try {
      const response = await metadataMapById(context.target, target, [{ metadataType: 'property', metadataId: record.id, originalId: id }])
      if (disposed || current !== generation) return
      if (!response.success) throw new Error($t('Product.directory.loadFailed'))
      acceptedMappings.set(record.id, id)
      record.customMapping = true
      onlyMessage($t(context.labels.saved))
    } catch (error) {
      if (!disposed && current === generation) { record.original = acceptedMappings.get(record.id); onlyMessage(managementErrorMessage(error, $t('Product.directory.loadFailed')), 'error') }
    } finally { if (!disposed && current === generation) pendingIds.delete(record.id) }
  }
  function onFilter({ key }: { key: string | number }) { filterValue.value = key === 'true' }
  function onClose() { filterValue.value = undefined }
  watch(() => context.entity()?.id, () => { pendingIds.clear(); void load() }, { immediate: true })
  onScopeDispose(() => {
    disposed = true
    generation++
    // 原行为在离开时保存默认同 ID 映射。固定加载时的产品 ID，避免路由复用误写另一产品。
    if (!isProject.value && persistDefaults && productId && dataSourceCache.value.length && pendingIds.size === 0) {
      const rows = context.defaultMappings(dataSourceCache.value.map(row => ({ ...row, original: acceptedMappings.get(row.id) })))
      void metadataMapById(context.target, productId, rows).catch(() => {})
    }
  })
  return { $t, isProject, dataSourceCache, dataSource, pluginOptions, filterValue, selectedKeys, columns, loading, failed, pendingIds,
    load, customRow, onSearchChange, onSearch, pluginChange, onFilter, onClose }
}
