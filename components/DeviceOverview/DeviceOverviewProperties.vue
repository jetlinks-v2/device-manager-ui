<template>
  <section class="device-overview-properties">
    <a-alert v-if="sourceError || error" type="warning" show-icon :message="sourceError ? t('deviceDetailDashboard.loadError') : t('deviceOverviewVisual.trendError')">
      <template #action><a-button size="small" @click="retry">{{ t('deviceDetailDashboard.retry') }}</a-button></template>
    </a-alert>
    <div v-if="!controlPanel" class="device-overview-properties__fallback-controls">
      <a-spin v-if="visibleNumeric.length && loading" size="small" />
      <DeviceOverviewTools v-model:range="range" :options="rangeOptions" :ariaLabel="t('deviceOverviewVisual.timeRange')"><slot name="actions" /></DeviceOverviewTools>
    </div>
    <a-spin v-if="sourceLoading" class="device-overview-properties__state" />
    <CloudEmpty v-else-if="!sourceError && !rows.length" :image-style="{ height: '2rem' }" :description="t('IotDeviceDetail.overview.emptyPropertiesHint')" />
    <div v-if="panelItems.length || slots['after-properties'] || slots.panels" class="device-overview-properties__panels" :class="{ 'device-overview-properties__panels--split': (panelItems.length || slots['after-properties']) && slots.panels }">
      <div v-if="panelItems.length || slots['after-properties']" class="device-overview-properties__primary">
        <div v-if="panelItems.length" class="device-overview-properties__groups">
          <section v-for="group in panelItems" :key="group.id" class="device-overview-properties__group" :aria-label="group.name">
            <header class="device-overview-properties__group-header">
              <h3><a-button type="text" size="small" :aria-expanded="!collapsed.has(group.id)" :aria-label="group.name" @click="toggleGroup(group.id)">
                <AIcon :type="collapsed.has(group.id) ? 'RightOutlined' : 'DownOutlined'" aria-hidden="true" />{{ group.name }}
              </a-button></h3>
              <div class="device-overview-properties__controls">
                <DeviceOverviewAggregation v-if="!collapsed.has(group.id)" v-model="aggregations" :rows="group.rows" />
                <DeviceOverviewTools v-if="group === controlPanel" v-model:range="range" :options="rangeOptions" :ariaLabel="t('deviceOverviewVisual.timeRange')"><slot name="actions" /></DeviceOverviewTools>
              </div>
            </header>
            <div v-if="!collapsed.has(group.id)" class="device-overview-properties__readings">
              <article v-for="metric in group.rows" :key="metric.id" class="device-overview-property">
                <header>
                  <span class="device-overview-property__name">
                    <i v-if="isNumeric(metric)" class="device-overview-property__swatch" :style="{ backgroundColor: colorFor(group, metric) }" aria-hidden="true" />
                    <span v-if="metric.focused" class="device-overview-property__star" role="img" :aria-label="t('IotDeviceDetail.overview.focusedProperty')">★</span>{{ metric.name }}
                  </span>
                  <a-button v-if="!preview" type="text" size="small" :aria-label="metric.name + ' · ' + t('IotDeviceDetail.properties.historyAria')" @click="showHistory(metric)">
                    <template #icon><AIcon type="HistoryOutlined" /></template>
                  </a-button>
                </header>
                <strong :class="{ 'device-overview-property__numeric': isNumeric(metric) }">
                  <ObjectMemberValue :value="metric.hasValue ? metric.rawValue : undefined" :object="{ type: 'device', id: deviceId }" :member="member(metric)" :metadata="metadata(metric)" compact @open="openObject" />
                </strong>
                <DeviceOverviewTimestamp :value="metric.timestamp ?? metric.updatedAt" :label="t('IotDeviceDetail.runtime.reportTime')" />
              </article>
            </div>
            <div v-if="!collapsed.has(group.id) && group.charts.length" class="device-overview-properties__trend-body">
              <DeviceOverviewTrend :emphasis="group === primaryPanel" :charts="group.charts" :colors="trendColors" :query-range="queryRange" :range="range" :aggregation-label="aggregationLabel" :pending="group.rows.some(row => pendingProperties.includes(row.identifier))" :unavailable="group.rows.some(row => failedProperties.includes(row.identifier))" />
            </div>
          </section>
          <a-button v-if="remainingGroups && !sourceLoading && !sourceError" type="text" class="device-overview-properties__more" @click="visibleBatches++">
            <AIcon type="DownOutlined" aria-hidden="true" />{{ t('deviceOverviewVisual.moreGroups', { count: remainingGroups }) }}
          </a-button>
        </div>
        <slot name="after-properties" />
      </div>
      <aside v-if="slots.panels" class="device-overview-properties__aside"><slot name="panels" :range="range" /></aside>
    </div>
    <PropertyDetail
      v-if="detailOpen && historyProperty"
      v-model:open="detailOpen"
      :device-id="deviceId"
      :property="historyProperty"
      :initial-mode="isNumeric(historyProperty) ? 'chart' : 'list'"
      tone="primary"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref, useSlots, watch, type PropType } from 'vue'
