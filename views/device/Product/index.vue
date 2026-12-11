<template>
  <DefineEmptyCreate>
    <j-permission-button v-if="!isProject" type="primary" hasPermission="device/Product:add" @click="add">
      <template #icon><AIcon type="PlusOutlined" /></template>
      {{ $t('Product.index.660348-0') }}
    </j-permission-button>
  </DefineEmptyCreate>
  <j-page-container v-bind="$attrs" class="product-page">
    <FullPage transparentBackground>
    <div ref="tableLayoutPanel" class="product-page__main">
	    <EqualHeightColumns class="product-page__layout" left-width="15rem" right-width="1fr">
		      <template #left>
			      <ProductCategoryTree
				      class="product-page__category-tree"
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
			      />
		      </template>
		      <template #right>

				      <JProTable
					      :columns="columns"
					      :request="queryProductList"
					      class="product-page__table pro-table__no-padding"
					      ref="tableRef"
					      :defaultParams="{
                sorts: [{ name: 'createTime', order: 'desc' }],
              }"
					      mode="TABLE"
					      table-layout="fixed"
					      :scroll="{ x: columnLayout.tableWidth }"
					      :params="tableParams"
				      >
					      <template #headerLeftRender>
						      <a-flex class="product-page__toolbar" :gap="16" align="center" wrap="wrap">
							      <ConditionFilter
								      class="product-page__search"
								      :fields="filterFields"
								      :common-fields="commonFilterFields"
								      :model-value="filterTerms"
								      :placeholder="$t('IotDeviceList.filter.conditionPlaceholder')"
								      @update:model-value="handleFilterTermsUpdate"
								      @change="handleFilterSearch"
							      />
							      <a-space v-if="!isProject || batchActions.length" class="product-page__actions">
								      <EmptyCreateButton v-if="!isProject" key="add" />
                      <a-dropdown>
                        <a-button>{{ $t('UnifiedDeviceList.batch') }} <AIcon type="DownOutlined" /></a-button>
                        <template #overlay>
                          <a-menu>
                            <a-menu-item
                              v-for="item in batchActions"
                              :key="item.key"
                              :disabled="item.disabled"
                              @click="!item.disabled && item.onClick()"
                            >
                              <span :title="item.disabled ? $t('Detail.index.478940-4') : undefined">{{ item.text }}</span>
                              <DocumentHelp v-if="item.key === 'syncCache'" code="device/Product" help-key="syncCache" />
                            </a-menu-item>
                          </a-menu>
                        </template>
                      </a-dropdown>
							      </a-space>
						      </a-flex>
					      </template>
					      <template #emptyText>
					        <CloudEmpty :description="hasSearch
                        ? $t('components.CloudEmpty.searchEmpty', { name: $t('Product.index.660348-15') })
                        : undefined">
					          <EmptyCreateButton v-if="!isProject && showEmptyCreate" />
					        </CloudEmpty>
					      </template>
					      <template #deviceType="slotProps">
						      <div>{{ slotProps.deviceType?.text || '-' }}</div>
					      </template>
					      <template #state="slotProps">
						      <j-badge-status
							      :text="slotProps.state === 1 ? $t('Product.index.660348-2') : $t('Product.index.660348-3')"
							      :status="slotProps.state"
							      :statusNames="{ 1: 'processing', 0: 'error' }"
						      />
					      </template>
					      <template #name="slotProps">
						      <span
							      class="product-page__name-cell"
							      href=""
							      @click.prevent="handleView(slotProps.id)"
						      >
							      <IconBadge
								      :image="slotProps.photoUrl"
								      icon="AppstoreOutlined"
								      :size="40"
								      :inner-size="32"
								      :alt="getI18nText(slotProps, 'name')"
							      />
							      <span class="product-page__name-body">
                    <a-flex align="center" :gap="8">
                      <a
                          class="product-page__name-link"
                          href=""
                          data-translate
                          @click.prevent="handleView(slotProps.id)"
                      >
                      <j-ellipsis class="product-page__name-title">{{ getI18nText(slotProps, 'name') }}</j-ellipsis>
                      </a>
                      <RegistryComponent page-code="device/Product" code="name-badges" :record="slotProps" />
                    </a-flex>
                    <small><j-ellipsis>{{ slotProps.id }}</j-ellipsis></small>
                  </span>
						      </span>
					      </template>
					      <template #classifiedName="slotProps">
						      <j-ellipsis>{{ getI18nText(slotProps, 'classifiedName') || $t('comm.table.empty') }}</j-ellipsis>
					      </template>
					      <template #brandModel="slotProps">
						      <div>
						        <j-ellipsis>{{ getI18nText(slotProps, 'manufacturer') || $t('comm.table.empty') }}</j-ellipsis>
						      </div>
						      <small class="product-page__brand-model">
						        <j-ellipsis>{{ getI18nText(slotProps, 'model') || $t('comm.table.empty') }}</j-ellipsis>
						      </small>
					      </template>
					      <template #deviceCount="slotProps">
						      <a-button
						        class="product-page__device-count"
						        type="link"
						        :disabled="!canViewDevices || Number(slotProps.deviceCount ?? 0) === 0"
						        @click="jumpDevice(slotProps.id)"
						      >
						        {{ Number(slotProps.deviceCount ?? 0) }}
						      </a-button>
					      </template>
					      <template #action="slotProps">
                  <table-actions>
                      <table-actions-item v-for="i in getActions(slotProps)" :key="i.key" :common="i.common === false">
                        <j-permission-button
                            type="link"
                            size="small"
                            :disabled="i.disabled"
                            :popConfirm="i.popConfirm"
                            :hasPermission="i.permission || i.key === 'view' ? true : 'device/Product:' + i.key"
                            :tooltip="{ ...i.tooltip }"
                            :danger="i.key === 'delete'"
                            @click="i.onClick"
                        >
                          <template #icon>
                            <AIcon :type="i.icon"/>
                          </template>
                          <template v-if="i.common !== false">{{ i.text }}</template>

                        </j-permission-button>
                      </table-actions-item>
                  </table-actions>

					      </template>
				      </JProTable>
		      </template>
	    </EqualHeightColumns>
			      </div>
    </FullPage>
    <Save ref="saveRef" :isAdd="isAdd" :title="title" @success="refresh" />
    <ModifyModal
      ref="categoryModalRef"
      :title="categoryTitle"
      :isAdd="categoryModalMode"
      :isChild="categoryModalChildMode"
      @refresh="handleCategoryChanged"
    />
    <SyncCache v-if="syncCacheVisible" :params="tableParams" @success="refresh" @close="syncCacheVisible = false" />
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
import { onlyMessage } from "@jetlinks-web/utils";
import {
  getProviders,
  queryOrgThree,
  queryGatewayList,
  _deploy,
  _undeploy,
  deleteProduct,
} from "../../../api/product";
import { accessConfigTypeFilter, isNoCommunity, mergeObjectArrays } from "@jetlinks-web-core/utils";
import { cloneDeep } from "lodash-es";
import Save from "./Save/index.vue";
import SyncCache from "./components/SyncCache.vue";
import ProductCategoryTree, { type ProductCategoryTreeNode } from "./components/ProductCategoryTree.vue";
import ModifyModal from "../Category/components/modifyModal/index.vue";
import { queryTreeStatistics, deleteTree } from "../../../api/category";
import { useMenuStore, useAuthStore } from "@jetlinks-web-core/store";
import { useRouterParams } from "@jetlinks-web/hooks";
import { useRoute, useRouter } from 'vue-router'
import { accessType } from "../data";
import { useI18n } from "vue-i18n";
import { Modal } from "ant-design-vue";
import ConditionFilter, {
  encodeConditionFilterQuery,
  type ConditionFilterChangePayload,
  type ConditionFilterField,
  type ConditionFilterTerm,
} from '@jetlinks-web-core/components/ConditionFilter';
import { useTermOptions } from '@jetlinks-web/components/es/Search/hooks/useTermOptions'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import { IconBadge } from '@jetlinks-web-core/components'
import { getI18nText } from '../../../utils/i18n'
import ResourcePackage from './ResourcePackage/index.vue'
import { createReusableTemplate } from '@vueuse/core'
import { useEmptyCreateState } from '@jetlinks-web-core/hooks'
import ProductExportModal from './components/ProductExportModal.vue'
import { useProductTransfer } from './hooks/useProductTransfer'
import { useProductListColumnLayout } from './hooks/useProductListColumnLayout'
import { queryProductList } from './services/productListRequest'
import { getDeviceListFilterFields } from '../../../deviceListFilter'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'

