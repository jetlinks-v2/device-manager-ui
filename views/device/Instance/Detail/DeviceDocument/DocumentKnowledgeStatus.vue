<template>
  <a-space wrap :size="4" class="doc-knowledge-status">
    <StatusTag :text="$t(`DeviceDocuments.parse.${document.parseState ?? 'pending'}`)" :status="tone(document.parseState)" />
    <StatusTag :text="$t(`DeviceDocuments.publish.${document.publishState ?? 'unpublished'}`)" :status="tone(document.publishState)" />
  </a-space>
</template>
<script setup lang="ts">
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import type { DeviceDocument } from '@device-manager-ui/api/deviceDocuments'
defineProps<{ document: DeviceDocument }>()
const tone = (state?: string) => state === 'parsed' || state === 'published' ? 'success' : state === 'failed' ? 'error' : 'info'
</script>
