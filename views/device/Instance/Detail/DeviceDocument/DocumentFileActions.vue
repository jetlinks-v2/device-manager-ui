<template>
  <template v-if="documentFileId(document)">
    <a-button v-if="!downloadOnly" size="small" class="shell-compact-action document-file-action" type="default" :href="documentFileUrl(document)" target="_blank" rel="noopener noreferrer">{{ $t('DeviceDocument.index.000001-11') }}</a-button>
    <a-button size="small" class="shell-compact-action document-file-action" type="default" :href="documentFileUrl(document, true)">{{ $t('DeviceDocuments.download') }}</a-button>
  </template>
  <small v-else>{{ $t('DeviceDocuments.noFile') }}</small>
</template>
<script setup lang="ts">
import type { DeviceDocument } from '@device-manager-ui/api/deviceDocuments'
import { documentFileId, documentFileUrl } from './useDeviceDocuments'
defineProps<{ document: DeviceDocument; downloadOnly?: boolean }>()
</script>

<style scoped>
.document-file-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 4.5rem;
  line-height: 1;
  text-align: center;
}
</style>
