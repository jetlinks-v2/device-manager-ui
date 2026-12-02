<template>
  <DefineEmptyCreate
    ><j-permission-button v-if="!isProject" data-product-tour="create" type="primary" hasPermission="device/Product:add" @click="add"
      ><template #icon><AIcon type="PlusOutlined" /></template
      >{{ $t('Product.index.660348-0') }}</j-permission-button
    ></DefineEmptyCreate
  >
  <j-page-container v-bind="$attrs" class="product-page">
    <FullPage transparentBackground>
      <section ref="workspace" class="product-page__workspace">
        <div class="product-page__toolbar">
          <ResponsiveToolbar :stack-below="0">
            <template #leading
              ><div class="product-page__filters">
                <h1 class="product-page__title">{{ $t('Product.directory.title') }}<SkeletonText v-if="directoryTotal === undefined && directoryLoading" :width="28" :height="16" /><small v-else-if="directoryTotal !== undefined">{{ directoryTotal }}</small></h1>
                <div class="product-page__states" role="group" :aria-label="$t('Product.tour.states.title')">
                  <a-button
                    v-for="state in [1, 0]"
                    :key="state"
                    type="text"
                    size="small"
                    :class="{ selected: stateFilter === state }"
                    :aria-pressed="stateFilter === state"
                    @click="stateFilter = stateFilter === state ? undefined : state"
                  >
                    <StatusTag appearance="text" :status="state === 1 ? 'success' : 'disabled'" :text="$t(state === 1 ? 'Product.directory.enabled' : 'Product.directory.disabled')" />
                    <span v-if="stateCounts[state] !== undefined" class="product-page__state-count">{{ number(stateCounts[state]!) }}</span>
                    <SkeletonText v-else-if="stateCountsLoading" :width="20" :height="12" />
                    <a-tooltip v-else :title="$t('Product.directory.countUnavailable')"><AIcon type="ExclamationCircleOutlined" :aria-label="$t('Product.directory.countUnavailable')" /></a-tooltip>
                  </a-button>
                </div>
              </div></template
            >
            <template #search
              ><ConditionFilter
                class="product-page__search"
                :fields="filterFields"
                :common-fields="commonFilterFields"
                :model-value="filterTerms"
                :placeholder="$t('Product.directory.searchPlaceholder')"
                @update:model-value="handleFilterTermsUpdate"
                @change="handleFilterSearch"
            /></template>
            <template #actions>
              <EmptyCreateButton v-if="!isProject" />
              <a-dropdown :trigger="['click']" placement="bottomRight">
                <a-button data-product-tour="more"><AIcon type="EllipsisOutlined" />{{ $t('Product.directory.moreActions') }}</a-button>
                <template #overlay>
                  <a-menu>
                    <a-menu-item v-for="action in batchActions" :key="action.key">
                      <a-flex align="center" gap="small">
                        <j-permission-button type="text" :has-permission="action.permission ?? true" @click="action.onClick">
                          <template #icon><AIcon :type="action.icon" /></template>{{ action.text }}
                        </j-permission-button>
                        <DocumentHelp v-if="action.key === 'syncCache'" code="device/Product" help-key="syncCache" />
                      </a-flex>
                    </a-menu-item>
                  </a-menu>
                </template>
              </a-dropdown>
              <div class="product-page__utilities">
                <a-tooltip :title="$t('Product.directory.refresh')"><a-button type="text" size="small" :aria-label="$t('Product.directory.refresh')" @click="refresh"><AIcon type="ReloadOutlined" /></a-button></a-tooltip>
                <FeatureTour :scope="workspace" :steps="tourSteps" />
              </div>
            </template>
          </ResponsiveToolbar>
        </div>
        <ProductDirectoryResults
          ref="tableRef"
          :params="tableParams"
          :get-actions="getActions"
          :can-view-devices="canViewDevices"
          @total="directoryTotal = $event"
          @loading="directoryLoading = $event"
          @view="handleView"
          @devices="jumpDevice"
        >
          <template #empty
            ><CloudEmpty
              :description="
                hasSearch
                  ? $t('components.CloudEmpty.searchEmpty', { name: $t('Product.index.660348-15') })
                  : undefined
              "
              ><EmptyCreateButton v-if="!isProject && showEmptyCreate" /></CloudEmpty
          ></template>
        </ProductDirectoryResults>
      </section>
    </FullPage>
    <a-drawer
      v-model:open="categoryDrawerOpen"
      :title="$t('Product.directory.manageCategories')"
      :width="340"
      class="product-category-drawer"
      ><ProductCategoryTree
        :tree-data="categoryTree"
        :active-id="selectedCategoryId"
        :loading="categoryLoading"
        :total-product-count="totalProductCount"
        :unclassified-product-count="unclassifiedProductCount"
        :can-add="canAddCategory"
        :can-update="canUpdateCategory"
        :can-delete="canDeleteCategory"
        @select="handleCategorySelect"
        @select-unclassified="handleUnclassifiedCategorySelect"
        @add-root="openAddRootCategory"
        @add-child="openAddChildCategory"
        @edit="openEditCategory"
        @delete="confirmDeleteCategory"
    /></a-drawer>
    <Save ref="saveRef" :isAdd="isAdd" :title="title" @success="refresh" />
    <ModifyModal
      ref="categoryModalRef"
      :title="categoryTitle"
      :isAdd="categoryModalMode"
      :isChild="categoryModalChildMode"
      @refresh="handleCategoryChanged"
    />
    <SyncCache
      v-if="syncCacheVisible"
      :params="tableParams"
      @success="refresh"
      @close="syncCacheVisible = false"
    />
    <ResourcePackage
      v-if="!isProject"
      ref="resourcePackageRef"
      :can-import-basic="canImportBasic"
      :can-import-resource-package="canImportResourcePackage"
      @success="refresh"
    />
    <ProductExportModal
      v-if="!isProject"
      v-model:open="exportVisible"
      :loading="exporting"
      @export="exportProduct"
    />
  </j-page-container>
