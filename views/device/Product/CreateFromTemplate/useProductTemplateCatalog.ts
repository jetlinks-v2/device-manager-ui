import { computed, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { queryTemplateList } from '../../../../api/template'
import { queryTagCategoryNoPaging, queryTagTree } from '../../../../api/tag'
import { category, queryProductAccessProviders, queryGatewayList } from '../../../../api/product'
import { accessConfigTypeFilter } from '@jetlinks-web-core/utils/comm'
import { accessType } from '../../data'
import { templateQueryTerms, templateTagOptions, type TemplateSearchTerm, type TemplateTagOption } from './templateCreation'

/** 模板检索由 ProTable 请求一次，分类与标签切换只提交新的 params。 */
export function useProductTemplateCatalog() {
  const { t: $t } = useI18n()
  const tableRef = ref<{ reload: () => void }>()
  const tagCategoryId = ref<string>(), selectedTagId = ref<string>()
  const tagCategoryOptions = ref<{ label: string; value: string }[]>([]), tagTree = ref<TemplateTagOption[]>([])
  const failed = ref(false), loadingTags = ref(false)
  const searchTerms = ref<TemplateSearchTerm[]>([])
  const params = computed(() => ({ pageSize: 4, terms: templateQueryTerms(searchTerms.value, selectedTagId.value) }))
  let version = 0, disposed = false
  const searchColumns = computed(() => [
    { title: $t('Product.index.660348-28'), dataIndex: 'name', key: 'name', search: { type: 'string' } },
    { title: $t('Product.index.660348-33'), key: 'classifiedId', dataIndex: 'classifiedId', search: { type: 'treeSelect', options: async () => (await category({ paging: false })).result } },
    { title: $t('Product.index.660348-29'), key: 'accessProvider', dataIndex: 'accessProvider', search: { type: 'select', options: async () =>
      accessConfigTypeFilter((await queryProductAccessProviders()).result || []).filter((item: { value: string }) => accessType.includes(item.value)) } },
    { title: $t('Product.index.660348-5'), key: 'accessId', dataIndex: 'accessId', search: { type: 'select', options: async () =>
      ((await queryGatewayList({ paging: false })).result || []).map((item: { name: string; id: string }) => ({ label: item.name, value: item.id })) } },
  ])
  const templateColumns = computed(() => [
    { title: $t('Product.index.660348-28'), dataIndex: 'name', key: 'name', ellipsis: true, scopedSlots: true },
    { title: $t('Product.index.660348-33'), dataIndex: 'classifiedName', key: 'classifiedName', ellipsis: true },
    { title: $t('Product.index.660348-5'), dataIndex: 'accessName', key: 'accessName', ellipsis: true },
    { title: $t('Save.index.912481-9'), dataIndex: 'description', key: 'description', ellipsis: true, scopedSlots: true },
  ])
  function handleSearch(query: { terms?: TemplateSearchTerm[] }) { searchTerms.value = query.terms || [] }
  function onTagSelect(keys: (string | number)[] | string | number) {
    const key = Array.isArray(keys) ? keys[0] : keys
    selectedTagId.value = key == null || key === '' ? undefined : String(key)
  }
  async function loadTagTree() {
    const current = ++version, categoryId = tagCategoryId.value
    selectedTagId.value = undefined
    tagTree.value = []
    if (!categoryId) return
    loadingTags.value = true
    failed.value = false
    try {
      const response = await queryTagTree({ terms: [{ column: 'categoryId', value: categoryId }] })
      if (disposed || current !== version) return
      if (response.status !== 200) throw new Error('tags')
      tagTree.value = templateTagOptions(response.result || [])
      selectedTagId.value = tagTree.value[0]?.id
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loadingTags.value = false }
  }
  async function loadTagCategories() {
    const current = ++version
    tagCategoryId.value = undefined
    selectedTagId.value = undefined
    tagTree.value = []
    searchTerms.value = []
    failed.value = false
    try {
      const response = await queryTagCategoryNoPaging({ paging: false, sorts: [{ name: 'sortIndex', order: 'asc' }] })
      if (disposed || current !== version) return
      if (response.status !== 200) throw new Error('categories')
      tagCategoryOptions.value = (response.result || []).map((item: { id: string; name: string }) => ({ label: item.name, value: item.id }))
      tagCategoryId.value = tagCategoryOptions.value[0]?.value
      await loadTagTree()
    } catch { if (!disposed && current === version) failed.value = true }
  }
  function cancel() { version++; loadingTags.value = false }
  onScopeDispose(() => { disposed = true; cancel() })
  return { $t, tableRef, tagCategoryId, tagCategoryOptions, tagTree, selectedTagId, params, searchColumns, templateColumns,
    queryTemplateList, handleSearch, onTagSelect, onTagCategoryChange: loadTagTree, loadTagCategories, failed, loadingTags, cancel }
}
