<template>
  <a-spin v-if="legacyEdgeLink && edgeTarget" />
  <CloudEmpty v-else-if="legacyEdgeLink" type="page" :description="t('UnifiedDeviceList.gatewayUnavailable')" />
  <template v-else>
    <PageChrome v-if="showTypeTabs" flush>
      <SlantedTabs :active-key="video ? 'video' : 'device'" :options="typeTabs" @change="changeType(String($event))" />
    </PageChrome>
    <DeviceListPage :key="video ? 'video' : 'device'" :video="video" />
  </template>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { CloudEmpty } from '@jetlinks-web-core/components'
import { useMenuStore } from '@jetlinks-web-core/store'
import SlantedTabs from '@jetlinks-web-core/components/SlantedTabs'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'
import type { DeviceListProvider } from '../../../../deviceListProvider'
import { useSupportedDeviceListProviders } from '../hooks/useSupportedDeviceListProviders'
import { isIotDeviceListEntry } from '../hooks/useIotDeviceRouting'
import DeviceListPage from './index.vue'

const route = useRoute()
const router = useRouter()
const menu = useMenuStore()
const { t } = useI18n()
const video = computed(() => !isIotDeviceListEntry(route) && (route.query.type === 'video' || route.path.endsWith('/video')))
const registered = moduleRegistry.getAllModuleIds().flatMap(id =>
  Object.values(moduleRegistry.getResource(id, 'deviceListProviders') || {}) as DeviceListProvider[])
const authorizedVideoProviders = computed(() => registered.filter(provider =>
  provider.id === 'video' && menu.hasMenu(provider.menuCode)))
const supportedVideoProviders = useSupportedDeviceListProviders(authorizedVideoProviders)
const showTypeTabs = computed(() => !isIotDeviceListEntry(route) && supportedVideoProviders.value.length > 0)
const typeTabs = computed(() => [
  { key: 'device', label: t('UnifiedDeviceList.allDevices') },
  { key: 'video', label: t('UnifiedDeviceList.videoDevices') },
])
function changeType(type: string) {
  if (!showTypeTabs.value || !['device', 'video'].includes(type) || video.value === (type === 'video')) return
  const { type: _type, q: _q, status: _status, ...query } = route.query
  void router.replace({ path: route.path.replace(/\/video\/?$/, ''),
    query: { ...query, ...(type === 'video' ? { type } : {}) }, hash: route.hash })
}
// 旧收藏只做地址迁移，不能在设备页消费节点的接入动作或加载设备数据。
const legacyEdgeLink = computed(() => route.path === '/resources/devices/list' && route.query.type === 'gateway')
const edgeTarget = computed(() => legacyEdgeLink.value ? menu.getMenu('iot-user-edge-node-list') : undefined)
watch(edgeTarget, target => {
  if (!target) return
  const { type: _type, ...query } = route.query
  void router.replace({ name: target.routeName, query, hash: route.hash })
}, { immediate: true })
</script>
