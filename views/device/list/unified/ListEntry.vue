<template>
  <UnifiedDeviceListSkeleton v-if="legacyEdgeLink && edgeTarget" edge-nodes />
  <CloudEmpty v-else-if="legacyEdgeLink" type="page" :description="t('UnifiedDeviceList.gatewayUnavailable')" />
  <DeviceListPage v-else :key="video ? 'video' : 'device'" :video="video" />
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { CloudEmpty } from '@jetlinks-web-core/components'
import { useMenuStore } from '@jetlinks-web-core/store'
import { getDeviceListRouteContext, isIotDeviceListEntry } from '../hooks/useIotDeviceRouting'
import DeviceListPage from './index.vue'
import UnifiedDeviceListSkeleton from './UnifiedDeviceListSkeleton.vue'

const route = useRoute()
const router = useRouter()
const menu = useMenuStore()
const { t } = useI18n()
const video = computed(() => !isIotDeviceListEntry(route) && (getDeviceListRouteContext(route)?.type === 'video'
  || route.query.type === 'video' || route.path.endsWith('/video')))
// 旧收藏只做地址迁移，不能在设备页消费节点的接入动作或加载设备数据。
const legacyEdgeLink = computed(() => route.path === '/resources/devices/list' && route.query.type === 'gateway')
const edgeTarget = computed(() => legacyEdgeLink.value ? menu.getMenu('iot-user-edge-node-list') : undefined)
watch(edgeTarget, target => {
  if (!target) return
  const { type: _type, ...query } = route.query
  void router.replace({ name: target.routeName, query, hash: route.hash })
}, { immediate: true })
</script>
