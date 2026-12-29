/**
 * 导航只从宿主面板、路由、系统开关和扩展注册表派生页签，用户明确切换时才替换独立页查询。
 * 输入变化自动淘汰旧计算值，无请求和独立订阅。停用期间仍跟随输入，实时补查归 Realtime，卸载由作用域释放。
 * 方案 A：将内置 11 个高频平铺叶页签收敛为 6 个清晰领域一级分组，URL `?tab=` 始终保持叶子键向后兼容。
 */
import { computed, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useSystemStore } from '@jetlinks-web-core/store'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import type { DetailWorkspaceSubTab } from '@jetlinks-web-core/components'
import type { DeviceDetailTabProvider } from '../../../../deviceDetailProvider'
import type { IotDeviceDetailViewProps } from './useIotDeviceDetailSession'
import { normalizeDeviceDetailTab, type DeviceDetailTab } from './deviceDetailTabs'
import { deviceProcessingEntry, getDeviceProcessingSections } from '../../components/deviceProcessingTabs'

type DataInnerTab = 'property' | 'event' | 'function' | 'trace'

interface DetailTabGroup {
  key: string
  label: string
  icon: string
  children: DetailWorkspaceSubTab[]
}

const DATA_COMMANDS_GROUP_KEY = 'data-commands'
const ALERTS_OPS_GROUP_KEY = 'alerts-ops'
const DOCS_REFS_GROUP_KEY = 'docs-refs'

