import { computed, ref, watch } from 'vue'
import type { TreeProps } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { cloneDeep } from 'lodash-es'
import { filterTreeNodes } from '@jetlinks-web/utils'
import type { DeviceGroup } from '@device-manager-ui/api/deviceGroup'
import { buildDeviceGroupTreeData, type DeviceGroupTreeNode } from './iotDeviceGroupTreeOptions'
import { IOT_UNASSIGNED_GROUP_SCOPE_ID, IOT_UNBOUND_AREA_SCOPE_ID } from './useIotDeviceAssetFilters'

const IOT_ALL_DEVICE_SCOPE_ID = '__iot-all-devices__'

type Area = { id: string; name: string; parentId?: string }
type Scope = { type: 'area' | 'group'; id: string }

export interface IotDeviceScopeSidebarProps {
  // 仅消费范围筛选的页面可关闭管理入口；设备页默认保留分组操作。
  showGroupActions?: boolean
  canAddGroup?: boolean
  canUpdateGroup?: boolean
  canDeleteGroup?: boolean
  showArea?: boolean
  activeType: Scope['type']
  activeId: string
  areas: Area[]
  groups: DeviceGroup[]
  totalDeviceCount: number
  areaDeviceCounts: Record<string, number>
  groupDeviceCounts: Record<string, number>
  unboundAreaDeviceCount: number
  unassignedGroupDeviceCount: number
}

type ScopeTreeNode = {
  key: string
  title: string
  count?: number
  icon: string
  isScope?: boolean
  group?: DeviceGroup
  children?: ScopeTreeNode[]
}

/** 派生侧栏树和选中状态，仅通过 change 回传筛选意图。 */
export function useIotDeviceScopeSidebar(
  props: Readonly<IotDeviceScopeSidebarProps>,
  onChange: (scope: Scope) => void,
) {
  const { t } = useI18n()
  const scopeType = computed({
    get: () => props.activeType,
    set: (type: Scope['type']) => onChange({ type, id: '' }),
  })
  const scopeId = computed(() => props.activeId)
  const searchKeyword = ref('')
  const searchPlaceholder = computed(() => t(scopeType.value === 'area'
    ? 'IotDeviceList.scope.searchArea'
    : 'IotDeviceList.scope.searchGroup'))
  // 切换空间 / 分组时清空局部搜索，避免新范围树被上一范围的关键词隐藏。
  watch(scopeType, () => { searchKeyword.value = '' })
  // 不设置 label 字段，分段器才会把这部分交给 #label 插槽渲染（图标 + 文案）。
  const scopeOptions = computed(() => [
    ...(props.showArea === false ? [] : [{
      value: 'area',
      payload: { title: t('IotDeviceList.scope.area'), icon: 'icon-dizhi-hui' },
    }]),
    {
      value: 'group',
      payload: { title: t('IotDeviceList.scope.group'), icon: 'icon-zuzhi' },
    },
  ])

  const areaTree = computed<ScopeTreeNode[]>(() => {
    const byParent = new Map<string, Area[]>()
    props.areas.forEach((area) => {
      const parentId = area.parentId || ''
      byParent.set(parentId, [...(byParent.get(parentId) ?? []), area])
    })
    const toNode = (area: Area): ScopeTreeNode => ({
      key: area.id,
      title: area.name,
      count: props.areaDeviceCounts[area.id],
      icon: 'icon-dizhi',
      children: (byParent.get(area.id) ?? []).map(toNode),
    })
    return (byParent.get('') ?? []).map(toNode)
  })
  const groupTree = computed<ScopeTreeNode[]>(() => {
    const withCount = (node: DeviceGroupTreeNode): ScopeTreeNode => ({
      ...node,
      count: props.groupDeviceCounts[node.key],
      icon: 'icon-zuzhi',
      children: node.children?.map(withCount),
    })
    return buildDeviceGroupTreeData(props.groups).map(withCount)
  })

  // 固定范围始终排在树顶，并通过虚拟 key 映射回既有的空 scopeId 筛选语义。
  const treeData = computed<ScopeTreeNode[]>(() => scopeType.value === 'area'
    ? [{
      key: IOT_ALL_DEVICE_SCOPE_ID,
      title: t('IotDeviceList.scope.allAreas'),
      count: props.totalDeviceCount,
      icon: 'icon-quanbu',
      isScope: true,
    }, {
      key: IOT_UNBOUND_AREA_SCOPE_ID,
      title: t('IotDeviceList.scope.unboundArea'),
      count: props.unboundAreaDeviceCount,
      icon: 'icon-shujiedian-weifenlei',
      isScope: true,
    }, ...areaTree.value]
    : [{
      key: IOT_ALL_DEVICE_SCOPE_ID,
      title: t('IotDeviceList.scope.allGroups'),
      count: props.totalDeviceCount,
      icon: 'icon-quanbu',
      isScope: true,
    }, {
      key: IOT_UNASSIGNED_GROUP_SCOPE_ID,
      title: t('IotDeviceList.scope.unassignedGroup'),
      count: props.unassignedGroupDeviceCount,
      icon: 'icon-shujiedian-weifenlei',
      isScope: true,
    }, ...groupTree.value])
  const normalizedKeyword = computed(() => searchKeyword.value.trim())
  // 公共过滤工具会修改 children；复制后筛选并保留祖先，清空时仍可恢复完整树。
  const filteredTreeData = computed<ScopeTreeNode[]>(() => normalizedKeyword.value
    ? filterTreeNodes(cloneDeep(treeData.value), normalizedKeyword.value, 'title')
    : treeData.value)
  // 搜索词变化时重建树并展开匹配路径，避免深层结果仍藏在折叠节点下。
  const treeKey = computed(() => `${scopeType.value}:${normalizedKeyword.value}`)
  const expandAll = computed(() => scopeType.value === 'area' || !!normalizedKeyword.value)
  const selectedKeys = computed(() => [scopeId.value || IOT_ALL_DEVICE_SCOPE_ID])

  const onSelect: TreeProps['onSelect'] = (keys) => {
    const key = String(keys[0] || IOT_ALL_DEVICE_SCOPE_ID)
    onChange({ type: scopeType.value, id: key === IOT_ALL_DEVICE_SCOPE_ID ? '' : key })
  }
  // 树节点只展示数字，避免单位占用名称列；列表和统计卡仍保留各自的业务单位。
  const countValue = (value?: number) => Math.max(0, Number(value) || 0)

  return { scopeType, scopeOptions, searchKeyword, searchPlaceholder, filteredTreeData, treeKey, expandAll, selectedKeys, onSelect, countValue }
}