const isProject = isProjectRuntime() && !isPrivateDeployment()

const { t: $t } = useI18n();
const route = useRoute()
const router = useRouter()
const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()

const menuStory = useMenuStore();
const authStore = useAuthStore();
const canViewDevices = computed(() => menuStory.hasMenu('iot-user-device-list'));
const isAdd = ref<number>(0);
const title = ref<string>("");
const productSearchParams = ref<Record<string, any>>({});
const filterTerms = ref<ConditionFilterTerm[]>([]);
const selectedCategoryId = ref<string>();
const categoryTree = ref<ProductCategoryTreeNode[]>([]);
const categoryLoading = ref(false);
const totalProductCount = ref(0);
const unclassifiedProductCount = ref(0);
const productUnclassifiedScopeId = '__product-unclassified__';
const { termOptions: dimAssetsTermOptions } = useTermOptions({ pick: ['eq']})

const tableLayoutPanel = ref<HTMLElement>()
const columnLayout = useProductListColumnLayout(tableLayoutPanel)
const columns = computed(() => [
  {
    title: $t("Product.index.660348-7"),
    dataIndex: "name",
    key: "name",
    width: columnLayout.value.name,
    scopedSlots: true,
    ellipsis: true,
  },
  {
    title: $t("Product.index.660348-4"),
    dataIndex: "deviceType",
    key: "deviceType",
    scopedSlots: true,
    ellipsis: true,
    width: columnLayout.value.deviceType,
  },
  {
    title: $t("Product.index.660348-36"),
    dataIndex: "classifiedName",
    key: "classifiedName",
    scopedSlots: true,
    width: columnLayout.value.category,
    ellipsis: true,
  },
  {
    title: $t("Product.index.660348-40"),
    dataIndex: "brandModel",
    key: "brandModel",
    scopedSlots: true,
    ellipsis: true,
    width: columnLayout.value.brand,
  },
  {
    title: $t("Product.index.660348-45"),
    dataIndex: "deviceCount",
    key: "deviceCount",
    scopedSlots: true,
    width: columnLayout.value.deviceCount,
  },
  {
    title: $t("Product.index.660348-9"),
    dataIndex: "state",
    key: "state",
    scopedSlots: true,
    ellipsis: true,
    width: columnLayout.value.state,
  },
  {
    title: $t("Product.index.660348-11"),
    key: "action",
    fixed: "right",
    width: columnLayout.value.action,
    scopedSlots: true,
  },
]);
const hasDepartmentMenu = menuStory.hasMenu('system/Department');
const currentForm = ref({});
const syncCacheVisible = ref(false)
const resourcePackageRef = ref<{ show: () => void; close: () => void }>()
const categoryModalRef = ref();
const categoryModalMode = ref(0);
const categoryModalChildMode = ref(0);
const categoryTitle = ref('');
const canAddCategory = computed(() => authStore.hasPermission('device/Product:category-add'));
const canUpdateCategory = computed(() => authStore.hasPermission('device/Product:category-update'));
const canDeleteCategory = computed(() => authStore.hasPermission('device/Product:category-delete'));
const canImportBasic = computed(() => !isProject && authStore.hasPermission('device/Product:import'))
const canImportResourcePackage = computed(() => !isProject && authStore.hasPermission('device/Product:resource-package-import'))
const canImportProduct = computed(() => canImportBasic.value || canImportResourcePackage.value)
const {
  exportVisible,
  exporting,
  openExport,
  exportProduct,
} = useProductTransfer()