import { theme } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import CloudEmpty from '@jetlinks-web-core/components/CloudEmpty/index.vue'
import ObjectMemberValue from '@jetlinks-web-core/components/ObjectOverview/ObjectMemberValue.vue'
import { useObjectPresentationRegistry } from '@jetlinks-web-core/object-capability/useObjectPresentationRegistry'
import { objectPresentation } from '@jetlinks-web-core/object-capability/presentations'
import { useValueUnits } from '@jetlinks-web-core/hooks/useValueUnit'
import type { ObjectReference } from '@jetlinks-web-core/object-capability/types'
import type { RealtimePropertyRow } from '../../views/device/list/components/device-detail/iotDeviceDetail.types'
import { propertySnapshotPages } from '../../visDashboard/DeviceDetail/hooks/propertySnapshotPages'
import DeviceOverviewTrend from './DeviceOverviewTrend.vue'
import DeviceOverviewTools from './DeviceOverviewTools.vue'
import DeviceOverviewAggregation from './DeviceOverviewAggregation.vue'
import DeviceOverviewTimestamp from './DeviceOverviewTimestamp.vue'
import { deviceOverviewAggregateProperty, deviceOverviewAggregation, type DeviceOverviewAggregationSelection } from './deviceOverviewAggregation'
import { useDeviceOverviewCapabilities } from './useDeviceOverviewCapabilities'
import { useDeviceOverviewTrend, type DeviceOverviewTrendRange } from './useDeviceOverviewTrend'
import { declaredDeviceOverviewUnit, deviceOverviewTrendGroups } from './deviceOverviewTrendGroups'
import { deviceOverviewPropertyContentGroup, deviceOverviewPropertyMember, deviceOverviewPropertyMetadata, isDeviceOverviewTrendProperty } from './deviceOverviewPropertySemantics'

const PropertyDetail = defineAsyncComponent(() => import('../../views/device/list/components/device-detail/IotDevicePropertyDetailModal.vue'))
const props = defineProps({
  rows: { type: Array as PropType<RealtimePropertyRow[]>, required: true },
  deviceId: { type: String, required: true },
  preview: Boolean,
  scope: { type: String, default: '' },
  sourceLoading: Boolean,
  sourceError: Boolean,
})
const emit = defineEmits<{ retrySource: [] }>()
const { t } = useI18n()
const slots = useSlots()
const { token } = theme.useToken()
const presentations = useObjectPresentationRegistry()
const valueUnits = useValueUnits()
const historyProperty = ref<RealtimePropertyRow>()
const detailOpen = ref(false)
const visibleBatches = ref(1)
const collapsed = ref(new Set<string>())
const aggregations = ref<DeviceOverviewAggregationSelection>({})
const range = ref<DeviceOverviewTrendRange>('24h')
const isNumeric = isDeviceOverviewTrendProperty
const contentGroup = deviceOverviewPropertyContentGroup
const trendColors = computed(() => [token.value.colorPrimary, token.value.colorSuccess, token.value.colorWarning, token.value.colorError, token.value.colorTextSecondary])
const rangeOptions = computed<Array<{ label: string; value: DeviceOverviewTrendRange }>>(() => [
  { label: t('deviceOverviewVisual.range.1h'), value: '1h' },
  { label: t('deviceOverviewVisual.range.24h'), value: '24h' },
  { label: t('deviceOverviewVisual.range.7d'), value: '7d' },
])
const capabilityRows = useDeviceOverviewCapabilities(computed(() => props.deviceId), computed(() => props.scope), computed(() => props.preview), computed(() => props.rows))
const pages = computed(() => propertySnapshotPages(capabilityRows.value, 6, t('IotDeviceDetail.overview.defaultPropertyGroup')))
const pagedGroups = computed(() => props.sourceLoading || props.sourceError ? [] : pages.value.slice(0, visibleBatches.value).flat())
const remainingGroups = computed(() => pages.value.slice(visibleBatches.value).flat().length)
const visibleNumeric = computed(() => pagedGroups.value.filter(group => !collapsed.value.has(group.id)).flatMap(group => group.rows).filter(isNumeric))
const { points: trendPoints, queryRange, loading, error, pendingProperties, failedProperties, retry: retryTrend } = useDeviceOverviewTrend(computed(() => props.deviceId), visibleNumeric, range, computed(() => props.scope), computed(() => props.preview), aggregations)
const panels = computed(() => pagedGroups.value.map(group => {
  const numeric = group.rows.filter(row => deviceOverviewAggregation(row, aggregations.value)).map(row => deviceOverviewAggregateProperty(row, aggregations.value))
  // format reads the registry's reactive dictionary after aliases finish loading.
  numeric.forEach(metric => valueUnits.format(declaredDeviceOverviewUnit(metric)))
  return { ...group, charts: deviceOverviewTrendGroups(numeric, trendPoints.value, group.id === '__default__' ? () => undefined : valueUnits.matches) }
}))
const primaryPanel = computed(() => {
  const candidates = panels.value.filter(group => pages.value[0]?.some(initial => initial.id === group.id) && group.rows.some(isNumeric))
  let selected = candidates[0]
  for (const group of candidates.slice(1)) {
    if (!selected) { selected = group; continue }
    const priority = (item: typeof group) => [
      Number(item.rows.some(row => row.focused && isNumeric(row))),
      Number(item.rows.some(row => isNumeric(row) && contentGroup(row) === 'observations')),
    ]
    const [focused, observations] = priority(group), [selectedFocused, selectedObservations] = priority(selected)
    if (focused > selectedFocused || (focused === selectedFocused && observations > selectedObservations)) selected = group
  }
  return selected
})
const controlPanel = computed(() => primaryPanel.value ?? panels.value[0])
const panelItems = computed(() => controlPanel.value
  ? [controlPanel.value, ...panels.value.filter(group => group !== controlPanel.value)]
  : [])