</template>

<script setup lang="ts">
import { onlyMessage } from '@jetlinks-web/utils'
import {
  getProviders,
  queryOrgThree,
  queryGatewayList,
  _deploy,
  _undeploy,
  deleteProduct,
} from '../../../api/product'
import { accessConfigTypeFilter, isNoCommunity, mergeObjectArrays } from '@jetlinks-web-core/utils'
import { cloneDeep } from 'lodash-es'
import Save from './Save/index.vue'
import SyncCache from './components/SyncCache.vue'
import ProductCategoryTree, { type ProductCategoryTreeNode } from './components/ProductCategoryTree.vue'
import ModifyModal from '../Category/components/modifyModal/index.vue'
import { queryTreeStatistics, deleteTree } from '../../../api/category'
import { useMenuStore, useAuthStore } from '@jetlinks-web-core/store'
import { useRouterParams } from '@jetlinks-web/hooks'
import { useRoute, useRouter } from 'vue-router'
import { accessType } from '../data'
import { useI18n } from 'vue-i18n'
import { Modal } from 'ant-design-vue'
import ConditionFilter, {
  encodeConditionFilterQuery,
  buildQueryFilter,
  type ConditionFilterChangePayload,
  type ConditionFilterField,
  type ConditionFilterTerm,
} from '@jetlinks-web-core/components/ConditionFilter'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import ResponsiveToolbar from '@jetlinks-web-core/components/ResponsiveToolbar'
import FeatureTour from '@jetlinks-web-core/components/FeatureTour/index.vue'
import SkeletonText from '@jetlinks-web-core/components/SkeletonText/index.vue'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import ProductDirectoryResults from './components/ProductDirectoryResults.vue'
import { useProductStateCounts } from './hooks/useProductStateCounts'
import { getI18nText } from '../../../utils/i18n'
import ResourcePackage from './ResourcePackage/index.vue'
import { createReusableTemplate } from '@vueuse/core'
import { useEmptyCreateState } from '@jetlinks-web-core/hooks'
import ProductExportModal from './components/ProductExportModal.vue'
import { useProductTransfer } from './hooks/useProductTransfer'
import { getDeviceListFilterFields } from '../../../deviceListFilter'

const isProject = isProjectRuntime() && !isPrivateDeployment()
const { t: $t, locale } = useI18n()
const number = (value: number) => new Intl.NumberFormat(locale.value).format(value)
const route = useRoute()
const router = useRouter()
const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()