const tableParams = computed(() => {
  const params = cloneDeep(productSearchParams.value);
  if (!selectedCategoryId.value) {
    return params;
  }

  // 选择父分类时同时查询全部下级分类，保证树节点与列表筛选的范围一致。
  const categoryTerm = selectedCategoryId.value === productUnclassifiedScopeId
    ? { column: 'classifiedId', termType: 'isnull', value: 1 }
    : {
        column: 'classifiedId',
        termType: 'in',
        value: collectCategoryScopeIds(categoryTree.value, selectedCategoryId.value),
      };

  return {
    ...params,
    terms: [
      ...(params.terms || []),
      {
        terms: [categoryTerm],
      },
    ],
  };
});
const { hasSearch, showEmptyCreate } = useEmptyCreateState(() => tableParams.value.terms);

// 项目产品由设备库安装，不提供产品导入入口；缓存同步沿用现有授权。
const batchActions = computed(() => {
  return [
    ...(canImportProduct.value ? [{
      key: 'import',
      text: $t("Product.index.660348-1"),
      disabled: false,
      onClick: () => resourcePackageRef.value?.show(),
    }] : []),
    {
      key: 'syncCache',
      text: $t('Product.index.660348-41'),
      disabled: !authStore.hasPermission('device/Product:update'),
      onClick: () => {
        syncCacheVisible.value = true;
      }
    },
  ]
});

