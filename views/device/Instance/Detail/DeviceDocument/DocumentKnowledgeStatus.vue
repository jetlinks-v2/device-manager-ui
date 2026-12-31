<template>
  <a-space v-if="statusText || document.knowledgeMessage" wrap :size="4" class="doc-knowledge-status">
    <StatusTag v-if="statusText" :text="statusText" :status="statusTone(statusKey)" />
    <a-tooltip v-if="document.knowledgeMessage" :title="document.knowledgeMessage">
      <AIcon type="InfoCircleOutlined" />
    </a-tooltip>
  </a-space>
  <span v-else>—</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import type { DeviceDocument } from '@device-manager-ui/api/deviceDocuments'
import { knowledgeStatusValue } from './useDeviceDocuments'

const props = defineProps<{ document: DeviceDocument }>()
const statusKey = computed(() => knowledgeStatusValue(props.document))
const statusText = computed(() => {
  const status = props.document.knowledgeStatus
  return typeof status === 'object' ? status?.text : undefined
})
const statusTone = (status?: string) => {
  if (status === 'failed') return 'error'
  if (status === 'syncing' || status === 'submitted') return 'processing'
  if (status === 'withdrawn') return 'default'
  return 'info'
}
</script>