const menuStory = useMenuStore()
const authStore = useAuthStore()
const canViewDevices = computed(() => menuStory.hasMenu('iot-user-device-list'))
const isAdd = ref<number>(0)
const title = ref<string>('')
const productSearchParams = ref<Record<string, any>>({})
const filterTerms = ref<ConditionFilterTerm[]>([])
const selectedCategoryId = ref<string>()
const categoryTree = ref<ProductCategoryTreeNode[]>([])
const categoryLoading = ref(false)
const totalProductCount = ref(0)
const unclassifiedProductCount = ref(0)
const productUnclassifiedScopeId = '__product-unclassified__'
const dimAssetsTermOptions = ['eq']

const { counts: stateCounts, loading: stateCountsLoading, reload: reloadStateCounts } = useProductStateCounts(() => productSearchParams.value)
const directoryTotal = ref<number>()
const directoryLoading = ref(true)
const stateFilter = ref<number>()
const workspace = ref<HTMLElement>()
const tourSteps = computed(() => [
  ['states', '.product-page__states'],
  ['search', '.product-page__search'],
  ['create', '[data-product-tour="create"]'],
  ['more', '[data-product-tour="more"]'],
  ['results', '.product-results'],
].map(([key, target]) => ({ target, title: $t(`Product.tour.${key}.title`), description: $t(`Product.tour.${key}.description`) })))
const categoryDrawerOpen = ref(false)
const categoryFilterOptions = computed(() => {
  const convert = (nodes: ProductCategoryTreeNode[]): any[] =>
    nodes.map((node) => ({
      value: node.id,
      label: getI18nText(node, 'name'),
      children: convert(node.children || []),
    }))
  return [
    { value: productUnclassifiedScopeId, label: $t('Product.index.660348-42') },
    ...convert(categoryTree.value),
  ]
})
const hasDepartmentMenu = menuStory.hasMenu('system/Department')
const currentForm = ref({})
const syncCacheVisible = ref(false)
const resourcePackageRef = ref<{ show: () => void; close: () => void }>()
const categoryModalRef = ref()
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