const getActions = (data: Partial<Record<string, any>>): any[] => {
  if (!data) {
    return [];
  }
  const parentGetActions = inject('getActions', {}).getActions;
  const parentActions = parentGetActions?.(data);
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
      key: "update",
      text: $t("Product.index.660348-13"),
      tooltip: {
        title: $t("Product.index.660348-13"),
      },
      icon: "EditOutlined",
      onClick: () => {
        title.value = $t("Product.index.660348-13");
        isAdd.value = 2;
        nextTick(() => {
          saveRef.value.show(data);
        });
      },
      common: false
    },
    {
      key: "export",
      text: $t("Product.index.660348-14"),
      tooltip: {
        title: $t("Product.index.660348-14"),
      },

      icon: "icon-xiazai",
      onClick: () => openExport(data),
    },
    {
      key: "action",
      text:
        data.state !== 0
          ? $t("Product.index.660348-3")
          : $t("Product.index.660348-16"),
      tooltip: {
        title:
          data.state !== 0
            ? $t("Product.index.660348-3")
            : $t("Product.index.660348-16"),
      },
      icon: data.state !== 0 ? "StopOutlined" : "CheckCircleOutlined",
      popConfirm: {
        title: `确认${data.state !== 0 ? $t("Product.index.660348-3") : $t("Product.index.660348-16")}?`,
        onConfirm: () => {
          let response = undefined;
          if (data.state !== 0) {
            response = _undeploy(data.id);
          } else {
            response = _deploy(data.id);
          }
          response.then((res) => {
            if (res && res.status === 200) {
              onlyMessage($t("Product.index.660348-18"));
              tableRef.value?.reload();
            } else {
              onlyMessage($t("Product.index.660348-19"), "error");
            }
          });
          return response;
        },
      },
    },
    {
      key: "delete",
      text: $t("Product.index.660348-20"),
      disabled: data.state !== 0,
      tooltip: {
        title:
          data.state !== 0
            ? $t("Product.index.660348-21")
            : $t("Product.index.660348-20"),
      },
      popConfirm: {
        title: $t("Product.index.660348-22"),
        onConfirm: () => {
          const response = deleteProduct(data.id);
          response.then((resp) => {
            if (resp.status === 200) {
              onlyMessage($t("Product.index.660348-18"));
              tableRef.value?.reload();
            } else {
              onlyMessage($t("Product.index.660348-19"), "error");
            }
          });
          return response;
        },
      },
      icon: "DeleteOutlined",
    },
  ];
  if (parentActions && parentActions.length > 0) {
    actions = mergeObjectArrays(actions, parentActions)
  }
  // 项目可维护现有产品，仅隐藏产品传入传出入口。
  return isProject ? actions.filter(action => action.key !== 'export') : actions;
};

/**
 * 新增
 */
const add = () => {
  isAdd.value = 1;
  title.value = $t("Product.index.660348-0");
  nextTick(() => {
    saveRef.value.show(currentForm.value);
  });
};

