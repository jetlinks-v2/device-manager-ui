import { nextTick, onScopeDispose, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { Modal } from 'ant-design-vue'
import { queryTreeStatistics, deleteTree } from '../../../../api/category'
import type { ProductCategoryTreeNode } from './useProductCategoryTree'
interface ProductCategoryContext {
  categoryTree: Ref<ProductCategoryTreeNode[]>
  selectedCategoryId: Readonly<Ref<string | undefined>>
  clearCategory: () => void
  canAdd: Readonly<Ref<boolean>>
  canUpdate: Readonly<Ref<boolean>>
  canDelete: Readonly<Ref<boolean>>
  productUnclassifiedScopeId: string
  changed: () => void
}
/** 产品分类管理持有分类请求与编辑会话，已提交产品查询由页面筛选 hook 单独持有。 */
export function useProductCategoryManagement(context: ProductCategoryContext) {
  const { t: $t } = useI18n()
  const { categoryTree, selectedCategoryId, productUnclassifiedScopeId } = context
  const categoryLoading = ref(false)
  const totalProductCount = ref(0)
  const unclassifiedProductCount = ref(0)
  const categoryModalRef = ref<{ show: (category: Partial<ProductCategoryTreeNode>) => void }>()
  const categoryModalMode = ref(0)
  const categoryModalChildMode = ref(0)
  const categoryTitle = ref('')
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

  let categoryVersion = 0, disposed = false
  onScopeDispose(() => { disposed = true; categoryVersion++ })
  const refreshCategoryTree = async () => {
    const current = ++categoryVersion
    categoryLoading.value = true
    try {
      const response = await queryTreeStatistics({
        paging: false,
        sorts: [{ name: 'sortIndex', order: 'asc' }],
      })
      if (disposed || current !== categoryVersion) return
      if (response.status === 200) {
        categoryTree.value = normalizeCategoryTree(response.result?.categories || [])
        totalProductCount.value = Math.max(0, Number(response.result?.total) || 0)
        unclassifiedProductCount.value = Math.max(0, Number(response.result?.unclassified) || 0)
        if (
          selectedCategoryId.value &&
          selectedCategoryId.value !== productUnclassifiedScopeId &&
          !hasCategory(categoryTree.value, selectedCategoryId.value)
        ) {
          context.clearCategory()
        }
      }
    } catch {
      if (!disposed && current === categoryVersion) onlyMessage($t('Product.directory.loadFailed'), 'error')
    } finally {
      if (!disposed && current === categoryVersion) categoryLoading.value = false
    }
  }

  const openAddRootCategory = () => {
    if (disposed || !context.canAdd.value) return
    categoryTitle.value = $t('Category.index.779033-15')
    categoryModalMode.value = 0
    categoryModalChildMode.value = 3
    nextTick(() => { if (!disposed && context.canAdd.value) categoryModalRef.value?.show({}) })
  }

  const openAddChildCategory = (category: ProductCategoryTreeNode) => {
    if (disposed || !context.canAdd.value) return
    categoryTitle.value = $t('Category.index.779033-8')
    categoryModalMode.value = 0
    categoryModalChildMode.value = category.children?.length ? 1 : 2
    nextTick(() => { if (!disposed && context.canAdd.value) categoryModalRef.value?.show(category) })
  }

  const openEditCategory = (category: ProductCategoryTreeNode) => {
    if (disposed || !context.canUpdate.value) return
    categoryTitle.value = $t('Category.index.779033-6')
    categoryModalMode.value = 2
    categoryModalChildMode.value = 0
    nextTick(() => { if (!disposed && context.canUpdate.value) categoryModalRef.value?.show(category) })
  }

  const confirmDeleteCategory = (category: ProductCategoryTreeNode) => {
    if (disposed || !context.canDelete.value) return
    Modal.confirm({
      title: $t('Category.index.779033-10'),
      okText: $t('modifyModal.index.177674-0'),
      cancelText: $t('Category.index.779033-12'),
      onOk: async () => {
        if (disposed || !context.canDelete.value) return
        const response = await deleteTree(category.id)
        if (disposed) return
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
    if (!disposed) context.changed()
  }

  return { categoryLoading, totalProductCount, unclassifiedProductCount, categoryModalRef, categoryModalMode, categoryModalChildMode, categoryTitle,
    refreshCategoryTree, openAddRootCategory, openAddChildCategory, openEditCategory, confirmDeleteCategory, handleCategoryChanged }
}
