<template>
  <section v-if="visible" class="device-overview-observation" :aria-label="t('IotDeviceDetail.connection.title')">
    <header>
      <strong><AIcon type="ApiOutlined" aria-hidden="true" />{{ t('deviceOverviewVisual.currentObservation') }}</strong>
      <span v-if="context.activityText" class="device-overview-observation__activity">{{ context.activityText }}</span>
    </header>
    <DeviceOverviewTimestamp v-if="state.sampledAt" :value="state.sampledAt" :label="t('deviceOverviewVisual.sampleTime')" />
    <span v-if="unavailable" class="device-overview-observation__state">{{ unavailable }}</span>
    <div v-else-if="state.sampledAt" class="device-overview-observation__readings">
      <a-tooltip v-for="metric in metrics" :key="metric.key" :title="readingLabel(metric)" :trigger="['hover', 'focus']">
        <span class="device-overview-observation__metric" tabindex="0" :aria-label="readingLabel(metric)">
          <AIcon :type="metric.icon" aria-hidden="true" /><span>{{ metric.loading ? '…' : metric.available ? metric.value : '--' }}</span>
        </span>
      </a-tooltip>
    </div>
    <span v-else>{{ t('IotDeviceDetail.connection.waiting') }}</span>
  </section>
</template>

<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDeviceConnectionObservationSource } from '../../deviceDetailConnection'
import { useDeviceConnectionMetrics } from '../device-detail/useDeviceConnectionMetrics'
import { useDeviceConnectionContext } from '../device-detail/useDeviceConnectionContext'
import DeviceOverviewTimestamp from './DeviceOverviewTimestamp.vue'

const props = defineProps<{ deviceId: string; preview: boolean; scope?: string }>()
const { t } = useI18n()
const source = useDeviceConnectionObservationSource({
  get deviceId() { return props.preview ? '' : props.deviceId },
  get scope() { return props.scope },
  get status() { return 'unknown' },
  get observe() { return !props.preview },
})
const { observation } = source
const { metrics } = useDeviceConnectionMetrics(observation)
const context = useDeviceConnectionContext(observation, source.status)
const state = toRef(observation, 'state')
const readingLabel = (metric: (typeof metrics.value)[number]) => `${t(`IotDeviceDetail.connection.${metric.key}`)} · ${metric.loading ? t('IotDeviceDetail.connection.waiting') : metric.value}`
const unavailable = computed(() => !observation.access.allowed || state.value.status === 'forbidden' ? t('runtimeDiagnostics.deviceSessions.forbidden')
  : state.value.status === 'unsupported' ? t('runtimeDiagnostics.deviceSessions.unsupported')
    : state.value.status === 'error' ? t('IotDeviceDetail.connection.refreshFailed')
      : observation.paused ? t('runtimeDiagnostics.deviceSessions.paused') : '')
const visible = computed(() => !props.preview)
</script>

<style scoped>
.device-overview-observation { display:flex; flex-direction:column; gap:var(--space-2); min-width:0; color:var(--jet-theme-text-secondary); font-size:var(--fs-12); font-variant-numeric:tabular-nums; }
.device-overview-observation > header { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:var(--space-1) var(--space-2); }
.device-overview-observation strong { display:inline-flex; align-items:center; gap:var(--space-1); color:var(--jet-theme-text); font-weight:500; }
.device-overview-observation__readings { display:flex; flex-wrap:wrap; gap:var(--space-2) var(--space-3); }
.device-overview-observation__metric { display:inline-flex; align-items:center; gap:var(--space-1); max-width:100%; color:var(--jet-theme-text); font-size:var(--fs-14); overflow-wrap:anywhere; }
.device-overview-observation__metric > .anticon { color:var(--jet-theme-text-secondary); }
.device-overview-observation__metric:focus-visible { outline:2px solid var(--jet-theme-primary); outline-offset:2px; }
.device-overview-observation__activity { overflow-wrap:anywhere; }
.device-overview-observation__state { color:var(--jet-theme-text-secondary); }
</style>
