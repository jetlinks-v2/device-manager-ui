<template>
  <RemoteComponent v-if="!hideWhenEmpty || metricSupported" :class="{ 'device-overview-metrics--optional': hideWhenEmpty }"
    remote-name="rule-engine-manager-ui" component-name="MetricDeviceOverview" :component-props="{ deviceId, hideHeading: bodyOnly, previewLimit, hideWhenEmpty, cardResultAction, readCardInputHistory: readCardPropertyHistory }">
    <template v-if="!bodyOnly" #actions>
      <a-button type="text" size="small" @click="emit('openAll')">{{ t('deviceOverviewVisual.viewAllMetrics') }}</a-button>
    </template>
    <template #loading><a-spin size="small" /></template>
    <template #empty>
      <div class="device-overview-metrics__fallback">
        <p class="device-overview-metrics__message">{{ t('deviceDetailDashboard.loadError') }}</p>
        <a-button v-if="!bodyOnly" type="text" size="small" @click="emit('openAll')">{{ t('deviceOverviewVisual.viewAllMetrics') }}</a-button>
      </div>
    </template>
  </RemoteComponent>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { MetricCardResult } from '@rule-engine-manager-ui/metric'
import RemoteComponent from '@jetlinks-web-core/components/RemoteComponent/index.vue'
import { useMetricSupport } from '../../hooks/useMetricSupport'
import { useDeviceDiagnosticsPanel } from '../../views/device/Instance/Detail/DeviceDocument/useDeviceDiagnosticsPanel'
import { readCardPropertyHistory } from '../../views/device/metrics/readCardPropertyHistory'
import { metricDiagnosticSnapshot } from '../../views/device/metrics/metricDiagnostics'

const props = defineProps<{ deviceId: string; bodyOnly?: boolean; previewLimit?: number; hideWhenEmpty?: boolean }>()
const emit = defineEmits<{ openAll: [] }>()
const { t } = useI18n()
const { open, canDiagnoseDevice } = useDeviceDiagnosticsPanel()
const metricSupported = useMetricSupport(() => !!props.hideWhenEmpty && !!props.deviceId)

function cardResultAction(result: MetricCardResult) {
  if (!canDiagnoseDevice(props.deviceId)) return
  const snapshot = metricDiagnosticSnapshot({ ownerType: 'device', ownerId: props.deviceId }, result, t('DeviceDiagnostics.metric'))
  if (snapshot) return { label: t('DeviceDiagnostics.action'), run: () => open(snapshot) }
}
</script>

<style scoped>
/* An optional preview must not leave an empty grid row while it loads or has no visible metrics. */
.device-overview-metrics--optional:not(:has(> [data-device-metric-preview])) { display:none; }
.device-overview-metrics__fallback { display:flex; justify-content:space-between; align-items:center; gap:var(--space-2,8px); }
.device-overview-metrics__message { margin:0; color:var(--jet-theme-text-secondary); font-size:var(--fs-12,12px); }
</style>
