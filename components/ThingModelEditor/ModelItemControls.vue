<template>
  <div ref="root" class="model-item-control" :data-control="field">
    <a-tooltip :title="help"><button type="button" class="model-cell-icon" :aria-label="help"><AIcon :type="icon" aria-hidden="true" /></button></a-tooltip>
    <div class="model-control-body">
    <EditTableFormItem v-if="field==='type' && ['properties','tags'].includes(context.kind)" :name="[index,'valueType']">
      <TypeSelect v-if="editable && editing.active" ref="select" v-model:value="record.valueType" :drafts="drafts" class="inline-edit-surface" :bordered="false" :open="dropdownOpen" @dropdownVisibleChange="dropdownOpen=$event" /><span v-show="editing.active && editable && !!summary" class="model-cell-summary model-active-summary">{{ summary }}</span>
      <div v-show="!editing.active || !editable" class="model-cell-read" :aria-label="`${record.name} · ${t('Base.columns.448718-20')}`">{{ readonlyValue(record,'valueType') }}<span v-if="summary" class="model-cell-summary">{{ summary }}</span></div>
    </EditTableFormItem>
    <EditTableFormItem v-else-if="field==='source' && context.kind==='properties'" :name="[index,'expands']">
      <a-select v-if="editable && editing.active" ref="select" class="inline-edit-surface" :value="record.expands.source" :bordered="false" :options="sourceOptions" :placeholder="t('components.Source.418270-0')" :open="dropdownOpen" @dropdownVisibleChange="dropdownOpen=$event" @change="changeSource"><template #option="{label,value}"><span class="model-control-option"><AIcon :type="getMetadataSourceIcon(String(value ?? ''))" aria-hidden="true" /><span>{{ label }}</span></span></template></a-select><span v-show="editing.active && editable && !!accessModes" class="model-cell-summary model-active-summary">{{ accessModes }}</span>
      <div v-show="!editing.active || !editable" class="model-cell-read" :aria-label="`${record.name} · ${t('ThingModelEditor.readwrite')}`">{{ record.expands.source?readonlyValue(record,'expands'):t('components.Source.418270-0') }}<span v-if="accessModes" class="model-cell-summary">{{ accessModes }}</span></div>
    </EditTableFormItem>
    <EditTableFormItem v-else-if="field==='source' && context.kind==='events'" :name="[index,'expands']"><a-select v-if="editing.active && editable" ref="select" v-model:value="record.expands.level" class="inline-edit-surface" :bordered="false" :options="EventLevel" /><div v-else class="model-cell-read">{{ readonlyValue(record,'expands') }}</div></EditTableFormItem>
    <EditTableFormItem v-else-if="field==='source' && context.kind==='functions'" :name="[index,'async']"><BooleanSelect v-if="editing.active && editable" v-model:value="record.async" allow-unset class="inline-edit-surface" :bordered="false" :placeholder="t('ThingModelEditor.responseUnset')" :true-label="t('ThingModelEditor.responseAsync')" :false-label="t('ThingModelEditor.responseSync')" :true-value="true" :false-value="false" /><div v-else class="model-cell-read">{{ asyncLabel }}</div></EditTableFormItem>
    <div v-else class="model-cell-read">{{ otherSummary }}</div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { EditTableFormItem, TypeSelect, BooleanSelect, getMetadataTypeIcon, getMetadataSourceIcon } from '../Metadata'
import { modelTypeSummary } from './model'
import { MODEL_TYPE_DRAFTS } from './types'
import type { ThingModelContext, ThingModelItem, ThingModelEditingState } from './types'
import { EventLevel } from '../../views/device/data'
import { useReadonlyMetadata } from './useReadonlyMetadata'
const props = defineProps<{
  record: ThingModelItem
  index: number
  context: ThingModelContext
  editable: boolean
  field: 'type' | 'source'
  editing: ThingModelEditingState
}>()
const getDrafts=inject<(item:ThingModelItem)=>Map<string,Record<string,unknown>>>(MODEL_TYPE_DRAFTS)
const drafts=computed(()=>getDrafts?.(props.record))
const { t } = useI18n(),
  { readonlyValue } = useReadonlyMetadata(() => props.context.kind)