/**
 * 查看
 */
const handleView = (id: string) => {
  menuStory.jumpPage("device/Product/Detail", { params: { id } });
};

/** 复用统一设备列表的产品筛选编码，确保钻取结果与设备列表的筛选契约一致。 */
const jumpDevice = (productId: string) => {
  if (!canViewDevices.value || !productId) return;

  menuStory.jumpPage('iot-user-device-list', {
    query: {
      type: 'device',
      q: encodeConditionFilterQuery(
        [{ column: 'productId', termType: 'eq', value: productId }],
        getDeviceListFilterFields(),
      ),
    },
  });
};

/**
 * 刷新数据
 */
const refresh = () => {
  tableRef.value?.reload();
  void refreshCategoryTree();
};

const normalizeCategoryTree = (nodes: Record<string, any>[] = []): ProductCategoryTreeNode[] => {
  return nodes.map((node) => ({
    ...node,
    children: normalizeCategoryTree(node.children || node._children || []),
  }));
};

const hasCategory = (nodes: ProductCategoryTreeNode[], id?: string): boolean => {
  if (!id) {
    return false;
  }
  return nodes.some((node) => node.id === id || hasCategory(node.children || [], id));
};

const collectCategoryScopeIds = (nodes: ProductCategoryTreeNode[], id: string): string[] => {
  const collectNodeIds = (node: ProductCategoryTreeNode): string[] => [
    node.id,
    ...(node.children || []).flatMap(collectNodeIds),
  ];
  const findScopeIds = (items: ProductCategoryTreeNode[]): string[] | undefined => {
    for (const node of items) {
      if (node.id === id) {
        return collectNodeIds(node);
      }

      const descendantIds = findScopeIds(node.children || []);
      if (descendantIds) {
        return descendantIds;
      }
    }
  };

  // 分类树刷新与列表查询可能在同一时刻发生，保留当前节点避免短暂丢失筛选条件。
  return findScopeIds(nodes) || [id];
};

const refreshCategoryTree = async () => {
  categoryLoading.value = true;
  try {
    const response = await queryTreeStatistics({
      paging: false,
      sorts: [{ name: 'sortIndex', order: 'asc' }],
    });
    if (response.status === 200) {
      categoryTree.value = normalizeCategoryTree(response.result?.categories || []);
      totalProductCount.value = Math.max(0, Number(response.result?.total) || 0);
      unclassifiedProductCount.value = Math.max(0, Number(response.result?.unclassified) || 0);
      if (
        selectedCategoryId.value !== productUnclassifiedScopeId
        && !hasCategory(categoryTree.value, selectedCategoryId.value)
      ) {
        selectedCategoryId.value = undefined;
      }
    }
  } finally {
    categoryLoading.value = false;
  }
};

const handleCategorySelect = (id?: string) => {
  selectedCategoryId.value = id;
  refresh();
};

const handleUnclassifiedCategorySelect = () => {
  selectedCategoryId.value = productUnclassifiedScopeId;
  refresh();
};

const openAddRootCategory = () => {
  categoryTitle.value = $t('Category.index.779033-15');
  categoryModalMode.value = 0;
  categoryModalChildMode.value = 3;
  nextTick(() => categoryModalRef.value?.show({}));
};

const openAddChildCategory = (category: ProductCategoryTreeNode) => {
  categoryTitle.value = $t('Category.index.779033-8');
  categoryModalMode.value = 0;
  categoryModalChildMode.value = category.children?.length ? 1 : 2;
  nextTick(() => categoryModalRef.value?.show(category));
};

const openEditCategory = (category: ProductCategoryTreeNode) => {
  categoryTitle.value = $t('Category.index.779033-6');
  categoryModalMode.value = 2;
  categoryModalChildMode.value = 0;
  nextTick(() => categoryModalRef.value?.show(category));
};

const confirmDeleteCategory = (category: ProductCategoryTreeNode) => {
  Modal.confirm({
    title: $t('Category.index.779033-10'),
    okText: $t('modifyModal.index.177674-0'),
    cancelText: $t('Category.index.779033-12'),
    onOk: async () => {
      const response = await deleteTree(category.id);
      if (response.status === 200) {
        onlyMessage($t('Category.index.779033-13'));
        await handleCategoryChanged();
      } else {
        onlyMessage($t('Category.index.779033-14'), 'error');
      }
    },
  });
};