export function useIotDeviceDetailNavigation(props: IotDeviceDetailViewProps, extensionTabs: Ref<DeviceDetailTabProvider[]>) {
  const route = useRoute()
  const router = useRouter()
  const system = useSystemStore()
  const { t: $t } = useI18n()
  // 嵌入面板服从宿主，独立页保留旧深链。一级入口按领域分组，URL 始终记录叶子页签。
  const DATA_TAB_KEYS: DataInnerTab[] = ['property', 'event', 'function', 'trace']

  function normalizeDataInnerTab(value: unknown): DataInnerTab {
    return typeof value === 'string' && DATA_TAB_KEYS.includes(value as DataInnerTab) ? value as DataInnerTab : 'property'
  }

  const processingSections = computed(() =>
    getDeviceProcessingSections('property-rules', system.showThreshold, extensionTabs.value.some(tab => tab.key === 'metrics')),
  )

  // 无效数据与物模型阈值配置同属预处理能力，保持两处入口的可见条件一致。
  const canViewInvalidData = computed(() =>
    isNoCommunity && system.showThreshold,
  )

  const referenceExtensionTab = computed(() =>
    extensionTabs.value.find(tab => tab.key === 'objectMemberReferences'),
  )

  const standaloneExtensionTabs = computed(() =>
    extensionTabs.value.filter(tab => tab.key !== 'metrics' && tab.key !== 'objectMemberReferences'),
  )

  const tabGroups = computed<DetailTabGroup[]>(() => {
    const dataCommandChildren: DetailWorkspaceSubTab[] = [
      { key: 'data', label: $t('IotDeviceDetail.detail.subTab.dataPropertiesEvents'), icon: 'LineChartOutlined' },
      { key: 'commands', label: $t('IotDeviceDetail.detail.subTab.commands'), icon: 'CodeOutlined' },
      { key: 'logs', label: $t('IotDeviceDetail.detail.tab.logs'), icon: 'FileTextOutlined' },
    ]

    const alertsOpsChildren: DetailWorkspaceSubTab[] = [
      { key: 'alarm', label: $t('DeviceAlarm.title.page'), icon: 'AlertOutlined' },
      ...(canViewInvalidData.value
        ? [{ key: 'invalid', label: $t('Detail.index.957187-29'), icon: 'FileTextOutlined' }]
        : []),
      ...processingSections.value.map(section => ({
        key: section.key,
        label: $t(section.labelKey),
        icon: section.icon,
      })),
    ]

    const docsRefsChildren: DetailWorkspaceSubTab[] = [
      { key: 'documents', label: $t('DeviceDocuments.tab'), icon: 'FolderOpenOutlined' },
      ...(referenceExtensionTab.value
        ? [{
            key: referenceExtensionTab.value.key,
            label: referenceExtensionTab.value.label(),
            icon: referenceExtensionTab.value.icon,
          }]
        : []),
    ]

    const groups: DetailTabGroup[] = [
      {
        key: 'overview',
        label: $t('IotDeviceDetail.detail.tab.overview'),
        icon: 'AppstoreOutlined',
        children: [{ key: 'overview', label: $t('IotDeviceDetail.detail.tab.overview'), icon: 'AppstoreOutlined' }],
      },
      {
        key: 'access',
        label: $t('IotDeviceDetail.detail.tab.access'),
        icon: 'WifiOutlined',
        children: [{ key: 'access', label: $t('IotDeviceDetail.detail.tab.access'), icon: 'WifiOutlined' }],
      },
      {
        key: 'thing-model',
        label: $t('IotDeviceDetail.detail.tab.thingModel'),
        icon: 'ApartmentOutlined',
        children: [{ key: 'thing-model', label: $t('IotDeviceDetail.detail.tab.thingModel'), icon: 'ApartmentOutlined' }],
      },
      {
        key: DATA_COMMANDS_GROUP_KEY,
        label: $t('IotDeviceDetail.detail.tab.dataCommands'),
        icon: 'LineChartOutlined',
        children: dataCommandChildren,
      },
      {
        key: ALERTS_OPS_GROUP_KEY,
        label: $t('IotDeviceDetail.detail.tab.alertsOps'),
        icon: 'AlertOutlined',
        children: alertsOpsChildren,
      },
      {
        key: DOCS_REFS_GROUP_KEY,
        label: docsRefsChildren.length > 1 ? $t('IotDeviceDetail.detail.tab.docsRefs') : $t('DeviceDocuments.tab'),
        icon: 'FolderOpenOutlined',
        children: docsRefsChildren,
      },
      ...standaloneExtensionTabs.value.map(tab => ({
        key: tab.key,
        label: tab.label(),
        icon: tab.icon,
        children: [{ key: tab.key, label: tab.label(), icon: tab.icon }],
      })),
    ]

    return groups.filter(group => group.children.length > 0)
  })

  const activeTab = computed<DeviceDetailTab>(() => {
    if (props.embedded?.panel) return props.embedded.panel
    const raw = typeof route.query.tab === 'string' ? route.query.tab : ''
    if (raw === deviceProcessingEntry.key || raw === 'processing') {
      return (processingSections.value[0]?.key as DeviceDetailTab | undefined) ?? 'alarm'
    }
    if (raw === DATA_COMMANDS_GROUP_KEY) return 'data'
    if (raw === ALERTS_OPS_GROUP_KEY) return 'alarm'
    if (raw === DOCS_REFS_GROUP_KEY) return 'documents'
    const tab = ['advanced', 'records'].includes(raw) && route.query.sub === 'threshold'
      ? 'property-rules'
      : normalizeDeviceDetailTab(route.query.tab, extensionTabs.value)
    if (tab === 'property-rules' && !system.showThreshold) return 'overview'
    if (tab === 'invalid' && !canViewInvalidData.value) return 'overview'
    return tab
  })

  const dataInnerTab = computed<DataInnerTab>(() => {
    if (props.embedded) return 'property'
    if (activeTab.value !== 'data') return 'property'
    if (route.query.tab === 'commands' || route.query.tab === 'function') return 'function'
    return normalizeDataInnerTab(route.query.sub)
  })

  const activeExtension = computed(() => extensionTabs.value.find(tab => tab.key === activeTab.value))

  const activeGroup = computed(() =>
    tabGroups.value.find(group => group.children.some(child => child.key === activeTab.value)),
  )

  const primaryActiveTab = computed(() => activeGroup.value?.key ?? activeTab.value)

  // 单子项分组自动不显示二级栏。
  const subTabOptions = computed<DetailWorkspaceSubTab[]>(() =>
    activeGroup.value && activeGroup.value.children.length > 1 ? activeGroup.value.children : [],
  )

  function resolveGroupDefaultLeaf(tab: string): DeviceDetailTab | undefined {
    if (tab === deviceProcessingEntry.key || tab === 'processing') {
      return processingSections.value[0]?.key as DeviceDetailTab | undefined
    }
    const group = tabGroups.value.find(item => item.key === tab)
    if (group) return group.children[0]?.key as DeviceDetailTab | undefined
    return tab as DeviceDetailTab
  }

  function setPrimaryTab(tab: string) {
    const leaf = resolveGroupDefaultLeaf(tab)
    if (!leaf) return
    if (primaryActiveTab.value !== tab || (tab === deviceProcessingEntry.key && activeTab.value !== leaf)) {
      setActiveTab(leaf)
    }
  }

  function setActiveTab(tab: DeviceDetailTab) {
    if (props.embedded || normalizeDeviceDetailTab(tab, extensionTabs.value) !== tab) return
    const nextQuery: Record<string, string> = {
      ...route.query,
      tab,
    } as Record<string, string>

    if (tab === 'access') nextQuery.sub = 'connection'
    else delete nextQuery.sub
    router.replace({ query: nextQuery })
  }

  const tabOptions = computed<Array<{ key: DeviceDetailTab; label: string; icon: string; count?: number }>>(() =>
    tabGroups.value.map(group => ({
      key: group.key,
      label: group.label,
      icon: group.icon,
    })),
  )

  return {
    dataInnerTab,
    activeTab,
    activeExtension,
    processingSections,
    primaryActiveTab,
    subTabOptions,
    tabOptions,
    setActiveTab,
    setPrimaryTab,
  }
}