const parentGetActions = inject<{ getActions?: (data: Record<string, any>) => any[] }>(
  'getActions',
  {}
).getActions
const getActions = (data: Partial<Record<string, any>>): any[] => {
  if (!data) {
    return []
  }
  const parentActions = parentGetActions?.(data)
  let actions = [
    // {
    //   key: "view",
    //   text: $t("Product.index.660348-12"),
    //   tooltip: {
    //     title: $t("Product.index.660348-12"),
    //   },
    //   icon: "EyeOutlined",
    //   onClick: () => {
    //     handleView(data.id);
    //   },
    // },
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
          let response = undefined
          if (data.state !== 0) {
            response = _undeploy(data.id)
          } else {
            response = _deploy(data.id)
          }
          response.then((res: any) => {
            if (res && res.status === 200) {
              onlyMessage($t('Product.index.660348-18'))
              tableRef.value?.reload()
            } else {
              onlyMessage($t('Product.index.660348-19'), 'error')
            }
          })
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
          response.then((resp: any) => {
            if (resp.status === 200) {
              onlyMessage($t('Product.index.660348-18'))
              tableRef.value?.reload()
            } else {
              onlyMessage($t('Product.index.660348-19'), 'error')
            }
          })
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
    saveRef.value.show(currentForm.value)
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
  tableRef.value?.reload()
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

const collectCategoryScopeIds = (nodes: ProductCategoryTreeNode[], id: string): string[] => {
  const collectNodeIds = (node: ProductCategoryTreeNode): string[] => [
    node.id,
    ...(node.children || []).flatMap(collectNodeIds),
  ]
  const findScopeIds = (items: ProductCategoryTreeNode[]): string[] | undefined => {
    for (const node of items) {
      if (node.id === id) {
        return collectNodeIds(node)
      }

      const descendantIds = findScopeIds(node.children || [])
      if (descendantIds) {
        return descendantIds
      }
    }
  }

  // 分类树刷新与列表查询可能在同一时刻发生，保留当前节点避免短暂丢失筛选条件。
  return findScopeIds(nodes) || [id]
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

const handleCategorySelect = (id?: string) => {
  selectedCategoryId.value = id
  const terms = filterTerms.value.filter((term) => term.column !== 'classifiedId')
  if (id) terms.push({ column: 'classifiedId', termType: 'eq', value: id })
  filterTerms.value = terms
  applyProductSearch(buildQueryFilter(terms, filterFields.value))
}

const handleUnclassifiedCategorySelect = () => {
  handleCategorySelect(productUnclassifiedScopeId)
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
  tableRef.value?.reload()
  void reloadStateCounts()
}

// 筛选
const typeList = ref([])
const tableRef = ref<Record<string, any>>({})
const query = reactive<{ columns: ConditionFilterField[] }>({
  columns: [
    {
      title: $t('Product.index.660348-28'),
      dataIndex: 'name',
      key: 'name',
      search: {
        first: true,
        type: 'string',
      },
    },
    {
      title: 'ID',
      dataIndex: 'id',
      key: 'id',
      search: {
        type: 'string',
        defaultTermType: 'eq',
      },
    },
    {
      title: $t('Product.index.660348-36'),
      dataIndex: 'classifiedId',
      search: {
        type: 'treeSelect',
        termOptions: ['eq'],
        options: categoryFilterOptions,
        componentProps: {
          fieldNames: { label: 'label', value: 'value', children: 'children' },
          treeNodeFilterProp: 'label',
        },
      },
    },
    {
      title: $t('Product.index.660348-29'),
      key: 'accessProvider',
      dataIndex: 'accessProvider',
      search: {
        type: 'select',
        options: async () => {
          return new Promise((resolve) => {
            getProviders().then((resp: any) => {
              const data = resp.result || []
              resolve(
                accessConfigTypeFilter(data).filter((i: any) => {
                  return accessType.includes(i.value)
                })
              )
            })
          })
        },
      },
    },
    {
      title: $t('Product.index.660348-5'),
      key: 'accessId',
      dataIndex: 'accessId',
      search: {
        type: 'select',
        options: async () => {
          return new Promise<any[]>((res) => {
            queryGatewayList({
              paging: false,
            }).then((resp: any) => {
              typeList.value = []
              typeList.value = resp.result.map((item: any) => ({
                label: item.name,
                value: item.id,
              }))
              res(typeList.value)
            })
          })
        },
      },
    },
    {
      title: $t('Product.index.660348-4'),
      key: 'deviceType',
      dataIndex: 'deviceType',
      search: {
        type: 'select',
        options: [
          {
            label: $t('Product.index.660348-30'),
            value: 'device',
          },
          {
            label: $t('Product.index.660348-31'),
            value: 'childrenDevice',
          },
          {
            label: $t('Product.index.660348-32'),
            value: 'gateway',
          },
        ],
      },
    },
    {
      title: $t('Product.index.660348-9'),
      key: 'state',
      dataIndex: 'state',
      search: {
        type: 'select',
        options: [
          {
            label: $t('Product.directory.enabled'),
            value: 1,
          },
          {
            label: $t('Product.directory.disabled'),
            value: 0,
          },
        ],
      },
    },
    {
      title: $t('Product.index.660348-10'),
      key: 'describe',
      dataIndex: 'describe',
      search: {
        type: 'string',
      },
    },
  ],
})
const filterFields = computed<ConditionFilterField[]>(() => query.columns.filter((column) => column.search))
const commonFilterFields = ['name', 'id', 'classifiedId', 'deviceType', 'accessProvider', 'state']
const saveRef = ref()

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

/** A deferred guide resumes only after returning to the product list, never when the user clicks “Do this later”. */
const resumePendingProductGuide = async () => {
  await nextTick()
  saveRef.value?.resumePendingGuide?.()
}

/**
 * 兼容 ConditionFilter 直接条件与嵌套分组两种输出，保留产品列表已有的后端字段转换。
 */
const normalizeProductSearchTerm = (term: any): any => {
  if (Array.isArray(term?.terms)) {
    return {
      ...term,
      terms: term.terms.map(normalizeProductSearchTerm),
    }
  }

  if (term?.column === 'classifiedId' && term.termType === 'eq') {
    return term.value === productUnclassifiedScopeId
      ? { ...term, termType: 'isnull', value: 1 }
      : { ...term, termType: 'in', value: collectCategoryScopeIds(categoryTree.value, String(term.value)) }
  }

  if (term?.column === 'id$dev-instance') {
    return {
      column: 'id$dev-instance',
      options: ['productId'],
      value: term.value,
      type: term.type,
    }
  }

  if (term?.column === 'id$dim-assets') {
    const value = term.value
    term = {
      ...term,
      column: 'id',
      termType: 'dim-assets',
      value: JSON.parse(value),
    }
  }

  if (term?.column === 'accessProvider') {
    if (term.value === 'collector-gateway') {
      term.termType = term.termType === 'eq' ? 'in' : 'nin'
      term.value = ['opc-ua', 'modbus-tcp', 'collector-gateway']
    } else if (Array.isArray(term.value) && term.value.includes('collector-gateway')) {
      term.value = ['opc-ua', 'modbus-tcp', ...term.value]
    }
  }

  return term
}

const applyProductSearch = (e: Record<string, any>) => {
  const newTerms = cloneDeep(e)
  if (newTerms.terms?.length) {
    // 产品列表的旧查询链路以顶层条件分组为边界；ConditionFilter 会输出直接条件。
    // 统一包成一个分组后，保留 like 的 % 通配符及组内 and/or 语义，兼容既有产品查询解析。
    newTerms.terms = [
      {
        terms: newTerms.terms.map(normalizeProductSearchTerm),
      },
    ]
  }

  productSearchParams.value = newTerms
}

const handleFilterTermsUpdate = (terms: ConditionFilterTerm[] = []) => {
  filterTerms.value = terms
}

const handleFilterSearch = (payload: ConditionFilterChangePayload) => {
  // change 输出已完成通配符补齐与转义，直接使用，避免重复处理查询值。
  applyProductSearch(payload.filter)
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
  if (isNoCommunity && hasDepartmentMenu) {
    query.columns.splice(query.columns.length - 2, 0, {
      title: $t('Product.index.660348-34'),
      key: 'id$dim-assets',
      dataIndex: 'id$dim-assets',
      search: {
        first: true,
        type: 'treeSelect',
        termOptions: dimAssetsTermOptions,
        options: async () => {
          return new Promise<any[]>((res) => {
            queryOrgThree({ paging: false }).then((resp: any) => {
              const formatValue = (list: any[]) => {
                const _list: any[] = []
                list.forEach((item) => {
                  if (item.children) {
                    item.children = formatValue(item.children)
                  }
                  _list.push({
                    ...item,
                    value: JSON.stringify({
                      assetType: 'product',
                      targets: [
                        {
                          type: 'org',
                          id: item.id,
                        },
                      ],
                    }),
                  })
                })
                return _list
              }
              res(formatValue(resp.result))
            })
          })
        },
      },
    })
  }
  refreshCategoryTree()
})

onActivated(() => {
  void resumePendingProductGuide()
})
</script>
<style scoped>
.product-page__workspace {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  border: 0;
  border-radius: var(--r-3);
  background: var(--bg-solid);
}
.product-page__title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--fs-14);
  font-weight: 600;
}
.product-page__title small {
  font-size: var(--fs-12);
  font-weight: 400;
  color: var(--ink-3);
}
.product-page__toolbar {
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--line);
}
.product-page__filters,
.product-page__states {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.product-page__filters { gap: var(--space-4); }
.product-page__utilities { display: inline-flex; align-items: center; gap: var(--space-2); }
.product-page__states .ant-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: 3px 8px;
  height: 28px;
  border: 1px solid transparent;
  border-radius: var(--r-2);
  background: transparent;
  color: var(--ink-2);
  font-size: var(--fs-12);
  white-space: nowrap;
  cursor: pointer;
}
.product-page__states .ant-btn:hover {
  background: var(--surface-soft, var(--bg-trans-4));
}
.product-page__states .ant-btn:focus-visible {
  outline: 2px solid var(--jet-theme-primary);
  outline-offset: 2px;
}
.product-page__states .ant-btn.selected {
  color: var(--jet-theme-primary);
  background: var(--jet-theme-primary-soft);
  border-color: var(--jet-theme-primary-soft);
}
.product-page__state-count {
  font-variant-numeric: tabular-nums;
  color: var(--ink-3);
}
.product-page__states .selected .product-page__state-count {
  color: var(--jet-theme-primary);
}
.product-page__search {
  width: 100%;
  min-width: 0;
}
.product-category-drawer :deep(.ant-drawer-content-wrapper) {
  max-width: calc(100vw - 20px);
}
.product-category-drawer :deep(.ant-drawer-body) {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 0;
}
</style>
