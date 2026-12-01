<template>
  <GatewayMappings v-if="gatewayId" :key="gatewayId" :gateway-id="gatewayId" />
  <GatewayMappings v-else-if="device.accessProvider === 'agent-device-gateway'" :key="device.id" :gateway-id="device.id" />
  <GatewayMappings v-else-if="mode === 'agent'" :key="`${device.id}/${device.parentId}`" :device-id="device.id"
                   :gateway-id="device.parentId!" />
  <EditTable v-else-if="mode === 'local'" provider="collector-gateway" />
  <a-spin v-else-if="mode === 'loading'" />
  <a-result v-else status="warning" :title="t('GatewayPoints.parentUnavailable')" />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { detail } from '@device-manager-ui/api/instance'
import EditTable from '../components/EditTable/index.vue'
import GatewayMappings from './GatewayMappings.vue'

const props = defineProps<{ gatewayId?: string }>()
const { t } = useI18n()
const store = useInstanceStore()
const device = computed(() => store.current)
const mode = ref<'loading' | 'agent' | 'local' | 'error'>('loading')
watch(() => [device.value.parentId, device.value.deviceType?.value] as const, async ([parent, type], _, cleanup) => {
  if (props.gatewayId) return
  if (!parent || type !== 'childrenDevice') { mode.value = 'local'; return }
  let active = true
  cleanup(() => { active = false })
  mode.value = 'loading'
  try {
    const res = await detail(parent)
    if (active) mode.value = res.success ? (res.result.accessProvider === 'agent-device-gateway' ? 'agent' : 'local') : 'error'
  } catch { if (active) mode.value = 'error' }
}, { immediate: true })
</script>
