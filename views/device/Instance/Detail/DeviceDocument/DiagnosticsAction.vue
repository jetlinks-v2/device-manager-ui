<template>
  <template v-if="canDiagnose">
    <j-permission-button :has-permission="canDiagnose" size="small" type="default" class="device-diagnostics-action shell-compact-action" @click.stop="diagnose">
      <template #icon><AIcon type="BulbOutlined" /></template>{{ $t('DeviceDiagnostics.action') }}
    </j-permission-button>
  </template>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useDeviceDiagnosticsPanel } from './useDeviceDiagnosticsPanel'
import type { DiagnosticSnapshot } from './deviceDiagnostics'

const props = defineProps<{ snapshot: DiagnosticSnapshot }>()
const { open, canDiagnoseDevice } = useDeviceDiagnosticsPanel()
const canDiagnose = computed(() => canDiagnoseDevice(props.snapshot.deviceId))

function diagnose() {
  if (canDiagnose.value) void open(props.snapshot)
}
</script>
<style scoped>
.device-diagnostics-action { padding-inline: var(--space-2); }
</style>
