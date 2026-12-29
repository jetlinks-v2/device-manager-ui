import { computed, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { cloneDeep } from 'lodash-es'
import { accessConfigTypeFilter, isNoCommunity } from '@jetlinks-web-core/utils'
import {
  buildQueryFilter,
  type ConditionFilterChangePayload,
  type ConditionFilterField,
  type ConditionFilterTerm,
} from '@jetlinks-web-core/components/ConditionFilter'
import { queryProductAccessProviders, queryOrgThree, queryGatewayList } from '../../../../api/product'
import { getI18nText } from '../../../../utils/i18n'
import { accessType } from '../../data'
import type { ProductCategoryTreeNode } from './useProductCategoryTree'
import type { DepartmentItem } from '../typings'

type ProductTerm = ConditionFilterTerm & { options?: string[] }
type TreeOption = { value: string; label: string; children?: TreeOption[] }

export function useProductFilters(categoryTree: Ref<ProductCategoryTreeNode[]>, hasDepartmentMenu: boolean) {
  const { t: $t } = useI18n()
  const productSearchParams = ref<{ terms?: ProductTerm[] }>({})
  const filterTerms = ref<ConditionFilterTerm[]>([])
  const productUnclassifiedScopeId = '__product-unclassified__'
  const dimAssetsTermOptions = ['eq']
  const categoryFilterOptions = computed(() => {
    const convert = (nodes: ProductCategoryTreeNode[]): TreeOption[] =>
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

  const query = computed<{ columns: ConditionFilterField[] }>(() => ({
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
            const { result } = await queryProductAccessProviders()
            return accessConfigTypeFilter(result || []).filter(item => accessType.includes(item.value))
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
            const { result } = await queryGatewayList({ paging: false })
            return (result || []).map(({ name, id }: { name: string; id: string }) => ({ label: name, value: id }))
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
      ...(isNoCommunity && hasDepartmentMenu ? [ {
        title: $t('Product.index.660348-34'),
        key: 'id$dim-assets',
        dataIndex: 'id$dim-assets',
        search: {
          first: true,
          type: 'treeSelect',
          termOptions: dimAssetsTermOptions,
          options: async () => {
            const { result } = await queryOrgThree({ paging: false })
            const formatValue = (list: DepartmentItem[]): Record<string, unknown>[] => list.map(item => ({
              ...item,
              ...(item.children && { children: formatValue(item.children) }),
              value: JSON.stringify({ assetType: 'product', targets: [{ type: 'org', id: item.id }] }),
            }))
            return Array.isArray(result) ? formatValue(result) : []
          },
        },
      } ] : []),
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
  }))
  const filterFields = computed<ConditionFilterField[]>(() => query.value.columns.filter((column) => column.search))
  const commonFilterFields = ['name', 'id', 'classifiedId', 'deviceType', 'accessProvider', 'state']

  /**
   * 兼容 ConditionFilter 直接条件与嵌套分组两种输出，保留产品列表已有的后端字段转换。
   */
  const normalizeProductSearchTerm = (term: ProductTerm): ProductTerm => {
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
        value: typeof value === 'string' ? JSON.parse(value) : value,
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

  const applyProductSearch = (e: ConditionFilterChangePayload['filter']) => {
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

  // 抽屉与条件栏共用可编辑条件，避免把展开后的子分类 ID 当作选中项。
  function categoryIds(terms: ConditionFilterTerm[]): string[] {
    return terms.flatMap(term => {
      if (term.terms) return categoryIds(term.terms)
      return term.column === 'classifiedId' && term.termType === 'eq' && term.value != null
        ? [String(term.value)] : []
    })
  }
  const selectedCategoryId = computed(() => {
    const ids = categoryIds(filterTerms.value)
    return ids.length === 1 ? ids[0] : undefined
  })
  function withoutCategory(terms: ConditionFilterTerm[]): ConditionFilterTerm[] {
    return terms.flatMap(term => {
      if (!term.terms) return term.column === 'classifiedId' ? [] : [term]
      const children = withoutCategory(term.terms)
      return children.length ? [{ ...term, terms: children }] : []
    })
  }
  const handleCategorySelect = (id?: string) => {
    const terms = withoutCategory(filterTerms.value)
    if (id) terms.push({ column: 'classifiedId', termType: 'eq', value: id })
    filterTerms.value = terms
    applyProductSearch(buildQueryFilter(terms, filterFields.value))
  }

  const handleUnclassifiedCategorySelect = () => {
    handleCategorySelect(productUnclassifiedScopeId)
  }

  return {
    productSearchParams, filterFields, commonFilterFields, filterTerms, handleFilterTermsUpdate,
    handleFilterSearch, selectedCategoryId, handleCategorySelect, handleUnclassifiedCategorySelect, productUnclassifiedScopeId,
  }
}
