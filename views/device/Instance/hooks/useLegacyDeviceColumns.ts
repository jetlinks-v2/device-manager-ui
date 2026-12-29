import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTermOptions } from '@jetlinks-web-core/components/base/Search/hooks/useTermOptions'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import { queryGatewayList, queryNoPagingPost, queryOrgThree } from '../../../../api/product'
import { queryTree } from '../../../../api/category'
import { getI18nText } from '../../../../utils/i18n'
import { deviceStateList } from '../../data'
import TagSearch from '../components/TagSearch.vue'
import type { DeviceQueryParams } from '../../../../api/device'
import type { Ref } from 'vue'
import type { LegacyDeviceColumn } from './legacyDeviceList.types'
interface TreeNode { id: string; name?: string; children?: TreeNode[] }
interface ProductOption extends Record<string, unknown> { id: string; name: string }

/** 传统列表保留搜索字段与远程回显配置，语言和菜单权限变化时重新派生。 */
export function useLegacyDeviceColumns(params: Ref<DeviceQueryParams>) {
  const { t } = useI18n(), menu = useMenuStore(), { termOptions } = useTermOptions({ pick: ['eq'] })
  const tree = (nodes: TreeNode[] = []): TreeNode[] => nodes.map(node => ({ ...node, children: tree(node.children) }))
  const orgTree = (nodes: TreeNode[] = []): TreeNode[] => nodes.map(node => ({ ...node, id: JSON.stringify({ assetType: 'device', targets: [{ type: 'org', id: node.id }] }), children: orgTree(node.children) }))
  const columns = computed<LegacyDeviceColumn[]>(() => {
    const result: LegacyDeviceColumn[] = [
      { title: 'ID', dataIndex: 'id', key: 'id', ellipsis: true, search: { type: 'string', defaultTermType: 'eq' } },
      { title: t('Instance.index.133466-4'), dataIndex: 'name', key: 'name', ellipsis: true, scopedSlots: true, search: { type: 'string', first: true } },
      { title: t('Instance.index.133466-2'), dataIndex: 'productName', key: 'productName', ellipsis: true, scopedSlots: true,
        search: { type: 'select', rename: 'productId', options: async () => {
          const response = await queryNoPagingPost({ paging: false })
          return (response.result || []).map((item: ProductOption) => ({ label: getI18nText(item, 'name'), value: item.id }))
        } } },
      { title: t('Instance.index.133466-5'), dataIndex: 'createTime', key: 'createTime', width: 200, scopedSlots: true, search: { type: 'date' } },
      { title: t('Instance.index.133466-6'), dataIndex: 'state', key: 'state', scopedSlots: true, search: { type: 'select', options: deviceStateList } },
      { title: t('Instance.index.133466-10'), dataIndex: 'classifiedId', key: 'classifiedId', hideInTable: true, search: { type: 'treeSelect', options: async () => tree((await queryTree({ paging: false })).result) } },
      { title: t('Instance.index.133466-11'), dataIndex: 'accessId', key: 'accessId', hideInTable: true, search: { type: 'select', options: async () => {
        const response = await queryGatewayList({ paging: false, sorts: [{ name: 'createTime', order: 'desc' }] })
        return (response.result || []).map((item: ProductOption) => ({ label: item.name, value: item.id }))
      } } },
      { title: t('Instance.index.133466-1'), dataIndex: 'deviceType', valueType: 'select', hideInTable: true, search: { type: 'select', options: [
        { label: t('Instance.index.133466-12'), value: 'device' }, { label: t('Instance.index.133466-13'), value: 'childrenDevice' }, { label: t('Instance.index.133466-14'), value: 'gateway' },
      ] } },
      { title: t('Instance.index.133466-15'), dataIndex: 'id$dev-tag', key: 'id$dev-tag', hideInTable: true, search: { type: 'component', components: TagSearch, componentProps: { data: params.value }, defaultTermType: 'eq', termOptions } },
      { title: t('Instance.index.133466-18'), dataIndex: 'description', key: 'description', ellipsis: true, search: { type: 'string', rename: 'describe' } },
      { title: t('Instance.index.133466-19'), key: 'action', fixed: 'right', width: 200, scopedSlots: true },
    ]
    if (isNoCommunity && menu.hasMenu('system/Department')) result.splice(result.length - 3, 0, { title: t('Instance.index.133466-16'), dataIndex: 'id$dim-assets', hideInTable: true,
      search: { type: 'treeSelect', termOptions, options: async () => orgTree((await queryOrgThree({ paging: false })).result) } })
    return result
  })
  return { columns }
}
