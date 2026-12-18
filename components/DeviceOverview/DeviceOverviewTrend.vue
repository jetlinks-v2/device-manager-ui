<template>
  <div ref="host" class="device-overview-trend" :class="{ 'device-overview-trend--empty': (!hasSamples && !pending) || unavailable, 'device-overview-trend--emphasis': emphasis }"
    :style="{ '--overview-lanes': visibleCharts.length || charts.length || 1 }" role="img" :aria-label="description" :aria-busy="pending">
    <a-spin v-if="pending" size="small" />
    <JEcharts v-else-if="hasSamples && !unavailable" :option="option" />
    <span v-else-if="!unavailable" class="device-overview-trend__empty">{{ t('IotDeviceDetail.propertyChart.empty') }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { useElementSize } from '@vueuse/core'
import { theme } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { useValueUnits } from '@jetlinks-web-core/hooks/useValueUnit'
import type { DeviceOverviewTrendRange } from './useDeviceOverviewTrend'
import type { DeviceOverviewTrendGroup } from './deviceOverviewTrendGroups'
import { declaredDeviceOverviewUnit } from './deviceOverviewTrendGroups'
import { createDeviceOverviewTrendOption } from './deviceOverviewTrendOption'

const props = defineProps({
  charts: { type: Array as PropType<DeviceOverviewTrendGroup[]>, required: true },
  colors: { type: Array as PropType<string[]>, required: true },
  queryRange: { type: Object as PropType<{ from: number; to: number }>, required: true },
  range: { type: String as PropType<DeviceOverviewTrendRange>, required: true },
  pending: Boolean,
  unavailable: Boolean,
  emphasis: Boolean,
  aggregationLabel: Function as PropType<(property: import('../../views/device/list/components/device-detail/iotDeviceDetail.types').RealtimePropertyRow) => string>,
})
const { t, locale } = useI18n()
const { token } = theme.useToken()
const units = useValueUnits()
const host = ref<HTMLElement>()
const { width, height } = useElementSize(host)
const visibleCharts = computed(() => props.charts.filter(chart => chart.series.some(series => series.points.some(point => Number.isFinite(point.value)))))
const hasSamples = computed(() => visibleCharts.value.length > 0)
const description = computed(() => props.charts.flatMap(chart => chart.series.map(item => item.property.name)).join(', '))
const option = computed(() => createDeviceOverviewTrendOption(visibleCharts.value, props.queryRange, props.range, {
  width: width.value, height: height.value, colors: props.colors,
  unitLabel: property => units.format(declaredDeviceOverviewUnit(property)) || property.unit || '',
  emptyText: t('comm.table.empty-2'), locale: locale.value,
  aggregationLabel: props.aggregationLabel,
  intervalLabel: t(`deviceOverviewVisual.bucket.${props.range}`),
  fontFamily: token.value.fontFamily, textColor: token.value.colorText,
  mutedColor: token.value.colorTextSecondary, borderColor: token.value.colorBorderSecondary,
  backgroundColor: token.value.colorBgElevated,
}))
</script>

<style scoped>
.device-overview-trend { height: max(10rem, calc(var(--overview-lanes) * 4.5rem + 1.5rem)); min-width: 0; display: flex; align-items: center; justify-content: center; }
.device-overview-trend--emphasis { flex: 1; height: auto; min-height: max(14rem, calc(var(--overview-lanes) * 5rem + 2rem)); }
.device-overview-trend--empty { height: auto; min-height: 1.5rem; }
.device-overview-trend--emphasis.device-overview-trend--empty { flex: none; }
.device-overview-trend__empty { color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
@media (max-height: 800px) { .device-overview-trend:not(.device-overview-trend--empty) { height: max(9rem, calc(var(--overview-lanes) * 4rem + 1.5rem)); } .device-overview-trend--emphasis { height: auto; min-height: max(12rem, calc(var(--overview-lanes) * 4.5rem + 1.5rem)); } }
</style>
