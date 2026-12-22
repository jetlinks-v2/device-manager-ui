import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useInstanceStore } from '../../../../../store/instance'
import { detail as queryProductDetail } from '../../../../../api/product'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import { useAuthStore } from '@jetlinks-web-core/store'
import type { MetadataDocument, MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
interface RunningTab extends MetadataItem { key: string; tab: string; type: 'property' | 'event' }

/** 运行数据导航从物模型派生，产品存储策略请求只接收当前产品的结果。 */
export function useDeviceRunningTabs() {
  const { t } = useI18n(), instance = useInstanceStore(), menu = useMenuStore(), auth = useAuthStore()
  const activeKey = ref('property'), type = ref('property'), data = ref<MetadataItem>({}), value = ref(''), search = ref('')
  const metadata = computed<MetadataDocument>(() => { try { return JSON.parse(instance.current?.metadata || '{}') } catch { return {} } })
  const properties = computed(() => metadata.value.properties || [])
  const tabList = computed<RunningTab[]>(() => [{ key: 'property', tab: t('Running.index.376017-1'), type: 'property' as const },
    ...(metadata.value.events || []).filter(item => item.id).map(item => ({ ...item, key: item.id!, tab: item.name || item.id!, type: 'event' as const })),
  ].filter(item => !search.value || item.tab.includes(search.value)))
  const productStorePolicy = ref<string>(), canJumpProductConfig = computed(() => auth.hasPermission('device/Product:view') && !!instance.current.productId)
  let version = 0, disposed = false
  watch(() => instance.current.productId, async productId => {
    const request = ++version
    productStorePolicy.value = undefined
    if (!productId) return
    try {
      const response = await queryProductDetail(productId)
      if (!disposed && request === version && response.status === 200) productStorePolicy.value = response.result?.storePolicy
    } catch { /* 策略读取不阻断既有运行数据展示，底层请求统一反馈错误。 */ }
  }, { immediate: true })
  const tabChange = (key: string | number) => {
    const tab = tabList.value.find(item => item.key === key)
    if (tab) { activeKey.value = tab.key; data.value = tab; type.value = tab.type }
  }
  watch(() => instance.current.metadata, () => { search.value = ''; if (!tabList.value.some(item => item.key === activeKey.value)) { activeKey.value = 'property'; type.value = 'property' } })
  onScopeDispose(() => { disposed = true; version++ })
  return { activeKey, type, data, value, tabList, properties, canJumpProductConfig, tabChange,
    showNoneStorageTip: computed(() => productStorePolicy.value === 'none'),
    onSearch: () => { search.value = value.value; const first = tabList.value[0]; if (first) tabChange(first.key); else type.value = '' },
    jumpProductConfig: () => { if (canJumpProductConfig.value) menu.jumpPage('device/Product/Detail', { params: { id: instance.current.productId, tab: 'Device' } }) } }
}
