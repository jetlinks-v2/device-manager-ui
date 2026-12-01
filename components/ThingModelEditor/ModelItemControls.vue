<template>
  <div ref="root" class="model-item-control" :class="{'is-property-source':field==='source' && context.kind==='properties'}" :data-control="field">
    <div class="model-control-body">
    <EditTableFormItem v-if="field==='type' && ['properties','tags'].includes(context.kind)" :name="[index,'valueType']">
      <div v-if="editable && editing.active" class="model-field-edit" :class="{'has-icon':icon}"><AIcon v-if="icon" class="model-value-icon" :type="icon" aria-hidden="true" /><TypeSelect ref="select" v-model:value="record.valueType" :drafts="drafts" class="inline-edit-surface model-field-input" :bordered="false" :open="dropdownOpen" :aria-label="t('Base.columns.448718-20')" :aria-description="help" @dropdownVisibleChange="dropdownOpen=$event" /></div><span v-show="editing.active && editable && !!summary" class="model-cell-summary model-active-summary" :class="{'has-icon':icon}">{{ summary }}</span>
      <div v-show="!editing.active || !editable" class="model-cell-read" :class="{'has-icon':icon}" :aria-label="`${record.name} · ${t('Base.columns.448718-20')}`"><span class="model-cell-value" :title="help"><AIcon v-if="icon" class="model-value-icon" :type="icon" aria-hidden="true" /><span>{{ readonlyValue(record,'valueType') }}</span></span><span v-if="summary" class="model-cell-summary">{{ summary }}</span></div>
    </EditTableFormItem>
    <EditTableFormItem v-else-if="field==='source' && context.kind==='properties'" :name="[index,'expands']">
      <div v-if="editable && editing.active" class="model-field-edit" :class="{'has-icon':icon}"><AIcon v-if="icon" class="model-value-icon" :type="icon" aria-hidden="true" /><a-select ref="select" class="inline-edit-surface model-field-input" :value="record.expands.source" :bordered="false" :options="sourceOptions" :placeholder="t('components.Source.418270-0')" :open="dropdownOpen" :aria-label="t('Base.columns.448718-22')" :aria-description="help" @dropdownVisibleChange="dropdownOpen=$event" @change="changeSource"><template #option="{label,value}"><span class="model-control-option"><AIcon :type="getMetadataSourceIcon(String(value ?? ''))" aria-hidden="true" /><span>{{ label }}</span></span></template></a-select></div><span v-show="editing.active && editable && !!accessModes" class="model-cell-summary model-active-summary" :class="{'has-icon':icon}">{{ accessModes }}</span>
      <div v-show="!editing.active || !editable" class="model-cell-read" :class="{'has-icon':icon}" :aria-label="`${record.name} · ${t('ThingModelEditor.readwrite')}`"><span class="model-cell-value" :title="help"><AIcon v-if="icon" class="model-value-icon" :type="icon" aria-hidden="true" /><span>{{ record.expands.source?readonlyValue(record,'expands'):t('ThingModelEditor.sourceUnset') }}</span></span><span v-if="accessModes" class="model-cell-summary">{{ accessModes }}</span></div>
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
const icon = computed(() => {
  const value = props.field === 'type'
  ? getMetadataTypeIcon(['properties','tags'].includes(props.context.kind) ? props.record.valueType?.type : 'object')
  : props.context.kind === 'properties' ? getMetadataSourceIcon(props.record.expands.source)
  : props.context.kind === 'events' ? 'BellOutlined' : 'ClockCircleOutlined'
  return value === 'QuestionCircleOutlined' ? '' : value
})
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
.model-item-control {min-width:0;font:inherit}
.model-control-body {min-width:0}
.model-control-option {display:flex;align-items:center;gap:8px}
.model-cell-value {position:relative;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-cell-value > .model-value-icon {inset-inline-start:0}
.model-cell-read.has-icon .model-cell-value {padding-inline-start:20px}
.model-value-icon {position:absolute;inset-inline-start:12px;top:9px;font-size:14px;color:var(--ink-3,#8c8c8c);pointer-events:none}
.model-field-edit {position:relative}
.model-field-edit.has-icon > .model-field-input {padding-inline-start:20px}
.model-active-summary.has-icon {padding-inline-start:32px}
.model-cell-read {display:flex;flex-wrap:wrap;align-items:baseline;gap:0 6px;width:100%;padding:0 12px;border:0;background:none;text-align:start;font:inherit;color:inherit;line-height:32px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-cell-read > .model-cell-value {max-width:100%}
.model-cell-read > .model-cell-summary {white-space:normal}
.is-property-source .model-cell-read {font-size:12px;color:var(--ink-2,#595959)}
.model-cell-summary {display:block;line-height:16px;color:var(--ink-3,#8c8c8c);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-active-summary {padding-inline:12px}
.model-item-control :deep(.ant-select) {width:100%;font:inherit}
.model-item-control :deep(.ant-select-selector) {font:inherit}
</style>
