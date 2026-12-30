<template>
  <UnifiedDeviceListSkeleton v-if="pending" edge-nodes />
  <DeviceList v-else-if="gateway" :gateway="gateway">
    <template #guide="{ request, configurationRequest, projectId, refresh }">
      <component
        :is="gateway.listGuide"
        v-if="gateway.listGuide"
        active
        :request="request"
        :configuration-request="configurationRequest"
        :project-id="projectId"
        @refresh="refresh"
      />
    </template>
  </DeviceList>
  <CloudEmpty v-else type="page" :description="t('UnifiedDeviceList.gatewayUnavailable')">
    <a-button @click="retry++">{{ t('UnifiedDeviceList.retry') }}</a-button>
  </CloudEmpty>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CloudEmpty } from '@jetlinks-web-core/components'
import { useAuthStore, useMenuStore } from '@jetlinks-web-core/store'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'
import type { DeviceListProvider } from '../../../../deviceListProvider'
import { useSupportedDeviceListProviders } from '../hooks/useSupportedDeviceListProviders'
import DeviceList from './index.vue'
import UnifiedDeviceListSkeleton from './UnifiedDeviceListSkeleton.vue'

const { t } = useI18n()
const menu = useMenuStore()
const auth = useAuthStore()
const retry = ref(0)
const pending = ref(false)
// 直链也需复核菜单与服务能力。确认前不挂载列表，避免查询设备或执行其新增动作。
const candidates = computed(() => {
  retry.value
  const provider = moduleRegistry.getResourceItem<DeviceListProvider>('edge-master-ui', 'deviceListProviders', 'gateway')
  return provider && menu.hasMenu(provider.menuCode) && auth.hasPermission(`${provider.menuCode}:view`) ? [provider] : []
})
const supported = useSupportedDeviceListProviders(candidates, pending)
const gateway = computed(() => supported.value[0])
</script>
