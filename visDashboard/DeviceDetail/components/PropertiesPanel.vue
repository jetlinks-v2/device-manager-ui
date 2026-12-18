<template>
  <div class="detail-properties">
    <div v-if="!rows.length" class="detail-empty">
      <strong>{{ t('IotDeviceDetail.overview.emptyPropertiesTitle') }}</strong>
      <p>{{ t('IotDeviceDetail.overview.emptyPropertiesHint') }}</p>
      <div class="detail-empty__actions"><slot name="empty-action" /></div>
    </div>
    <template v-else>
      <div class="detail-properties__grid">
        <button
          v-for="metric in paged"
          :key="metric.id"
          type="button"
          class="detail-property"
          @click="openHistory(metric)"
        >
          <span class="detail-property__head">
            <span class="detail-property__name" :title="metric.name">{{ metric.name }}</span>
            <code :title="metric.identifier">{{ metric.identifier }}</code>
          </span>
          <span class="detail-property__value" :class="{ 'is-unreported': isUnreported(metric) }">
            <strong>{{ displayValue(metric) }}</strong>
            <em v-if="!isUnreported(metric) && getPropertyDisplayUnit(metric)">{{ getPropertyDisplayUnit(metric) }}</em>
          </span>
          <small class="detail-property__time">{{ metric.updatedAt && metric.updatedAt !== '--' ? metric.updatedAt : t('IotDeviceDetail.overview.unreported') }}</small>
        </button>
      </div>
      <a-pagination v-if="rows.length > pageSize" v-model:current="page" size="small" :page-size="pageSize" :total="rows.length" :show-size-changer="false" show-less-items />
    </template>
    <PropertyDetail v-if="detailOpen && selected" v-model:open="detailOpen" :device-id="deviceId" :property="selected" :tone="selectedTone" />
  </div>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import { getPropertyDisplayValue, getPropertyDisplayUnit } from '../../../views/device/list/components/device-detail/iotDevicePropertyDisplay'
import type { RealtimePropertyRow } from '../shared'

const PropertyDetail = defineAsyncComponent(() => import('../../../views/device/list/components/device-detail/IotDevicePropertyDetailModal.vue'))
const props = defineProps({ rows: { type: Array as PropType<RealtimePropertyRow[]>, required: true }, deviceId: { type: String, required: true }, pageSize: { type: Number, required: true }, isEdit: Boolean })
const { t } = useI18n()
const page = ref(1), selected = ref<RealtimePropertyRow>(), detailOpen = ref(false)
const paged = computed(() => props.rows.slice((page.value - 1) * props.pageSize, page.value * props.pageSize))
const selectedTone = computed(() => selected.value?.tone === 'critical' ? 'danger' : selected.value?.tone === 'warning' ? 'warning' : selected.value?.tone === 'normal' ? 'success' : 'primary')
watch(() => props.deviceId, () => { page.value = 1; detailOpen.value = false; selected.value = undefined }, { flush: 'sync' })
watch(() => [props.rows.length, props.pageSize], () => { page.value = Math.min(page.value, Math.max(1, Math.ceil(props.rows.length / props.pageSize))) })
function isUnreported(metric: RealtimePropertyRow) {
  const val = getPropertyDisplayValue(metric)
  return val === '--' || val === ''
}
function displayValue(metric: RealtimePropertyRow) {
  return isUnreported(metric) ? t('IotDeviceDetail.overview.unreported') : getPropertyDisplayValue(metric)
}
function openHistory(metric: RealtimePropertyRow) {
  if (props.isEdit) return
  selected.value = metric; detailOpen.value = true
}
</script>
<style scoped>
.detail-properties { display: flex; flex-direction: column; gap: 10px; height: 100%; min-height: 0; overflow: auto; }
.detail-properties > :first-child { flex: 1; }
.detail-properties__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-content: start; gap: 10px; }
.detail-property {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 12px 14px;
  border: 0;
  border-radius: var(--r-5, 12px);
  background: var(--shell-surface-solid, #ffffff);
  text-align: left;
  font-family: inherit;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: background-color 160ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1);
}
.detail-property:hover { background: var(--shell-surface-hover, #fafbfc); }
.detail-property:active { transform: scale(0.985); }
.detail-property:focus-visible { outline: 2px solid var(--shell-input-focus-border, #1677ff); outline-offset: 2px; }
.detail-property__head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; width: 100%; }
.detail-property__name { color: var(--shell-ink-2, #4e5969); font-size: 12.5px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.detail-property code { color: var(--shell-ink-muted, #8f959e); font-family: 'SF Mono', Menlo, Consolas, ui-monospace, monospace; font-size: 11px; flex-shrink: 0; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.detail-property__value { display: flex; align-items: baseline; gap: 4px; min-width: 0; }
.detail-property__value strong { color: var(--shell-ink-1, #1f2329); font-size: 20px; font-weight: 600; line-height: 1.25; overflow-wrap: anywhere; }
.detail-property__value.is-unreported strong { color: var(--shell-ink-muted, #8f959e); font-size: 14px; font-weight: 500; }
.detail-property__value em { color: var(--shell-ink-muted, #8f959e); font-size: 12px; font-style: normal; }
.detail-property__time { color: var(--shell-ink-muted, #8f959e); font-size: 11.5px; line-height: 1.4; }
.detail-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 20px 16px;
  border-radius: var(--r-5, 12px);
  background: var(--shell-surface-solid, #ffffff);
  text-align: center;
}
.detail-empty strong { color: var(--shell-ink-1, #1f2329); font-size: 14px; font-weight: 600; }
.detail-empty p { margin: 0; max-width: 34ch; color: var(--shell-ink-muted, #8f959e); font-size: 12.5px; line-height: 1.5; }
.detail-empty__actions { margin-top: 6px; }
.detail-empty__actions:empty { display: none; }
.detail-properties .ant-pagination { flex: 0; text-align: right; }
@container device-detail-widget (max-width: 360px) { .detail-properties__grid { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .detail-property { transition: none; } }
</style>
