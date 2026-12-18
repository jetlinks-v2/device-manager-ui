<template>
  <article class="detail-stat" :class="{ 'is-zero': card.isZero }" :data-key="card.key">
    <div class="detail-stat__label" :title="title || card.label">{{ title || card.label }}</div>
    <div class="detail-stat__main">
      <strong :title="card.value">{{ card.value }}</strong>
      <em v-if="card.unit">{{ card.unit }}</em>
    </div>
    <div class="detail-stat__sub" :title="card.sub">{{ card.sub }}</div>
    <JEcharts v-if="!card.isZero" class="detail-stat__spark" :option="card.chartOption" />
  </article>
</template>
<script setup lang="ts">
import type { PropType } from 'vue'
import type { OverviewStatCard } from '../../../views/device/list/components/device-detail/iotDeviceOverviewCharts'
defineProps({ card: { type: Object as PropType<OverviewStatCard>, required: true }, title: String })
</script>
<style scoped lang="less">
.detail-stat {
  position: relative;
  height: 100%;
  display: grid;
  align-content: center;
  grid-template-columns: minmax(0, 1fr) 4.5rem;
  gap: 3px 12px;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.detail-stat.is-zero {
  grid-template-columns: minmax(0, 1fr);
}
.detail-stat__label {
  grid-column: 1 / -1;
  color: var(--shell-ink-muted, #8f959e);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.detail-stat__main {
  display: flex;
  align-items: baseline;
  min-width: 0;
}
.detail-stat__main strong {
  color: var(--shell-ink-1, #1f2329);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.detail-stat.is-zero .detail-stat__main strong {
  color: var(--shell-ink-disabled, #c9cdd4);
  font-weight: 500;
}
.detail-stat__main em {
  margin-left: 4px;
  font-style: normal;
  font-size: 12px;
  color: var(--shell-ink-muted, #8f959e);
}
.detail-stat__sub {
  color: var(--shell-ink-muted, #8f959e);
  font-size: 12px;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.detail-stat__spark {
  grid-column: 2;
  grid-row: 2 / 4;
  width: 100%;
  height: 2rem;
  align-self: center;
}
.detail-stat[data-key="active"] .detail-stat__main { grid-column: 1 / -1; }
.detail-stat[data-key="active"] .detail-stat__main strong { word-break: keep-all; }
.detail-stat[data-key="active"] .detail-stat__spark { grid-row: 3; height: 1.25rem; }
@container device-detail-widget (max-width: 260px) {
  .detail-stat { grid-template-columns: minmax(0, 1fr); }
  .detail-stat__spark, .detail-stat[data-key="active"] .detail-stat__spark { grid-column: 1; grid-row: 4; justify-self: end; width: 4.875rem; }
}
</style>
