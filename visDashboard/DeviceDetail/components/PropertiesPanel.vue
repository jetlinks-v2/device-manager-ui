<template>
  <div class="detail-properties">
    <CloudEmpty v-if="!rows.length" :description="t('IotDeviceDetail.overview.emptyPropertiesHint')"><slot name="empty-action" /></CloudEmpty>
    <template v-else>
      <div :key="JSON.stringify([deviceId, page])" class="detail-properties__groups">
        <section v-for="group in pagedGroups" :key="group.id" class="detail-properties__group" :aria-label="group.name">
          <h4>{{ group.name }}</h4>
          <div class="detail-properties__grid">
            <article v-for="metric in group.rows" :key="metric.id" class="detail-property">
              <header>
                <span class="detail-property__name">
                  <span v-if="metric.focused" class="detail-property__star" role="img" :aria-label="t('IotDeviceDetail.overview.focusedProperty')">★</span>
                  <span :title="metric.identifier">{{ metric.name }}</span>
                </span>
                <a-button v-if="!isEdit" type="text" size="small" class="detail-property__history" :aria-label="`${metric.name} · ${t('IotDeviceDetail.properties.historyAria')}`" @click="showHistory(metric)">
                  <template #icon><AIcon type="HistoryOutlined" /></template>
                </a-button>
              </header>
              <strong class="detail-property__value"><ObjectMemberValue :value="metric.hasValue ? metric.rawValue : undefined" :object="{ type: 'device', id: deviceId }" :member="member(metric)" :metadata="metadata(metric)" compact @open="openObject" /></strong>
              <small>{{ metric.updatedAt || '--' }}</small>
            </article>
          </div>
        </section>
      </div>
      <a-pagination v-if="pages.length > 1" v-model:current="page" size="default" :page-size="1" :total="pages.length" :show-size-changer="false" show-less-items />
    </template>
    <PropertyDetail v-if="detailOpen && selected" v-model:open="detailOpen" :device-id="deviceId" :property="selected" :tone="selectedTone" />
  </div>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import CloudEmpty from '@jetlinks-web-core/components/CloudEmpty/index.vue'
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
.detail-properties { display: flex; flex-direction: column; gap: var(--space-3); height: 100%; min-height: 0; overflow: hidden; }
.detail-properties > :first-child { flex: 1; }
.detail-properties__groups { display: flex; flex-direction: column; gap: var(--space-4); min-height: 0; overflow: auto; }
.detail-properties__group { min-width: 0; }
.detail-properties__group h4 { margin: 0 0 var(--space-2); color: var(--jet-theme-text-secondary); font-size: var(--fs-12); font-weight: 500; line-height: 20px; }
.detail-properties__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-content: start; gap: var(--space-3); }
.detail-property { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-1) var(--space-2); min-width: 0; padding: var(--space-2) 0; border-bottom: 1px solid var(--jet-theme-border-color-1); }
.detail-property header { display: flex; grid-column: 1 / -1; align-items: center; justify-content: space-between; gap: var(--space-2); min-width: 0; }
.detail-property__name { display: flex; align-items: baseline; gap: var(--space-1); min-width: 0; color: var(--jet-theme-text-secondary); font-size: var(--fs-12); overflow-wrap: anywhere; }
.detail-property__star { color: var(--jet-theme-warning, #faad14); flex: 0 0 auto; }
.detail-property__value { grid-column: 1; color: var(--jet-theme-text); font-size: var(--fs-18); line-height: 24px; overflow-wrap: anywhere; }
.detail-property__history { grid-column: 2; grid-row: 2; align-self: center; min-width: 24px; min-height: 24px; padding: 0; color: var(--jet-theme-text-secondary); }
.detail-property small { color: var(--jet-theme-text-secondary); font-size: var(--fs-12); font-style: normal; }
.detail-property small { grid-column: 1; }
.detail-properties .ant-pagination { flex: 0; text-align: right; }
@container device-detail-widget (max-width: 360px) { .detail-properties__grid { grid-template-columns: 1fr; } }
</style>