const handleCategoryChanged = async () => {
  await refreshCategoryTree();
  tableRef.value?.reload();
};

// 筛选
const typeList = ref([]);
const tableRef = ref<Record<string, any>>({});
const query = reactive({
  columns: [
    {
      title: $t("Product.index.660348-28"),
      dataIndex: "name",
      key: "name",
      search: {
        first: true,
        type: "string",
      },
    },
    {
      title: "ID",
      dataIndex: "id",
      key: "id",
      search: {
        type: "string",
        defaultTermType: "eq",
      },
    },
    {
      title: $t("Product.index.660348-29"),
      key: "accessProvider",
      dataIndex: "accessProvider",
      search: {
        type: "select",
        options: async () => {
          return new Promise((resolve) => {
            getProviders().then((resp: any) => {
              const data = resp.result || [];
              resolve(
                accessConfigTypeFilter(data).filter((i: any) => {
                  return accessType.includes(i.value);
                }),
              );
            });
          });
        },
      },
    },
    {
      title: $t("Product.index.660348-5"),
      key: "accessId",
      dataIndex: "accessId",
      search: {
        type: "select",
        options: async () => {
          return new Promise((res) => {
            queryGatewayList({
              paging: false,
            }).then((resp: any) => {
              typeList.value = [];
              typeList.value = resp.result.map((item: any) => ({
                label: item.name,
                value: item.id,
              }));
              res(typeList.value);
            });
          });
        },
      },
    },
    {
      title: $t("Product.index.660348-4"),
      key: "deviceType",
      dataIndex: "deviceType",
      search: {
        type: "select",
        options: [
          {
            label: $t("Product.index.660348-30"),
            value: "device",
          },
          {
            label: $t("Product.index.660348-31"),
            value: "childrenDevice",
          },
          {
            label: $t("Product.index.660348-32"),
            value: "gateway",
          },
        ],
      },
    },
    {
      title: $t("Product.index.660348-9"),
      key: "state",
      dataIndex: "state",
      search: {
        type: "select",
        options: [
          {
            label: $t("Product.index.660348-2"),
            value: 1,
          },
          {
            label: $t("Product.index.660348-3"),
            value: 0,
          },
        ],
      },
    },
    {
      title: $t("Product.index.660348-10"),
      key: "describe",
      dataIndex: "describe",
      search: {
        type: "string",
      },
    },
    {
      title: $t("Product.index.660348-11"),
      key: "action",
      fixed: "right",
      width: 250,
      scopedSlots: true,
    },
  ],
});
const filterFields = computed<ConditionFilterField[]>(() =>
  query.columns.filter((column) => column.search),
);
const commonFilterFields = ['name', 'id', 'deviceType', 'accessProvider', 'state'];
const saveRef = ref();

watch(() => route.query.productOnboarding, async (intent) => {
  if (intent !== 'resume') return
  const productId = typeof route.query.productId === 'string' ? route.query.productId : ''
  if (productId) await nextTick(() => saveRef.value?.resumeGuide?.(productId))
  const { productOnboarding: _intent, productId: _productId, ...query } = route.query
  await router.replace({ query })
}, { immediate: true })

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
    };
  }

  if (term?.column === "id$dev-instance") {
    return {
      column: "id$dev-instance",
      options: ["productId"],
      value: term.value,
      type: term.type,
    };
  }

  if (term?.column === "id$dim-assets") {
    const value = term.value;
    term = {
      ...term,
      column: "id",
      termType: "dim-assets",
      value: JSON.parse(value),
    };
  }

  if (term?.column === "accessProvider") {
    if (term.value === "collector-gateway") {
      term.termType = term.termType === "eq" ? "in" : "nin";
      term.value = ["opc-ua", "modbus-tcp", "collector-gateway"];
    } else if (
      Array.isArray(term.value) &&
      term.value.includes("collector-gateway")
    ) {
      term.value = ["opc-ua", "modbus-tcp", ...term.value];
    }
  }

  return term;
};