const root = ref<HTMLElement>(),
  select = ref<{ focus?: () => void }>(),
  dropdownOpen = ref<boolean>()
const asyncLabel = computed(() => t(props.record.async === true ? 'ThingModelEditor.responseAsync' : props.record.async === false ? 'ThingModelEditor.responseSync' : 'ThingModelEditor.responseUnset'))
const summary = computed(() => modelTypeSummary(props.record.valueType, t, props.context.unitOptions).join(' · '))
const help = computed(() => t(`ThingModelEditor.help.${props.field === 'type'
  ? props.context.kind === 'functions' ? 'inputs' : props.context.kind === 'events' ? 'outputs' : 'type'
  : props.context.kind === 'functions' ? 'async' : props.context.kind === 'events' ? 'level' : 'source'}`))
const icon = computed(() => props.field === 'type'
  ? getMetadataTypeIcon(['properties','tags'].includes(props.context.kind) ? props.record.valueType?.type : 'object')
  : props.context.kind === 'properties' ? getMetadataSourceIcon(props.record.expands.source)
  : props.context.kind === 'events' ? 'BellOutlined' : 'ClockCircleOutlined')
const sourceOptions = computed(
  () =>
    props.context.sourceOptions || [
      { value: 'device', label: t('device.data.751276-13') },
      { value: 'manual', label: t('device.data.751276-14') },
    ]
)
function changeSource(source: unknown) {
  if (typeof source !== 'string') return
  props.record.expands = { ...props.record.expands, source, type: source === 'manual' ? ['write'] : ['report'] }
}
const modeLabels: Record<string, string> = {
  read: 'ThingModelEditor.mode.read',
  write: 'ThingModelEditor.mode.write',
  report: 'ThingModelEditor.mode.report',
}
const accessModes = computed(() =>
  props.record.expands.type?.map((mode: string) => t(modeLabels[mode] || mode)).join(' / ')
)
const otherSummary = computed(() =>
  props.context.kind === 'functions'
    ? props.field === 'type'
      ? t('ThingModelEditor.inputsCount', { count: props.record.inputs?.length || 0 })
      : readonlyValue(props.record, 'async')
    : props.context.kind === 'events'
    ? t('ThingModelEditor.outputsCount', { count: props.record.valueType?.properties?.length || 0 })
    : '—'
)
watch(
  () => [props.editing.active, props.editing.request] as const,
  async ([active]) => {
    dropdownOpen.value = undefined
    if (!active || props.editing.focus !== props.field || !props.editable) return
    await nextTick()
    if (!root.value?.getClientRects().length) return
    select.value?.focus?.()
    dropdownOpen.value = true
  }
)
</script>
<style scoped>
.model-item-control {display:grid;grid-template-columns:16px minmax(0,1fr);gap:8px;min-width:0;font:inherit}
.model-cell-icon {border:0;padding:0;background:none;cursor:help;width:16px;display:flex;align-items:center;justify-content:center;height:32px;font-size:14px;color:var(--ink-3,#8c8c8c)}
.model-control-body {min-width:0}
.model-control-option {display:flex;align-items:center;gap:8px}
.model-cell-read {display:block;width:100%;padding:0 12px;border:0;background:none;text-align:start;font:inherit;color:inherit;line-height:32px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-cell-read:focus-visible {outline:2px solid var(--jet-theme-primary,#1677ff);outline-offset:2px}
.model-cell-read span {color:var(--ink-3,#8c8c8c);font-size:12px}
.model-cell-summary {display:block;line-height:16px;color:var(--ink-3,#8c8c8c);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-active-summary {padding-inline:12px}
.model-item-control :deep(.ant-select) {width:100%;font:inherit}
.model-item-control :deep(.ant-select-selector) {font:inherit}
</style>
