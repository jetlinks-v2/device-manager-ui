import { inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@jetlinks-web-core/store'
import { _deploy, _undeploy, deleteProduct } from '../../../../api/product'
import { mergeObjectArrays, onlyMessage } from '@jetlinks-web-core/utils'
import type { ProductListAction } from '../services/productListRequest'
import type { ProductDirectoryItem } from './useProductDirectory'

/** 操作声明保留运行时扩展合并，写入动作共享逐产品锁并统一报告结果。 */
export function useProductListActions(isProject: boolean, handleView: (id: string) => void, openExport: (data: ProductDirectoryItem) => void, refresh: () => void) {
  const { t: $t } = useI18n()
  const auth = useAuthStore()
  const pending = new Set<string>()
  const tableRef = ref<{ reload: () => void }>()
  function reportProductAction(response: { status: number }) {
    if (response?.status === 200) {
      onlyMessage($t('Product.index.660348-18'))
      refresh()
    } else {
      onlyMessage($t('Product.index.660348-19'), 'error')
    }
  }

  async function perform(id: string, request: () => Promise<{ status: number }>) {
    if (pending.has(id)) return
    pending.add(id)
    try { const response = await request(); reportProductAction(response); return response }
    catch { onlyMessage($t('Product.index.660348-19'), 'error') }
    finally { pending.delete(id) }
  }
  const parentGetActions = inject<{ getActions?: (data: ProductDirectoryItem) => ProductListAction[] }>(
    'getActions',
    {}
  ).getActions
  const getActions = (data: ProductDirectoryItem) => {
    if (!data) {
      return []
    }
    const parentActions = parentGetActions?.(data)
    let actions: ProductListAction[] = [
      {
        key: 'update',
        text: $t('Product.index.660348-13'),
        tooltip: {
          title: $t('Product.index.660348-13'),
        },
        icon: 'EditOutlined',
        onClick: () => {
          if (auth.hasPermission('device/Product:update')) handleView(data.id)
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
          title: $t(data.state !== 0 ? 'Product.directory.confirmDisable' : 'Product.directory.confirmEnable', { name: data.i18nName || data.name || data.id }),
          onConfirm: () => {
            if (!auth.hasPermission('device/Product:action')) return
            return perform(data.id, () => data.state !== 0 ? _undeploy(data.id) : _deploy(data.id))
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
            if (data.state !== 0 || !auth.hasPermission('device/Product:delete')) return
            return perform(data.id, () => deleteProduct(data.id))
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

  return { tableRef, getActions }
}
