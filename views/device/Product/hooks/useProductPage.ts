import { computed, nextTick, onActivated, onMounted, onScopeDispose, ref, watch } from 'vue'
import { cloneDeep } from 'lodash-es'
import { encodeConditionFilterQuery } from '@jetlinks-web-core/components/ConditionFilter'
import { canSyncProductCache } from '../components/useProductCacheSync'
import { useProductCategoryManagement } from './useProductCategoryManagement'
import { useMenuStore, useAuthStore } from '@jetlinks-web-core/store'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { useProductStateCounts } from './useProductStateCounts'
import { useEmptyCreateState, useRouterParams } from '@jetlinks-web-core/hooks'
import { useProductTransfer } from './useProductTransfer'
import { getProductDeviceListMenuCode } from '../../../../deviceListProvider'
import { getDeviceListFilterFields } from '../../../../deviceListFilter'
import { useProductFilters } from './useProductFilters'
import { useProductListActions } from './useProductListActions'
import type { ProductCategoryTreeNode } from './useProductCategoryTree'

export function useProductPage() {
  const isProject = isProjectRuntime() && !isPrivateDeployment()
  const { t: $t, locale } = useI18n()
  const number = (value: number) => new Intl.NumberFormat(locale.value).format(value)
  const route = useRoute()
  const router = useRouter()

  const menuStory = useMenuStore()
  const authStore = useAuthStore()
  const canViewDevices = (accessProvider?: string) => menuStory.hasMenu(getProductDeviceListMenuCode(accessProvider))
  const isAdd = ref<number>(0)
  const title = ref<string>('')
  const categoryTree = ref<ProductCategoryTreeNode[]>([])
  const {
    productSearchParams, filterFields, commonFilterFields, filterTerms, handleFilterTermsUpdate, handleFilterSearch,
    selectedCategoryId, handleCategorySelect, handleUnclassifiedCategorySelect, productUnclassifiedScopeId,
  } = useProductFilters(categoryTree, menuStory.hasMenu('system/Department'))

  const canAddCategory = computed(() => authStore.hasPermission('device/Product:category-add'))
  const canUpdateCategory = computed(() => authStore.hasPermission('device/Product:category-update'))
  const canDeleteCategory = computed(() => authStore.hasPermission('device/Product:category-delete'))
  const {
    categoryLoading, totalProductCount, unclassifiedProductCount, categoryModalRef, categoryTitle, categoryModalMode, categoryModalChildMode,
    refreshCategoryTree, openAddRootCategory, openAddChildCategory, openEditCategory, confirmDeleteCategory, handleCategoryChanged,
  } = useProductCategoryManagement({ categoryTree, selectedCategoryId, productUnclassifiedScopeId,
    clearCategory: () => handleCategorySelect(),
    canAdd: canAddCategory, canUpdate: canUpdateCategory, canDelete: canDeleteCategory,
    changed: () => { directoryRevision.value++; void reloadStateCounts() } })
  const { counts: stateCounts, loading: stateCountsLoading, reload: reloadStateCounts } = useProductStateCounts(() => productSearchParams.value)
  const directoryRevision = ref(0)
  const stateOptions = ['all', 1, 0] as const
  const stateFilter = ref<0 | 1>()
  const selectState = (state: typeof stateOptions[number]) => {
    stateFilter.value = state === 'all' || stateFilter.value === state ? undefined : state
  }
  const workspace = ref<HTMLElement>()
  const tourSteps = computed(() => [
    ['states', '.product-page__states'],
    ['search', '.product-page__search'],
    ['create', '[data-product-tour="create"]'],
    ['more', '[data-product-tour="more"]'],
    ['results', '.product-results'],
  ].map(([key, target]) => ({ target, title: $t(`Product.tour.${key}.title`), description: $t(`Product.tour.${key}.description`) })))
  const categoryDrawerOpen = ref(false)
  const currentForm = ref({})
  const syncCacheVisible = ref(false)
  const resourcePackageRef = ref<{ show: () => void; close: () => void }>()
  const canImportBasic = computed(() => !isProject && authStore.hasPermission('device/Product:import'))
  const canImportResourcePackage = computed(
    () => !isProject && authStore.hasPermission('device/Product:resource-package-import')
  )
  const canImportProduct = computed(() => canImportBasic.value || canImportResourcePackage.value)
  const { exportVisible, exporting, openExport, exportProduct } = useProductTransfer()

  const tableParams = computed(() => {
    const params = cloneDeep(productSearchParams.value)
    if (stateFilter.value !== undefined)
      params.terms = [...(params.terms || []), { column: 'state', termType: 'eq', value: stateFilter.value }]
    return params
  })
  const { hasSearch, showEmptyCreate } = useEmptyCreateState(() => tableParams.value.terms)

  // 项目产品来自设备库，导入导出入口继续遵循当前部署约束。
  const batchActions = computed(() => {
    return [
      {
        key: 'categories',
        text: $t('Product.directory.manageCategories'),
        icon: 'FolderOutlined',
        onClick: () => {
          categoryDrawerOpen.value = true
        },
      },
      ...(!isProject
        ? [
            {
              key: 'import',
              text: $t('Product.index.660348-1'),
              icon: 'UploadOutlined',
              permission: canImportProduct.value,
              onClick: () => { if (canImportProduct.value) resourcePackageRef.value?.show() },
            },
          ]
        : []),
      {
        key: 'syncCache',
        text: $t('Product.index.660348-41'),
        icon: 'SyncOutlined',
        permission: canSyncProductCache(authStore),
        onClick: () => {
          if (canSyncProductCache(authStore)) syncCacheVisible.value = true
        },
      },
    ]
  })

  const { tableRef, getActions } = useProductListActions(isProject, id => handleView(id), openExport, () => refresh())
  /**
   * 新增
   */
  const add = () => {
    if (isProject || !authStore.hasPermission('device/Product:add')) return
    isAdd.value = 1
    title.value = $t('Product.index.660348-0')
    nextTick(() => {
      if (!disposed && authStore.hasPermission('device/Product:add')) saveRef.value?.show(currentForm.value)
    })
  }

  /**
   * 查看
   */
  const handleView = (id: string, tab?: string) => {
    menuStory.jumpPage('device/Product/Detail', { params: { id }, query: tab ? { tab } : undefined })
  }

  /** 复用统一设备列表的产品筛选编码，确保钻取结果与设备列表的筛选契约一致。 */
  const jumpDevice = (productId: string, accessProvider?: string) => {
    if (!canViewDevices(accessProvider) || !productId) return

    menuStory.jumpPage(getProductDeviceListMenuCode(accessProvider), {
      query: {
        q: encodeConditionFilterQuery(
          [{ column: 'productId', termType: 'eq', value: productId }],
          getDeviceListFilterFields()
        ),
      },
    })
  }

  /**
   * 刷新数据
   */
  const refresh = () => {
    directoryRevision.value++
    void reloadStateCounts()
    void refreshCategoryTree()
  }

  const saveRef = ref<{
    show: (form: Record<string, unknown>) => void
    resumeGuide: (id: string) => void
    resumePendingGuide: () => void
  }>()

  watch(
    () => route.query.productOnboarding,
    async (intent) => {
      if (intent !== 'resume') return
      const productId = typeof route.query.productId === 'string' ? route.query.productId : ''
      if (productId) await nextTick(() => saveRef.value?.resumeGuide?.(productId))
      const { productOnboarding: _intent, productId: _productId, ...query } = route.query
      await router.replace({ query })
    },
    { immediate: true }
  )

  // 暂缓的引导仅在返回产品列表时恢复。
  const resumePendingProductGuide = async () => {
    await nextTick()
    saveRef.value?.resumePendingGuide?.()
  }

  let disposed = false
  onScopeDispose(() => { disposed = true })
  const routerParams = useRouterParams()

  onMounted(() => {
    void resumePendingProductGuide()
    if (routerParams.params.value?.save) {
      add()
    }
    if (routerParams.params.value?.resourceId) {
      const resourceId = routerParams.params.value.resourceId
      void nextTick(() => {
        if (disposed) return
        productSearchParams.value = {
          terms: [
            {
              column: 'id$in-res-quick$product',
              value: [resourceId],
            },
          ],
        }
      })
    }
    void refreshCategoryTree()
  })

  onActivated(() => {
    void resumePendingProductGuide()
  })

  return {
    $t, isProject, add, workspace, stateOptions, stateFilter, selectState, stateCounts, stateCountsLoading, number,
    filterFields, commonFilterFields, filterTerms, handleFilterTermsUpdate, handleFilterSearch,
    batchActions, refresh, tourSteps, productSearchParams, tableRef, tableParams, directoryRevision,
    getActions, canViewDevices, handleView, jumpDevice, hasSearch, showEmptyCreate, categoryDrawerOpen,
    categoryTree, selectedCategoryId, categoryLoading, totalProductCount, unclassifiedProductCount,
    canAddCategory, canUpdateCategory, canDeleteCategory, handleCategorySelect, handleUnclassifiedCategorySelect,
    openAddRootCategory, openAddChildCategory, openEditCategory, confirmDeleteCategory, saveRef, isAdd, title,
    categoryModalRef, categoryTitle, categoryModalMode, categoryModalChildMode, handleCategoryChanged,
    syncCacheVisible, resourcePackageRef, canImportBasic, canImportResourcePackage, exportVisible, exporting, exportProduct,
  }
}
