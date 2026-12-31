import type { ProductCategoryTreeNode } from '@device-manager-ui/views/device/Product/components/ProductCategoryTree.vue'
import type { ExtractPropTypes } from 'vue'
import { computed, ref, watch, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import type { IotDeviceProductTemplate } from '@device-manager-ui/api/device'
import { queryProductAccessProviders } from '@device-manager-ui/api/product'
import { accessConfigTypeFilter } from '@jetlinks-web-core/utils'
import type { ConditionFilterField, ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'

export const IotAddDeviceProductStepProps = {
  categoryTree: { type: Array as PropType<ProductCategoryTreeNode[]>, default: () => [] },
  categoryLoading: { type: Boolean, default: false },
  totalProductCount: { type: Number, default: 0 },
  unclassifiedProductCount: { type: Number, default: 0 },
  selectedCategoryId: { type: String, default: undefined },
  products: { type: Array as PropType<IotDeviceProductTemplate[]>, required: true },
  selectedProductKey: { type: String, required: true },
  filterTerms: { type: Array as PropType<ConditionFilterTerm[]>, default: () => [] },
  total: { type: Number, default: 0 },
  pageIndex: { type: Number, default: 0 },
  pageSize: { type: Number, default: 8 },
  loading: { type: Boolean, default: false },
  message: { type: String, default: '' },
  // 产品选择统一把类型和接入方式放在名称下方，说明区不重复展示元数据。
  compactMeta: { type: Boolean, default: true },
  showDescription: { type: Boolean, default: true },
} as const
export type IotAddDeviceProductStepProps = ExtractPropTypes<typeof IotAddDeviceProductStepProps>
export type IotAddDeviceProductStepEvents = {
  (event: 'select-product', id: string): void
  (event: 'select-category', id?: string): void
  (event: 'select-unclassified'): void
  (event: 'query-change', query: { terms?: ConditionFilterTerm[]; pageIndex?: number }): void
}

/** 管理AddDeviceProductStep的响应式展示状态与交互。 */
export function useIotAddDeviceProductStep(
  props: Readonly<IotAddDeviceProductStepProps>,
  emit: IotAddDeviceProductStepEvents,
) {
  const { t: $t } = useI18n()
  const filterTerms = ref<ConditionFilterTerm[]>([])
  const filterFields = computed<ConditionFilterField[]>(() => [
    {
      title: $t('Product.index.660348-7'),
      dataIndex: 'name',
      search: { type: 'string', defaultTermType: 'like' },
    },
    {
      title: $t('Product.index.660348-4'),
      dataIndex: 'deviceType',
      search: {
        type: 'select',
        defaultTermType: 'eq',
        options: [
          { label: $t('Product.index.660348-30'), value: 'device' },
          { label: $t('Product.index.660348-31'), value: 'childrenDevice' },
          { label: $t('Product.index.660348-32'), value: 'gateway' },
        ],
      },
    },
    {
      title: $t('Product.index.660348-29'),
      dataIndex: 'accessProvider',
      search: {
        type: 'select',
        defaultTermType: 'eq',
        options: async () => accessConfigTypeFilter((await queryProductAccessProviders()).result || []),
      },
    },
  ])
  const commonFilterFields = ['name', 'deviceType', 'accessProvider']
  watch(
    () => props.filterTerms,
    (terms) => {
      filterTerms.value = [...terms]
    },
    { immediate: true, deep: true },
  )
  function handleFilterTermsUpdate(terms: ConditionFilterTerm[] = []) {
    filterTerms.value = terms
  }
  function handleFilterSearch(payload: { terms?: ConditionFilterTerm[] }) {
    emit('query-change', {
      // 查询输出会为 like 自动增加通配符；产品选择回显必须保留编辑态原始值。
      terms: filterTerms.value,
      pageIndex: 0,
    })
  }
  function handlePageChange(page: number) {
    emit('query-change', { pageIndex: Math.max(0, page - 1) })
  }
  return {
    $t,
    filterTerms,
    filterFields,
    commonFilterFields,
    handleFilterTermsUpdate,
    handleFilterSearch,
    handlePageChange,
  }
}
