<template>
  <div class="detail-properties">
    <div v-if="!rows.length" class="detail-empty">
      <strong>{{ t('IotDeviceDetail.overview.emptyPropertiesTitle') }}</strong>
      <p>{{ t('IotDeviceDetail.overview.emptyPropertiesHint') }}</p>
      <div class="detail-empty__actions"><slot name="empty-action" /></div>
    </div>
    <template v-else>
      <div :key="JSON.stringify([deviceId, page])" class="detail-properties__groups">
        <section v-for="group in pagedGroups" :key="group.id" class="detail-properties__group" :aria-label="group.name">
          <h4>{{ group.name }}</h4>
          <div class="detail-properties__grid">
            <article v-for="metric in group.rows" :key="metric.id" class="detail-property">
              <header class="detail-property__head">
                <span class="detail-property__name">
                  <span v-if="metric.focused" class="detail-property__star" role="img" :aria-label="t('IotDeviceDetail.overview.focusedProperty')">★</span>
                  <span :title="metric.name">{{ metric.name }}</span>
                </span>
                <code :title="metric.identifier">{{ metric.identifier }}</code>
                <a-button v-if="!isEdit" type="text" size="small" class="detail-property__history" :aria-label="`${metric.name} · ${t('IotDeviceDetail.properties.historyAria')}`" @click="showHistory(metric)">
                  <template #icon><AIcon type="HistoryOutlined" /></template>
                </a-button>
              </header>
              <strong class="detail-property__value" :class="{ 'is-unreported': !metric.hasValue }">
                <ObjectMemberValue v-if="metric.hasValue" :value="metric.rawValue" :object="{ type: 'device', id: deviceId }"
                  :member="member(metric)" :metadata="metadata(metric)" compact @open="openObject" />
                <template v-else>{{ metric.value && metric.value !== '--' ? metric.value : t('IotDeviceDetail.overview.unreported') }}</template>
              </strong>
              <small class="detail-property__time">{{ metric.updatedAt && metric.updatedAt !== '--' ? metric.updatedAt : t('IotDeviceDetail.overview.unreported') }}</small>
            </article>
          </div>
        </section>
      </div>
      <a-pagination v-if="pages.length > 1" v-model:current="page" size="small" :page-size="1" :total="pages.length" :show-size-changer="false" show-less-items />
    </template>
    <PropertyDetail v-if="detailOpen && selected" v-model:open="detailOpen" :device-id="deviceId" :property="selected" :tone="selectedTone" />
  </div>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import ObjectMemberValue from '@jetlinks-web-core/components/ObjectOverview/ObjectMemberValue.vue'
import { useObjectPresentationRegistry } from '@jetlinks-web-core/object-capability/useObjectPresentationRegistry'
import { objectPresentation } from '@jetlinks-web-core/object-capability/presentations'
import type { ObjectMember, ObjectPropertyMetadata, ObjectReference } from '@jetlinks-web-core/object-capability/types'
import type { RealtimePropertyRow } from '../shared'
import { propertySnapshotPages } from '../hooks/propertySnapshotPages'
const PropertyDetail = defineAsyncComponent(() => import('../../../views/device/list/components/device-detail/IotDevicePropertyDetailModal.vue'))
const props = defineProps({ rows: { type: Array as PropType<RealtimePropertyRow[]>, required: true }, deviceId: { type: String, required: true }, pageSize: { type: Number, required: true }, isEdit: Boolean })
const { t } = useI18n()
const presentations = useObjectPresentationRegistry()
const page = ref(1), selected = ref<RealtimePropertyRow>(), detailOpen = ref(false)
const pages = computed(() => propertySnapshotPages(props.rows, props.pageSize, t('IotDeviceDetail.overview.defaultPropertyGroup')))
const pagedGroups = computed(() => pages.value[page.value - 1] || [])
const selectedTone = computed(() => selected.value?.tone === 'critical' ? 'danger' : selected.value?.tone === 'warning' ? 'warning' : selected.value?.tone === 'normal' ? 'success' : 'primary')
watch(() => props.deviceId, () => { page.value = 1; detailOpen.value = false; selected.value = undefined }, { flush: 'sync' })
watch(() => [pages.value.length, props.pageSize], () => { page.value = Math.min(page.value, Math.max(1, pages.value.length)) })
function showHistory(metric: RealtimePropertyRow) {
  if (props.isEdit) return
  selected.value = metric; detailOpen.value = true
}
function metadata(metric: RealtimePropertyRow): ObjectPropertyMetadata {
  return { id: metric.id, name: metric.name, description: metric.description, expands: metric.expands,
    valueType: { ...metric.valueType, type: typeof metric.valueType?.type === 'string' ? metric.valueType.type : metric.dataType || 'string',
      unit: typeof metric.valueType?.unit === 'string' ? metric.valueType.unit : metric.unit } }
}
function member(metric: RealtimePropertyRow): ObjectMember {
  return { ref: { type: 'device', providerId: 'device-data', kind: 'property', id: metric.id }, name: metric.name,
    sourceName: 'device-data', description: metric.description, metadata: metadata(metric) }
}
function openObject(object: ObjectReference) {
  if (props.isEdit) return
  objectPresentation(object.type, presentations.value)?.open?.({ ...object })
}
</script>
<style scoped>
.detail-properties { display: flex; flex-direction: column; gap: 10px; height: 100%; min-height: 0; overflow: hidden; }
.detail-properties > :first-child { flex: 1; }
.detail-properties__groups { display: flex; flex-direction: column; gap: var(--space-4); min-height: 0; overflow: auto; }
.detail-properties__group { min-width: 0; }
.detail-properties__group h4 { margin: 0 0 var(--space-2); color: var(--jet-theme-text-secondary); font-size: var(--fs-12); font-weight: 500; line-height: 20px; }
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
}
.detail-property__head { display: flex; align-items: center; gap: 8px; min-width: 0; width: 100%; }
.detail-property__name { display: flex; align-items: center; gap: var(--space-1); min-width: 0; flex: 1; color: var(--shell-ink-2, #4e5969); font-size: 12.5px; font-weight: 500; }
.detail-property__name > :last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.detail-property__star { color: var(--jet-theme-warning, #faad14); flex: 0 0 auto; }
.detail-property__history { flex-shrink: 0; color: var(--shell-ink-2, #4e5969); }
.detail-property code { color: var(--shell-ink-muted, #8f959e); font-family: 'SF Mono', Menlo, Consolas, ui-monospace, monospace; font-size: 11px; flex-shrink: 0; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.detail-property__value { min-width: 0; color: var(--shell-ink-1, #1f2329); font-size: 20px; font-weight: 600; line-height: 1.25; overflow-wrap: anywhere; }
.detail-property__value.is-unreported { color: var(--shell-ink-muted, #8f959e); font-size: 14px; font-weight: 500; }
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
</style>
