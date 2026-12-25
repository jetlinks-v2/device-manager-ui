<template>
  <section class="overview-communication" :aria-label="t('deviceOverviewVisual.communication')">
    <header>
      <div>
        <h2><AIcon type="SwapOutlined" aria-hidden="true" />{{ t('deviceOverviewVisual.communication') }}</h2>
        <span class="overview-communication__range">{{ rangeLabel }}</span>
      </div>
    </header>
    <div v-if="summary && !isUnavailable" class="overview-communication__totals">
      <span>{{ t('deviceOverviewVisual.messages') }} <strong>{{ displayCount(totals.messages) }}</strong><small>{{ t('IotDeviceDetail.overview.unit.message') }}</small></span>
      <span>
        {{ t('deviceOverviewVisual.totalTraffic') }}
        <a-tooltip v-if="exactBytes" :title="exactBytes" :trigger="['hover', 'focus']">
          <strong tabindex="0" :aria-label="exactBytes">{{ displayBytes }}</strong>
        </a-tooltip>
        <strong v-else>{{ displayBytes }}</strong>
      </span>
    </div>
    <div class="overview-communication__body">
      <slot name="current" />
      <p v-if="isUnavailable" class="overview-communication__empty">{{ t('deviceOverviewVisual.communicationUnavailable') }}</p>
      <a-spin v-else-if="loading" class="overview-communication__state" />
      <CloudEmpty v-else-if="error" class="overview-communication__state" :description="t('deviceDetailDashboard.loadError')">
        <a-button size="small" @click="retry">{{ t('deviceDetailDashboard.retry') }}</a-button>
      </CloudEmpty>
      <JEcharts v-else-if="summary && hasChart" class="overview-communication__chart" :option="option" />
      <p v-if="summary && !isUnavailable && isZeroActivity" class="overview-communication__empty">{{ t('deviceOverviewVisual.noCommunicationActivity') }}</p>
      <p v-if="summary" class="overview-communication__lifecycle">
        <span>{{ t('deviceOverviewVisual.lifecycleDuration') }}</span>
        <strong>{{ activeDuration }}</strong>
      </p>
      <slot name="alarms" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, toRef, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import CloudEmpty from '@jetlinks-web-core/components/CloudEmpty/index.vue'
import { useDeviceDetailWidget } from '@device-manager-ui/visDashboard/DeviceDetail/hooks/useDeviceDetailWidget'
import { formatBytes, formatCount, formatDuration } from '@device-manager-ui/views/device/list/components/device-detail/iotDeviceOverviewCharts'
import { communicationSummaryRange, isCommunicationUnavailable, useDeviceOverviewCommunication } from './useDeviceOverviewCommunication'
import type { SummaryRange } from '@device-manager-ui/visDashboard/DeviceDetail/shared'

const props = defineProps({ preview: Boolean, range: { type: String as PropType<SummaryRange>, default: '24h' } })
const { t } = useI18n()
const summaryRange = computed(() => communicationSummaryRange(props.range))
const isUnavailable = computed(() => isCommunicationUnavailable(props.range))
const { summary, loading, error, retry } = useDeviceDetailWidget('MessageTrend', computed(() => undefined), toRef(props, 'preview'), summaryRange)
const { hasChart, isZeroActivity, totals, option } = useDeviceOverviewCommunication(summary, t)
const rangeLabel = computed(() => t({ '1h': 'IotDeviceDetail.dataTable.range.lastHour', '24h': 'IotDeviceDetail.dataTable.range.last24Hours', '7d': 'IotDeviceDetail.timeFilter.week' }[props.range]))
const displayCount = (value: number | undefined) => value === undefined ? '--' : formatCount(value)
const displayBytes = computed(() => totals.value.traffic === undefined ? '--' : formatBytes(totals.value.traffic, 2))
const exactBytes = computed(() => {
  const bytes = totals.value.traffic
  return bytes !== undefined && bytes >= 1024 ? `${formatCount(bytes)} B` : ''
})
const activeDuration = computed(() => summary.value?.activeDuration.total === undefined ? '--' : formatDuration(summary.value.activeDuration.total))
</script>

<style scoped>
.overview-communication { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(0, 1fr); gap: var(--space-3); min-width: 0; padding: var(--space-3); border: 1px solid var(--jet-theme-border-color-1); border-radius: var(--r-3); background: var(--jet-theme-bg-container); }
.overview-communication > header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: var(--space-2) var(--space-4); min-width: 0; min-height: 1.5rem; }
.overview-communication > header > div:first-child { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); }
.overview-communication h2 { display: flex; align-items: center; gap: var(--space-2, 8px); margin: 0; font-size: var(--fs-14, 14px); font-weight: 600; line-height: 1.5; }
.overview-communication__range { color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
.overview-communication__totals { display: flex; flex-wrap: wrap; align-content: start; min-width: 0; gap: var(--space-2) var(--space-4); color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
.overview-communication__totals > span { display: inline-flex; align-items: baseline; gap: var(--space-1); }
.overview-communication__totals strong { color: var(--jet-theme-text); font-size: var(--fs-18); font-weight: 500; font-variant-numeric: tabular-nums; }
.overview-communication__totals strong[tabindex] {
  cursor: help;
  text-decoration: underline dotted var(--jet-theme-border);
  text-underline-offset: var(--space-1);
}
.overview-communication__totals small { font-size: var(--fs-12); }
.overview-communication__chart { height: 13rem; min-width: 0; width: 100%; }
.overview-communication__body { display: flex; flex-direction: column; min-width: 0; min-height: 0; gap: var(--space-3); container: overview-communication / inline-size; }
.overview-communication__empty { margin: 0; color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
.overview-communication__state { display: grid; min-height: 5rem; place-items: center; }
.overview-communication__lifecycle { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-2); margin: 0; padding-top: var(--space-3); border-top: 1px solid var(--jet-theme-border-secondary); color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
.overview-communication__lifecycle strong { color: var(--jet-theme-text); font-size: var(--fs-14); font-variant-numeric: tabular-nums; }
.overview-communication__body :slotted(.overview-alarms) { margin-top: auto; }
@container overview-communication (max-width: 350px) {
  .overview-communication__chart { height: 12.5rem; }
}
@media (max-height: 800px) { .overview-communication__chart { height: 12rem; } }
</style>
