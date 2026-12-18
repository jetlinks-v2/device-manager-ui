<template>
  <a-button v-if="knowledgePreviewEnabled && snapshot.deviceId" size="small" type="default" class="device-diagnostics-action shell-compact-action" @click.stop="open(snapshot)">
    <template #icon><AIcon type="BulbOutlined" /></template>{{ $t('DeviceDiagnostics.action') }}
  </a-button>
</template>
<script setup lang="ts">
import { useDeviceDiagnosticsPanel } from './useDeviceDiagnosticsPanel'
import type { DiagnosticSnapshot } from './deviceDiagnostics'
import { knowledgePreviewEnabled } from './useDeviceDocuments'
defineProps<{ snapshot: DiagnosticSnapshot }>()
const { open } = useDeviceDiagnosticsPanel()
</script>
<style scoped>
.device-diagnostics-action { padding-inline: var(--space-2); }
</style>
