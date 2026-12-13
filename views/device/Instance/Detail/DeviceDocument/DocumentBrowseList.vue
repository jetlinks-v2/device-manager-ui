<template>
  <ul class="document-browse-list">
    <li v-for="document in documents" :key="document.id">
      <div>
        <a v-if="documentFileId(document)" class="document-browse-list__filename" :href="documentFileUrl(document)"
          target="_blank" rel="noopener noreferrer">{{ documentName(document) }}</a>
        <strong v-else class="document-browse-list__filename">{{ documentName(document) }}</strong>
        <small>{{ $t(documentTypeKey(document.documentType)) }} · {{ $t(isProduct ? 'DeviceDocuments.product' : documentSourceKey(document.inherited)) }}</small>
      </div>
      <div class="document-browse-list__actions"><DocumentFileActions :document="document" download-only /></div>
    </li>
  </ul>
</template>

<script setup lang="ts">
import type { DeviceDocument } from '@device-manager-ui/api/deviceDocuments'
import DocumentFileActions from './DocumentFileActions.vue'
import { documentFileId, documentFileUrl, documentName, documentSourceKey, documentTypeKey } from './useDeviceDocuments'

defineProps<{ documents: DeviceDocument[]; isProduct?: boolean }>()
</script>

<style scoped>
.document-browse-list { list-style: none; padding: 0; margin: 0; }
.document-browse-list li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--space-2);
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--line);
}
.document-browse-list__actions { display: flex; white-space: nowrap; }
.document-browse-list__filename { overflow-wrap: anywhere; }
a.document-browse-list__filename { color:var(--jet-theme-primary,#1677ff); font-weight:500; }
a.document-browse-list__filename:hover { text-decoration:underline; text-underline-offset:3px; }
.document-browse-list small { display: block; color: var(--jet-theme-text-secondary); }
</style>
