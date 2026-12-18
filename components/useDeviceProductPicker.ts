import type { ExtractPropTypes, SetupContext } from 'vue'
import { onScopeDispose, ref, watch, type PropType } from 'vue'
import type { ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import {
  queryDeviceProductById_api,
  queryDeviceProductCategoryTree_api,
  queryDeviceProductPage_api,
  type DeviceQueryTerm,
  type IotDeviceProductTemplate,
} from '@device-manager-ui/api/device'
import type { TreeNodeResponse } from '@device-manager-ui/api/device-library/types'
import type { ProductCategoryTreeNode } from '@device-manager-ui/views/device/Product/hooks/useProductCategoryTree'
import { useI18n } from 'vue-i18n'
import { collectProductCategoryScopeIds } from '@device-manager-ui/utils/deviceCreationSources'

type ProductQuery = { terms?: DeviceQueryTerm[]; pageIndex?: number }
export const DeviceProductPickerProps = {
  rowKey: { type: String, default: '' },
  detail: { type: Object as PropType<IotDeviceProductTemplate | Record<string, never>>, default: () => ({}) },
} as const
export type DeviceProductPickerProps = ExtractPropTypes<typeof DeviceProductPickerProps>
export type DeviceProductPickerEvents = {
  (event: 'update:rowKey', value: string): void
  (event: 'update:detail', value: IotDeviceProductTemplate): void
  (event: 'change', value: IotDeviceProductTemplate): void
}

/** 管理DeviceProductPicker的展示状态和业务命令，组件保留布局与事件绑定。 */
export function useDeviceProductPicker(props: Readonly<DeviceProductPickerProps>, emit: DeviceProductPickerEvents) {
  const { t } = useI18n()
  let disposed = false, categorySequence = 0, selectionSequence = 0
  onScopeDispose(() => { disposed = true; requestSequence++; categorySequence++; selectionSequence++ })
  const UNCLASSIFIED_CATEGORY_ID = '__product-unclassified__'
  const categoryTree = ref<ProductCategoryTreeNode[]>([])
  const categoryLoading = ref(false)
  const totalProductCount = ref(0)
  const unclassifiedProductCount = ref(0)
  const selectedCategoryId = ref<string>()
  const products = ref<IotDeviceProductTemplate[]>([])
  const filterTerms = ref<ConditionFilterTerm[]>([])
  const total = ref(0)
  const pageIndex = ref(0)
  const pageSize = ref(6)
  const loading = ref(false)
  const message = ref('')
  let requestSequence = 0
  function normalizeCategoryTree(nodes: TreeNodeResponse[] = []): ProductCategoryTreeNode[] {
    return nodes.map(node => ({
      ...node,
      id: String(node.id),
      name: String(node.name || ''),
      children: normalizeCategoryTree(node.children || node._children || []),
    }))
  }
  async function loadCategories() {
    if (categoryLoading.value) return
    const current = ++categorySequence
    categoryLoading.value = true
    try {
      const statistics = await queryDeviceProductCategoryTree_api()
      if (disposed || current !== categorySequence) return
      categoryTree.value = normalizeCategoryTree(statistics.categories)
      totalProductCount.value = statistics.total
      unclassifiedProductCount.value = statistics.unclassified
    } catch {
      if (!disposed && current === categorySequence) message.value = t('Product.directory.loadFailed')
    } finally {
      if (!disposed && current === categorySequence) categoryLoading.value = false
    }
  }
  async function loadProducts(force = false, query: ProductQuery = {}) {
    if (loading.value && !force) return
    const sequence = ++requestSequence
    loading.value = true
    message.value = ''
    if (query.terms !== undefined) filterTerms.value = query.terms as ConditionFilterTerm[]
    if (query.pageIndex !== undefined) pageIndex.value = query.pageIndex
    try {
      const page = await queryDeviceProductPage_api({
        pageIndex: pageIndex.value,
        pageSize: pageSize.value,
        terms: filterTerms.value as DeviceQueryTerm[],
        classifiedIds: selectedCategoryId.value && selectedCategoryId.value !== UNCLASSIFIED_CATEGORY_ID
          ? collectProductCategoryScopeIds(categoryTree.value, selectedCategoryId.value)
          : undefined,
        unclassified: selectedCategoryId.value === UNCLASSIFIED_CATEGORY_ID,
      })
      if (disposed || sequence !== requestSequence) return
      products.value = page.data
      total.value = page.total
      pageIndex.value = page.pageIndex
      pageSize.value = page.pageSize
      const selected = page.data.find(item => item.id === props.rowKey)
      if (selected) emitDetail(selected)
    } catch (error) {
      if (disposed || sequence !== requestSequence) return
      products.value = []
      total.value = 0
      message.value = error instanceof Error ? error.message : t('Product.directory.loadFailed')
    } finally {
      if (!disposed && sequence === requestSequence) loading.value = false
    }
  }
  function selectCategory(id?: string) {
    selectedCategoryId.value = id
    pageIndex.value = 0
    void loadProducts(true)
  }
  function selectUnclassified() {
    selectedCategoryId.value = UNCLASSIFIED_CATEGORY_ID
    pageIndex.value = 0
    void loadProducts(true)
  }
  function emitDetail(product: IotDeviceProductTemplate) {
    emit('update:detail', product)
    emit('change', product)
  }
  function selectProduct(id: string) {
    const product = products.value.find(item => item.id === id)
    if (!product) return
    emit('update:rowKey', id)
    emitDetail(product)
  }
  watch(() => props.rowKey, async id => {
    if (!id || products.value.some(item => item.id === id)) return
    const current = ++selectionSequence
    try {
      const product = await queryDeviceProductById_api(id)
      if (!disposed && current === selectionSequence && product && props.rowKey === id) emitDetail(product)
    } catch { if (!disposed && current === selectionSequence) message.value = t('Product.directory.loadFailed') }
  }, { immediate: true })
  void Promise.all([loadCategories(), loadProducts()])
  return { categoryTree, categoryLoading, totalProductCount, unclassifiedProductCount, selectedCategoryId, products, filterTerms, total, pageIndex, pageSize, loading, message, loadProducts, selectCategory, selectUnclassified, selectProduct }
}