const applyProductSearch = (e: Record<string, any>) => {
  const newTerms = cloneDeep(e);
  if (newTerms.terms?.length) {
    // 产品列表的旧查询链路以顶层条件分组为边界；ConditionFilter 会输出直接条件。
    // 统一包成一个分组后，保留 like 的 % 通配符及组内 and/or 语义，兼容既有产品查询解析。
    newTerms.terms = [
      {
        terms: newTerms.terms.map(normalizeProductSearchTerm),
      },
    ];
  }

  productSearchParams.value = newTerms;
};

const handleFilterTermsUpdate = (terms: ConditionFilterTerm[] = []) => {
  filterTerms.value = terms;
};

const handleFilterSearch = (payload: ConditionFilterChangePayload) => {
  // change 输出已完成通配符补齐与转义，直接使用，避免重复处理查询值。
  applyProductSearch(payload.filter);
};
const routerParams = useRouterParams();

onMounted(() => {
  void resumePendingProductGuide()
  if (routerParams.params.value?.save) {
    add();
  }
  if (routerParams.params.value?.resourceId) {
    setTimeout(() => {
      productSearchParams.value = {
        terms: [
          {
            column: "id$in-res-quick$product",
            value: [routerParams.params.value.resourceId],
          },
        ],
      };
    });
  }
  if (isNoCommunity && hasDepartmentMenu) {
    query.columns.splice(query.columns.length - 2, 0, {
      title: $t("Product.index.660348-34"),
      key: "id$dim-assets",
      dataIndex: "id$dim-assets",
      search: {
        first: true,
        type: "treeSelect",
        termOptions: dimAssetsTermOptions,
        options: async () => {
          return new Promise((res) => {
            queryOrgThree({ paging: false }).then((resp: any) => {
              const formatValue = (list: any[]) => {
                const _list: any[] = [];
                list.forEach((item) => {
                  if (item.children) {
                    item.children = formatValue(item.children);
                  }
                  _list.push({
                    ...item,
                    value: JSON.stringify({
                      assetType: "product",
                      targets: [
                        {
                          type: "org",
                          id: item.id,
                        },
                      ],
                    }),
                  });
                });
                return _list;
              };
              res(formatValue(resp.result));
            });
          });
        },
      },
    });
  }
  refreshCategoryTree();
});

onActivated(() => {
  void resumePendingProductGuide()
})
</script>

<style lang="less" scoped>
.product-page {
  &__layout {
    height: 100%;
    min-height: 0;
  }

  &__main {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  &__toolbar {
    flex: 0 0 auto;
    justify-content: space-between;
  }

  // JProTable 的主体和分页共享右侧面板剩余高度，只有表格主体可以纵向滚动。
  &__table {
    flex: 1 1 0;
    min-height: 0;
    overflow: hidden;

    :deep(.j-ellipsis) {
      white-space: normal;
    }
  }

  &__search {
    flex: 0 1 28rem;
    max-width: 28rem;
    min-width: 0;
  }

  &__actions {
    flex: 0 0 auto;
  }

  &__name-cell {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
    color: inherit;
    text-decoration: none;

    &:hover {
      .product-page__name-title {
        color: var(--jet-theme-primary);
      }
    }
  }

  &__name-body {
    display: flex;
    min-width: 0;
    flex: 1;
    flex-direction: column;
    gap: var(--space-1);
  }

  &__name-link {
    min-width: 0;
  }

  &__name-title {
    color: var(--color-jet-text-primary);
    font-weight: 500;
    transition: color 0.2s ease;

    :deep(.j-ellipsis-content) {
      display: block;
    }
  }

  &__name-body > small {
    color: var(--color-jet-text-secondary);
    font-size: var(--fs-12);
  }

  &__brand-model {
    display: block;
    color: var(--ink-3);
    font-weight: normal;
  }
}

@media (max-width: 48rem) {
  .product-page {
    &__layout {
      min-height: auto;
      height: auto;
    }

    &__category-tree {
      height: auto;
    }

    &__search {
      min-width: 100%;
    }
  }
}
</style>
