import { computed, inject, nextTick, onActivated, onMounted, ref, watch } from 'vue'
import { onlyMessage } from '@jetlinks-web/utils'
import { _deploy, _undeploy, deleteProduct } from '../../../../api/product'
import { mergeObjectArrays } from '@jetlinks-web-core/utils'
import { cloneDeep } from 'lodash-es'
import { encodeConditionFilterQuery } from '@jetlinks-web-core/components/ConditionFilter'
import { queryTreeStatistics, deleteTree } from '../../../../api/category'
import { useMenuStore, useAuthStore } from '@jetlinks-web-core/store'
import { useRouterParams } from '@jetlinks-web/hooks'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Modal } from 'ant-design-vue'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { useProductStateCounts } from './useProductStateCounts'
import { useEmptyCreateState } from '@jetlinks-web-core/hooks'
import { useProductTransfer } from './useProductTransfer'
import { getDeviceListFilterFields } from '../../../../deviceListFilter'
import { useProductFilters } from './useProductFilters'
import type { ProductDirectoryItem } from './useProductDirectory'
import type { ProductCategoryTreeNode } from './useProductCategoryTree'

export function useProductPage() {
  const isProject = isProjectRuntime() && !isPrivateDeployment()
  const { t: $t, locale } = useI18n()
  const number = (value: number) => new Intl.NumberFormat(locale.value).format(value)
  const route = useRoute()
  const router = useRouter()

  const menuStory = useMenuStore()
  const authStore = useAuthStore()
  const canViewDevices = computed(() => menuStory.hasMenu('iot-user-device-list'))
  const isAdd = ref<number>(0)
  const title = ref<string>('')
  const categoryTree = ref<ProductCategoryTreeNode[]>([])
  const categoryLoading = ref(false)
  const totalProductCount = ref(0)
  const unclassifiedProductCount = ref(0)
  const {
    productSearchParams, filterFields, commonFilterFields, filterTerms, handleFilterTermsUpdate, handleFilterSearch,
    selectedCategoryId, handleCategorySelect, handleUnclassifiedCategorySelect, productUnclassifiedScopeId,
  } = useProductFilters(categoryTree, menuStory.hasMenu('system/Department'))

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
  const categoryModalRef = ref<{ show: (category: Partial<ProductCategoryTreeNode>) => void }>()
  const categoryModalMode = ref(0)
  const categoryModalChildMode = ref(0)
  const categoryTitle = ref('')
  const canAddCategory = computed(() => authStore.hasPermission('device/Product:category-add'))
  const canUpdateCategory = computed(() => authStore.hasPermission('device/Product:category-update'))
  const canDeleteCategory = computed(() => authStore.hasPermission('device/Product:category-delete'))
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
      ...(canImportProduct.value
        ? [
            {
              key: 'import',
              text: $t('Product.index.660348-1'),
              icon: 'UploadOutlined',
              onClick: () => resourcePackageRef.value?.show(),
            },
          ]
        : []),
      {
        key: 'syncCache',
        text: $t('Product.index.660348-41'),
        icon: 'SyncOutlined',
        permission: 'device/Product:update',
        onClick: () => {
          syncCacheVisible.value = true
        },
      },
    ]
  })

  const tableRef = ref<{ reload: () => void }>()
  function reportProductAction(response: { status: number }) {
    if (response?.status === 200) {
      onlyMessage($t('Product.index.660348-18'))
      tableRef.value?.reload()
    } else {
      onlyMessage($t('Product.index.660348-19'), 'error')
    }
  }

  const parentGetActions = inject<{ getActions?: (data: ProductDirectoryItem) => unknown[] }>(
    'getActions',
    {}
  ).getActions
  const getActions = (data: ProductDirectoryItem) => {
    if (!data) {
      return []
    }
    const parentActions = parentGetActions?.(data)
    let actions = [
      {
        key: 'update',
        text: $t('Product.index.660348-13'),
        tooltip: {
          title: $t('Product.index.660348-13'),
        },
        icon: 'EditOutlined',
        onClick: () => {
          handleView(data.id)
        },
        common: false,
      },
      {
        key: 'export',
        text: $t('Product.index.660348-14'),
        tooltip: {
          title: $t('Product.index.660348-14'),
        },

        icon: 'icon-xiazai',
        onClick: () => openExport(data),
      },
      {
        key: 'action',
        text: data.state !== 0 ? $t('Product.index.660348-3') : $t('Product.index.660348-16'),
        tooltip: {
          title: data.state !== 0 ? $t('Product.index.660348-3') : $t('Product.index.660348-16'),
        },
        icon: data.state !== 0 ? 'StopOutlined' : 'CheckCircleOutlined',
        popConfirm: {
          title: `确认${data.state !== 0 ? $t('Product.index.660348-3') : $t('Product.index.660348-16')}?`,
          onConfirm: () => {
            const response = data.state !== 0 ? _undeploy(data.id) : _deploy(data.id)
            response.then(reportProductAction)
            return response
          },
        },
      },
      {
        key: 'delete',
        text: $t('Product.index.660348-20'),
        disabled: data.state !== 0,
        tooltip: {
          title: data.state !== 0 ? $t('Product.index.660348-21') : $t('Product.index.660348-20'),
        },
        popConfirm: {
          title: $t('Product.index.660348-22'),
          onConfirm: () => {
            const response = deleteProduct(data.id)
            response.then(reportProductAction)
            return response
          },
        },
        icon: 'DeleteOutlined',
      },
    ]
    if (parentActions && parentActions.length > 0) {
      actions = mergeObjectArrays(actions, parentActions)
    }
    return isProject ? actions.filter((action) => action.key !== 'export') : actions
  }

  /**
   * 新增
   */
  const add = () => {
    isAdd.value = 1
    title.value = $t('Product.index.660348-0')
    nextTick(() => {
      saveRef.value?.show(currentForm.value)
    })
  }

  /**
   * 查看
   */
  const handleView = (id: string, tab?: string) => {
    menuStory.jumpPage('device/Product/Detail', { params: { id }, query: tab ? { tab } : undefined })
  }

  /** 复用统一设备列表的产品筛选编码，确保钻取结果与设备列表的筛选契约一致。 */
  const jumpDevice = (productId: string) => {
    if (!canViewDevices.value || !productId) return

    menuStory.jumpPage('iot-user-device-list', {
      query: {
        type: 'device',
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

  const normalizeCategoryTree = (
    nodes: Array<ProductCategoryTreeNode & { _children?: ProductCategoryTreeNode[] }> = []
  ): ProductCategoryTreeNode[] => {
    return nodes.map((node) => ({
      ...node,
      children: normalizeCategoryTree(node.children || node._children || []),
    }))
  }

  const hasCategory = (nodes: ProductCategoryTreeNode[], id?: string): boolean => {
    if (!id) {
      return false
    }
    return nodes.some((node) => node.id === id || hasCategory(node.children || [], id))
  }

  const refreshCategoryTree = async () => {
    categoryLoading.value = true
    try {
      const response = await queryTreeStatistics({
        paging: false,
        sorts: [{ name: 'sortIndex', order: 'asc' }],
      })
      if (response.status === 200) {
        categoryTree.value = normalizeCategoryTree(response.result?.categories || [])
        totalProductCount.value = Math.max(0, Number(response.result?.total) || 0)
        unclassifiedProductCount.value = Math.max(0, Number(response.result?.unclassified) || 0)
        if (
          selectedCategoryId.value !== productUnclassifiedScopeId &&
          !hasCategory(categoryTree.value, selectedCategoryId.value)
        ) {
          selectedCategoryId.value = undefined
        }
      }
    } finally {
      categoryLoading.value = false
    }
  }

  const openAddRootCategory = () => {
    categoryTitle.value = $t('Category.index.779033-15')
    categoryModalMode.value = 0
    categoryModalChildMode.value = 3
    nextTick(() => categoryModalRef.value?.show({}))
  }

  const openAddChildCategory = (category: ProductCategoryTreeNode) => {
    categoryTitle.value = $t('Category.index.779033-8')
    categoryModalMode.value = 0
    categoryModalChildMode.value = category.children?.length ? 1 : 2
    nextTick(() => categoryModalRef.value?.show(category))
  }

  const openEditCategory = (category: ProductCategoryTreeNode) => {
    categoryTitle.value = $t('Category.index.779033-6')
    categoryModalMode.value = 2
    categoryModalChildMode.value = 0
    nextTick(() => categoryModalRef.value?.show(category))
  }

  const confirmDeleteCategory = (category: ProductCategoryTreeNode) => {
    Modal.confirm({
      title: $t('Category.index.779033-10'),
      okText: $t('modifyModal.index.177674-0'),
      cancelText: $t('Category.index.779033-12'),
      onOk: async () => {
        const response = await deleteTree(category.id)
        if (response.status === 200) {
          onlyMessage($t('Category.index.779033-13'))
          await handleCategoryChanged()
        } else {
          onlyMessage($t('Category.index.779033-14'), 'error')
        }
      },
    })
  }

  const handleCategoryChanged = async () => {
    await refreshCategoryTree()
    directoryRevision.value++
    void reloadStateCounts()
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

  const routerParams = useRouterParams()

  onMounted(() => {
    void resumePendingProductGuide()
    if (routerParams.params.value?.save) {
      add()
    }
    if (routerParams.params.value?.resourceId) {
      setTimeout(() => {
        productSearchParams.value = {
          terms: [
            {
              column: 'id$in-res-quick$product',
              value: [routerParams.params.value.resourceId],
            },
          ],
        }
      })
    }
    refreshCategoryTree()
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
