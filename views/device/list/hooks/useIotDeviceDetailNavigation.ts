/**
 * 导航只从宿主面板、路由、系统开关和扩展注册表派生页签，用户明确切换时才替换独立页查询。
 * 输入变化自动淘汰旧计算值，无请求和独立订阅。停用期间仍跟随输入，实时补查归 Realtime，卸载由作用域释放。
 */
import { computed, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useSystemStore } from '@jetlinks-web-core/store'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import type { DeviceDetailTabProvider } from '../../../../deviceDetailProvider'
import type { IotDeviceDetailViewProps } from './useIotDeviceDetailSession'
import { normalizeDeviceDetailTab, type DeviceDetailTab } from './deviceDetailTabs'
import { deviceProcessingEntry, deviceProcessingEntryKey, getDeviceProcessingSections, resolveDeviceProcessingEntry } from '../../components/deviceProcessingTabs'

type DataInnerTab = 'property' | 'event' | 'function' | 'trace'

export function useIotDeviceDetailNavigation(props: IotDeviceDetailViewProps, extensionTabs: Ref<DeviceDetailTabProvider[]>) {
  const route = useRoute()
  const router = useRouter()
  const system = useSystemStore()
  const { t: $t } = useI18n()
  // 嵌入面板服从宿主，独立页保留旧深链。一级入口聚合规则和指标，URL 仍记录叶子页签。
  const DATA_TAB_KEYS: DataInnerTab[] = ['property', 'event', 'function', 'trace']

  function normalizeDataInnerTab(value: unknown): DataInnerTab {
    return typeof value === 'string' && DATA_TAB_KEYS.includes(value as DataInnerTab) ? value as DataInnerTab : 'property'
  }

  const dataInnerTab = computed<DataInnerTab>(() => {
    if (props.embedded) return 'property'
    if (activeTab.value !== 'data') return 'property'
    if (route.query.tab === 'commands' || route.query.tab === 'function') return 'function'
    return normalizeDataInnerTab(route.query.sub)
  })

  const activeTab = computed<DeviceDetailTab>(() => {
    const tab = props.embedded?.panel ?? (['advanced', 'records'].includes(String(route.query.tab)) && route.query.sub === 'threshold'
      ? 'property-rules' : normalizeDeviceDetailTab(route.query.tab, extensionTabs.value))
    return tab === 'property-rules' && !system.showThreshold ? 'overview' : tab
  })
  const activeExtension = computed(() => extensionTabs.value.find(tab => tab.key === activeTab.value))
  const processingSections = computed(() => getDeviceProcessingSections('property-rules', system.showThreshold, extensionTabs.value.some(tab => tab.key === 'metrics')))
  const primaryActiveTab = computed(() => deviceProcessingEntryKey(activeTab.value, processingSections.value))

  function setPrimaryTab(tab: string) {
    const leaf = resolveDeviceProcessingEntry(tab, processingSections.value)
    if (leaf && primaryActiveTab.value !== tab) setActiveTab(leaf)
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

  // 无效数据与物模型阈值配置同属预处理能力，保持两处入口的可见条件一致。
  const canViewInvalidData = computed(() =>
    isNoCommunity && system.showThreshold,
  )

  const tabOptions = computed<Array<{ key: DeviceDetailTab; label: string; icon: string; count?: number }>>(() => [
    { key: 'overview', label: $t('IotDeviceDetail.detail.tab.overview'), icon: 'AppstoreOutlined' },
    { key: 'access', label: $t('IotDeviceDetail.detail.tab.access'), icon: 'WifiOutlined' },
    { key: 'thing-model', label: $t('IotDeviceDetail.detail.tab.thingModel'), icon: 'ApartmentOutlined' },
    { key: 'commands', label: $t('IotDeviceDetail.detail.tab.commands'), icon: 'CodeOutlined' },
    { key: 'data', label: $t('IotDeviceDetail.detail.tab.data'), icon: 'LineChartOutlined' },
    ...(processingSections.value.length ? [{ key: deviceProcessingEntry.key, label: $t(deviceProcessingEntry.labelKey), icon: deviceProcessingEntry.icon }] : []),
    { key: 'alarm', label: $t('DeviceAlarm.title.page'), icon: 'AlertOutlined' },
    { key: 'documents', label: $t('DeviceDocuments.tab'), icon: 'FolderOpenOutlined' },
    ...(canViewInvalidData.value ? [{ key: 'invalid' as const, label: $t('Detail.index.957187-29'), icon: 'FileTextOutlined' }] : []),
    { key: 'logs', label: $t('IotDeviceDetail.detail.tab.logs'), icon: 'FileTextOutlined' },
    ...extensionTabs.value.filter(tab => tab.key !== 'metrics').map(tab => ({ key: tab.key, label: tab.label(), icon: tab.icon })),
  ])

  return { dataInnerTab, activeTab, activeExtension, processingSections, primaryActiveTab, tabOptions, setActiveTab, setPrimaryTab }
}