watch(() => props.preview ? [] : visibleNumeric.value.map(declaredDeviceOverviewUnit), units => {
  if (units.some(Boolean)) void valueUnits.load()
}, { immediate: true })
watch([() => props.deviceId, () => props.scope], () => { historyProperty.value = undefined; detailOpen.value = false; visibleBatches.value = 1; collapsed.value = new Set(); aggregations.value = {} }, { immediate: true })
function toggleGroup(id: string) { const next = new Set(collapsed.value); if (next.has(id)) next.delete(id); else next.add(id); collapsed.value = next }
function retry() { if (props.sourceError) emit('retrySource'); else retryTrend() }
function colorFor(group: { rows: RealtimePropertyRow[] }, metric: RealtimePropertyRow) {
  const index = group.rows.filter(isNumeric).findIndex(item => item.id === metric.id)
  return trendColors.value[index % trendColors.value.length]
}
function showHistory(metric: RealtimePropertyRow) {
  if (!props.preview && !props.sourceLoading && !props.sourceError) { historyProperty.value = metric; detailOpen.value = true }
}
const metadata = deviceOverviewPropertyMetadata
const member = deviceOverviewPropertyMember
const aggregationLabel = (row: RealtimePropertyRow) => t(`deviceOverviewVisual.aggregation.${deviceOverviewAggregation(row, aggregations.value) ?? 'auto'}`)
function openObject(object: ObjectReference) { if (!props.preview) objectPresentation(object.type, presentations.value)?.open?.({ ...object }) }
</script>

<style scoped>
.device-overview-properties { display: flex; flex-direction: column; gap: var(--space-3); min-width: 0; }
.device-overview-properties h3 { margin: 0; font-size: var(--fs-14); font-weight: 500; }
.device-overview-properties__fallback-controls, .device-overview-properties__controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--space-2); min-width: 0; }
.device-overview-properties__fallback-controls { min-height: 2rem; }
.device-overview-properties__more { justify-self: center; }
.device-overview-properties__panels { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); align-items: start; min-width: 0; }
.device-overview-properties__panels--split { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); }
.device-overview-properties__groups { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); min-width: 0; }
.device-overview-properties__primary { display: grid; gap: var(--space-3); min-width: 0; }
.device-overview-properties__aside { min-width: 0; }
.device-overview-properties__group { display: grid; gap: var(--space-2); min-width: 0; padding: var(--space-3); border: 1px solid var(--jet-theme-border-color-1); border-radius: var(--r-3); background: var(--jet-theme-bg-container); }
.device-overview-properties__group-header { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: var(--space-2); min-width: 0; }
.device-overview-properties__group-header h3 { overflow-wrap: anywhere; }
.device-overview-properties__readings { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 7.5rem), 1fr)); align-content: start; gap: var(--space-2) var(--space-3); min-width: 0; margin: 0; }
.device-overview-property { display: flex; flex-direction: column; gap: var(--space-1); min-width: 0; }
.device-overview-property header { display: flex; justify-content: space-between; align-items: center; gap: var(--space-1); min-width: 0; }
.device-overview-property__name { display: inline-flex; align-items: center; gap: var(--space-1); color: var(--jet-theme-text-secondary); font-size: var(--fs-12); overflow-wrap: anywhere; }
.device-overview-property__swatch { width: .5rem; height: .5rem; flex-shrink: 0; border-radius: var(--r-1); }
.device-overview-property__star { color: var(--jet-theme-warning); }
.device-overview-property strong { overflow-wrap: anywhere; font-size: var(--fs-14); font-weight: 500; line-height: 1.3; }
.device-overview-property__numeric { --object-value-font-size: var(--fs-20); font-variant-numeric: tabular-nums; }
.device-overview-properties__trend-body { display: flex; flex-direction: column; min-width: 0; min-height: 0; gap: var(--space-1); }
.device-overview-properties__state { display: grid; place-items: center; min-height: 3rem; }
@container device-overview (max-width: 46rem) {
  .device-overview-properties__panels--split { grid-template-columns: minmax(0, 1fr); }
}
</style>
