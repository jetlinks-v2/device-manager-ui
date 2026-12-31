<template>
  <component v-if="KnowledgePanels" :is="KnowledgePanels" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import type { DeviceInstance } from '@device-manager-ui/types/Instance'
import { resolveIotProjectId } from '../hooks/useIotDeviceRouting'
import { mapApiDevice } from '../services/adapters/iotDeviceApiAdapter'
import { useDeviceDetailAgent } from './useDeviceDetailAgent'

const props = defineProps<{
  deviceId?: string
  deviceDetail?: Partial<DeviceInstance>
  tabs?: readonly string[]
  tabLabels?: Readonly<Record<string, string>>
  navigateTab?: (tab: string) => Promise<unknown>
  defaultTab?: string
}>()

const route = useRoute()
const device = computed(() => props.deviceDetail?.id
  ? mapApiDevice(props.deviceDetail, resolveIotProjectId(route))
  : undefined)

const { KnowledgePanels } = useDeviceDetailAgent({
  device,
  deviceId: () => props.deviceId,
  tabs: () => props.tabs,
  tabLabels: () => props.tabLabels,
  navigateTab: props.navigateTab,
  defaultTab: () => props.defaultTab,
})
</script>
