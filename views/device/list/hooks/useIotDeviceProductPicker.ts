import { computed, onActivated, onDeactivated, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  queryDeviceProductCategoryTree_api,
  queryDeviceProductPage_api,
  type IotDeviceProductTemplate,
  type TreeNodeResponse,
} from '@device-manager-ui/api/device'
import type { ProductCategoryTreeNode } from '../../Product/components/ProductCategoryTree.vue'
import type { ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import { collectProductCategoryScopeIds } from '@device-manager-ui/utils/deviceCreationSources'

const UNCLASSIFIED_CATEGORY_ID = '__product-unclassified__'
type ProductQuery = { terms?: ConditionFilterTerm[]; pageIndex?: number }

function normalizeCategories(nodes: TreeNodeResponse[]): ProductCategoryTreeNode[] {
  return nodes.map(node => ({
    ...node,
    id: String(node.id),
    name: String(node.name ?? ''),
    children: normalizeCategories(node.children ?? node._children ?? []),
  }))
}

interface ProductPickerOptions {
  enabledOnly: boolean
  active: () => boolean
  selectedKey: () => string | undefined
  onSelect: (product: IotDeviceProductTemplate) => void
}

/**
 * 批量弹窗各自持有分类统计和分页草稿，已选产品由父向导或导出会话写入。
 * 首次显示和恢复并发查两路，搜索、分类、翻页只换产品页。离步、关窗、停用及
 * 作用域销毁同步废弃两路请求，迟到的失败和 finally 也不能覆盖新一轮状态。
 */
export function useIotDeviceProductPicker(options: ProductPickerOptions) {
  const { t } = useI18n()
  const categoryTree = ref<ProductCategoryTreeNode[]>([])
  const categoryLoading = ref(false)
  const totalProductCount = ref(0)
  const unclassifiedProductCount = ref(0)
  const selectedCategoryId = ref<string>()
  const products = ref<IotDeviceProductTemplate[]>([])
  const filterTerms = ref<ConditionFilterTerm[]>([])
  const total = ref(0)
  const pageIndex = ref(0)
  const pageSize = 6
  const loading = ref(false)
  const categoryError = ref('')
  const productError = ref('')
  const mounted = ref(false)
  const active = computed(() => mounted.value && options.active())
  let categoryVersion = 0
  let pageVersion = 0

  // 展示契约限定为共享步骤的输入，选中 key 也能立即反映预选和清除。
  const pickerProps = computed(() => ({
    categoryTree: categoryTree.value,
    categoryLoading: categoryLoading.value,
    totalProductCount: totalProductCount.value,
    unclassifiedProductCount: unclassifiedProductCount.value,
    selectedCategoryId: selectedCategoryId.value,
    products: products.value,
    selectedProductKey: options.selectedKey() ?? '',
    filterTerms: filterTerms.value,
    total: total.value,
    pageIndex: pageIndex.value,
    pageSize,
    loading: loading.value,
    message: categoryError.value || productError.value,
  }))

  async function loadCategories() {
    if (!active.value) return
    const version = ++categoryVersion
    categoryLoading.value = true
    categoryError.value = ''
    try {
      const statistics = await queryDeviceProductCategoryTree_api()
      if (version !== categoryVersion) return
      categoryTree.value = normalizeCategories(statistics.categories)
      totalProductCount.value = statistics.total
      unclassifiedProductCount.value = statistics.unclassified
    } catch {
      if (version === categoryVersion) categoryError.value = t('Product.directory.loadFailed')
    } finally {
      if (version === categoryVersion) categoryLoading.value = false
    }
  }

  async function loadProducts(query: ProductQuery = {}) {
    if (!active.value) return
    if (query.terms !== undefined) filterTerms.value = query.terms
    if (query.pageIndex !== undefined) pageIndex.value = query.pageIndex
    const version = ++pageVersion
    loading.value = true
    productError.value = ''
    try {
      const page = await queryDeviceProductPage_api({
        enabledOnly: options.enabledOnly,
        pageIndex: pageIndex.value,
        pageSize,
        // 将用户 OR 条件整体 AND 到启用状态、分类范围内，避免扩大候选范围。
        terms: filterTerms.value.length ? [{ type: 'and', terms: filterTerms.value }] : [],
        classifiedIds: selectedCategoryId.value && selectedCategoryId.value !== UNCLASSIFIED_CATEGORY_ID
          ? collectProductCategoryScopeIds(categoryTree.value, selectedCategoryId.value)
          : undefined,
        unclassified: selectedCategoryId.value === UNCLASSIFIED_CATEGORY_ID,
      })
      if (version !== pageVersion) return
      products.value = page.data
      total.value = page.total
      pageIndex.value = page.pageIndex
    } catch {
      if (version === pageVersion) {
        products.value = []
        total.value = 0
        productError.value = t('IotDeviceList.add.productLoadFailed')
      }
    } finally {
      if (version === pageVersion) loading.value = false
    }
  }

  function selectProduct(id: string) {
    // 翻页时遮罩下仍是上一页卡片，等待当前页成功后才允许按 ID 回传整行。
    if (!active.value || loading.value || !id) return
    const product = products.value.find(item => item.id === id)
    if (product) options.onSelect(product)
  }

  function selectCategory(id?: string) {
    if (!active.value) return
    selectedCategoryId.value = id
    void loadProducts({ pageIndex: 0 })
  }
  const selectUnclassified = selectCategory.bind(undefined, UNCLASSIFIED_CATEGORY_ID)

  function retry() {
    if (categoryError.value) void loadCategories()
    if (productError.value) void loadProducts()
  }

  function invalidate() {
    categoryVersion++
    pageVersion++
    categoryLoading.value = loading.value = false
  }

  // 同步监听可捕获同一轮事件中的离开再返回。KeepAlive 首次激活与挂载共用开关。
  watch(active, shown => {
    if (!shown) {
      invalidate()
      return
    }
    void loadCategories()
    void loadProducts()
  }, { flush: 'sync' })
  watch(options.active, shown => {
    if (shown) return
    // 步骤卸载后丢弃查询草稿；单纯缓存停用则保留当前页和分类范围，恢复时刷新。
    selectedCategoryId.value = undefined
    filterTerms.value = []
    pageIndex.value = total.value = 0
    products.value = []
    categoryTree.value = []
    totalProductCount.value = unclassifiedProductCount.value = 0
    categoryError.value = productError.value = ''
  }, { flush: 'sync' })
  const activate = () => { mounted.value = true }
  onMounted(activate)
  onActivated(activate)
  onDeactivated(() => { mounted.value = false })
  onScopeDispose(() => {
    mounted.value = false
    invalidate()
  })

  return { pickerProps, loadProducts, selectCategory, selectUnclassified, selectProduct, retry }
}
