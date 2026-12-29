import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore, useSystemStore } from '@jetlinks-web-core/store'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import { isApplyDashboard } from '../../../../../utils/dashboardProject'
import { useProductStore } from '../../../../../store/product'
import { buildProductDetailTabs, buildProductDetailGroups, resolveProductDetailTab, type ProductDetailTabKey } from '../detailTabs'
import { useMetricSupport } from '@device-manager-ui/hooks/useMetricSupport'
import type { ProductCodecSupport } from '../DataAnalysis/useProductCodec'

/** URL 继续记录具体功能，路由守卫拥有离开确认，组导航不提前切换内容。 */
export function useProductDetailNavigation(support?: ProductCodecSupport) {
  const route = useRoute(), router = useRouter()
  const store = useProductStore(), auth = useAuthStore(), system = useSystemStore()
  const { t } = useI18n()
  const activeTab = ref<ProductDetailTabKey>(route.query.tab === 'Metadata' ? 'Metadata' : 'Device')
  const metricSupported = useMetricSupport()
  const visibleTabs = computed(() => buildProductDetailTabs(store.current, {
    showRules: system.showThreshold,
    showMetrics: metricSupported.value,
    showAlarm: auth.hasPermission('rule-engine/Alarm/Log:view') && system.showThreshold,
    showFirmware: auth.hasPermission('device/Firmware:view'),
    showDashboard: isApplyDashboard(),
    isNoCommunity,
    hasProductCodecProvider: support ? support.failed.value || Boolean(support.providers.value?.length) : true,
  }))
  const activeGroup = computed(() => visibleTabs.value.find(tab => tab.key === activeTab.value)?.group || 'Access')
  const tabOptions = computed(() => buildProductDetailGroups(visibleTabs.value).map(group => ({
    key: group.key, label: t(group.labelKey), icon: group.icon,
  })))
  const sectionTabs = computed(() => visibleTabs.value.filter(tab => tab.group === activeGroup.value))
  function syncActiveTab(tab?: unknown) {
    activeTab.value = resolveProductDetailTab(tab ?? activeTab.value, visibleTabs.value)
    store.tabActiveKey = activeTab.value
  }
  function handleTabChange(key: ProductDetailTabKey) {
    if (key === activeTab.value) return
    return router.replace({ query: { ...route.query, tab: key, ruleProperty: undefined, modelTab: undefined } })
  }
  function handleGroupChange(key: string) {
    if (key === activeGroup.value) return
    const first = visibleTabs.value.find(tab => tab.group === key)
    if (first) return handleTabChange(first.key)
  }
  return { activeTab, activeGroup, visibleTabs, tabOptions, sectionTabs, syncActiveTab, handleTabChange, handleGroupChange }
}

const modelSections = ['properties', 'functions', 'events', 'tags']

/** 将映射与模型定义共用同一排页签，受控切换统一交给已有路由守卫。 */
export function useProductModelNavigation() {
  const route = useRoute(), router = useRouter(), store = useProductStore()
  const canMap = computed(() => store.current.features?.some(feature => feature.id === 'diffMetadataSameProduct') || false)
  const activeKey = computed(() => route.query.tab === 'MetadataMap' && canMap.value
    ? 'mapping' : modelSections.includes(String(route.query.modelTab)) ? String(route.query.modelTab) : 'properties')
  function change(key: string) {
    if (key !== 'mapping' && !modelSections.includes(key)) return
    if (key === 'mapping' && !canMap.value) return
    return router.replace({ query: {
      ...route.query, tab: key === 'mapping' ? 'MetadataMap' : 'Metadata',
      modelTab: key === 'mapping' ? undefined : key, ruleProperty: undefined,
    } })
  }
  return { activeKey, canMap, change }
}
