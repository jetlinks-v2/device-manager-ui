<template>
  <div class="detail-message">
    <div class="detail-message__summary">
      <div class="detail-message__totals">
        <span>
          {{ t('IotDeviceDetail.overview.upstreamMessages') }}
          <strong :class="{ 'is-zero': totals.up === 0 }">{{ displayCount(totals.up) }}</strong>
          <DocumentHelp code="iot-user-device-list" help-key="overview.upstreamMessages" />
        </span>
        <span>
          {{ t('IotDeviceDetail.overview.downstreamMessages') }}
          <strong :class="{ 'is-zero': totals.down === 0 }">{{ displayCount(totals.down) }}</strong>
          <DocumentHelp code="iot-user-device-list" help-key="overview.downstreamMessages" />
        </span>
      </div>
      <span class="detail-message__traffic">{{ t('IotDeviceDetail.overview.trafficLegend', { upstream: traffic.up, downstream: traffic.down }) }}</span>
    </div>
    <JEcharts v-if="showChart && hasActivity" class="detail-message__chart" :option="option" />
    <div v-else-if="showChart" class="detail-message__empty">
      <span>{{ t('IotDeviceDetail.overview.emptyMessageTrend') }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import type { PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatCount } from '../../../views/device/list/components/device-detail/iotDeviceOverviewCharts'
defineProps({
  option: { type: Object, required: true },
  totals: { type: Object as PropType<{ up?: number; down?: number }>, required: true },
  traffic: { type: Object as PropType<{ up: string; down: string }>, required: true },
  showChart: { type: Boolean, default: true },
  hasActivity: { type: Boolean, default: true },
})
const { t } = useI18n()
const displayCount = (value: number | undefined) => value === undefined ? '--' : formatCount(value)
</script>
<style scoped>
.detail-message { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: 10px; font-variant-numeric: tabular-nums; }
.detail-message__summary {
  display: flex;
  flex-shrink: 0;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
  color: var(--shell-ink-muted, #8f959e);
  font-size: 12px;
}
.detail-message__totals { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.detail-message__totals > span { display: inline-flex; align-items: baseline; gap: 6px; }
.detail-message__totals strong { color: var(--shell-ink-1, #1f2329); font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; }
.detail-message__totals strong.is-zero { color: var(--shell-ink-disabled, #c9cdd4); font-weight: 500; }
.detail-message__traffic { margin-left: auto; overflow-wrap: anywhere; }
.detail-message__chart { flex: 1; min-height: 0; width: 100%; min-width: 0; }
.detail-message__empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 5rem;
  border-radius: var(--r-4, 10px);
  background: var(--shell-surface-solid, #ffffff);
  color: var(--shell-ink-muted, #8f959e);
  font-size: 13px;
}
</style>
