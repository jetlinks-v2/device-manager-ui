<template>
  <div ref="root" class="model-item-control" :class="{'is-property-source':field==='source' && context.kind==='properties'}" :data-control="field">
    <div class="model-control-body">
    <EditTableFormItem v-if="field==='type' && ['properties','tags'].includes(context.kind)" :name="[index,'valueType']">
      <div v-if="editable && editing.active" class="model-field-edit" :class="{'has-icon':icon}"><a-tooltip :title="help"><AIcon v-if="icon" class="model-value-icon" :type="icon" tabindex="0" :aria-label="help" /></a-tooltip><TypeSelect ref="select" v-model:value="record.valueType" inline :drafts="drafts" class="model-field-input" :aria-label="t('Base.columns.448718-20')" :aria-description="help" /></div><span v-show="editing.active && editable && !!summary" class="model-cell-summary model-active-summary" :class="{'has-icon':icon}">{{ summary }}</span>
      <div v-show="!editing.active || !editable" class="model-cell-read" :class="{'has-icon':icon}" :aria-label="`${record.name} · ${t('Base.columns.448718-20')}`"><span class="model-cell-value" :title="help"><AIcon v-if="icon" class="model-value-icon" :type="icon" aria-hidden="true" /><span>{{ readonlyValue(record,'valueType') }}</span></span><span v-if="summary" class="model-cell-summary">{{ summary }}</span></div>
    </EditTableFormItem>
    <EditTableFormItem v-else-if="field==='source' && context.kind==='properties'" :name="[index,'expands']">
      <div v-if="editable && editing.active" class="model-field-edit" :class="{'has-icon':icon}"><a-tooltip :title="help"><AIcon v-if="icon" class="model-value-icon" :type="icon" tabindex="0" :aria-label="help" /></a-tooltip><Editable ref="select" class="model-field-input" type="select" :value="record.expands.source" :component-props="{options:sourceChoices,defaultOpen:true,allowClear:false,placeholder:t('ThingModelEditor.sourceUnset'),'aria-label':t('Base.columns.448718-22'),'aria-description':help}" @change="changeSource"><template #default>{{ record.expands.source?readonlyValue(record,'expands'):t('ThingModelEditor.sourceUnset') }}</template></Editable></div><span v-show="editing.active && editable && !!accessModes" class="model-cell-summary model-active-summary" :class="{'has-icon':icon}">{{ accessModes }}</span>
      <div v-show="!editing.active || !editable" class="model-cell-read" :class="{'has-icon':icon}" :aria-label="`${record.name} · ${t('ThingModelEditor.readwrite')}`"><span class="model-cell-value" :title="help"><AIcon v-if="icon" class="model-value-icon" :type="icon" aria-hidden="true" /><span>{{ record.expands.source?readonlyValue(record,'expands'):t('ThingModelEditor.sourceUnset') }}</span></span><span v-if="accessModes" class="model-cell-summary">{{ accessModes }}</span></div>
    </EditTableFormItem>
    <EditTableFormItem v-else-if="field==='source' && context.kind==='events'" :name="[index,'expands']"><Editable v-if="editing.active && editable" ref="select" v-model:value="record.expands.level" type="select" :component-props="{options:EventLevel,defaultOpen:true,'aria-label':t('ThingModelEditor.help.level')}" /><div v-else class="model-cell-read">{{ readonlyValue(record,'expands') }}</div></EditTableFormItem>
    <EditTableFormItem v-else-if="field==='source' && context.kind==='functions'" :name="[index,'async']">
      <div v-if="editing.active && editable" class="model-field-edit" :class="{'has-icon':icon}"><a-tooltip :title="responseHint" :trigger="['hover','focus']"><AIcon v-if="icon" class="model-value-icon" :type="icon" tabindex="0" :aria-label="responseHint" /></a-tooltip><BooleanSelect ref="select" v-model:value="record.async" inline allow-unset class="model-field-input" :placeholder="t('ThingModelEditor.responseUnset')" :true-label="t('ThingModelEditor.responseAsync')" :false-label="t('ThingModelEditor.responseSync')" :true-value="true" :false-value="false" :aria-label="t('ThingModelEditor.responseMode')" :aria-description="responseHint" :title="asyncLabel" /></div>
      <div v-else class="model-cell-read model-response-read" :class="{'has-icon':icon}"><a-tooltip :title="responseHint" :trigger="['hover','focus']"><span class="model-cell-value" tabindex="0" :aria-label="`${asyncLabel}：${responseHint}`"><AIcon v-if="icon" class="model-value-icon" :type="icon" aria-hidden="true" /><span>{{ asyncLabel }}</span></span></a-tooltip></div>
    </EditTableFormItem>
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
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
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
  select = ref<{ focus?: () => void; edit?: () => Promise<void> }>()
const responseMode = computed(() => props.record.async === true ? 'async' : props.record.async === false ? 'sync' : 'unset')
const asyncLabel = computed(() => t(responseMode.value === 'async' ? 'ThingModelEditor.responseAsync' : responseMode.value === 'sync' ? 'ThingModelEditor.responseSync' : 'ThingModelEditor.responseUnset'))
const responseHint = computed(() => t(`ThingModelEditor.responseHint.${responseMode.value}`))
const summary = computed(() => modelTypeSummary(props.record.valueType, t, props.context.unitOptions).join(' · '))
const help = computed(() => t(`ThingModelEditor.help.${props.field === 'type'
  ? props.context.kind === 'functions' ? 'inputs' : props.context.kind === 'events' ? 'outputs' : 'type'
  : props.context.kind === 'functions' ? 'async' : props.context.kind === 'events' ? 'level' : 'source'}`))
const icon = computed(() => {
  const value = props.field === 'type'
  ? getMetadataTypeIcon(['properties','tags'].includes(props.context.kind) ? props.record.valueType?.type : 'object')
  : props.context.kind === 'properties' ? getMetadataSourceIcon(props.record.expands.source)
  : props.context.kind === 'events' ? 'BellOutlined' : responseMode.value === 'async' ? 'ClockCircleOutlined' : responseMode.value === 'sync' ? 'SwapOutlined' : ''
  return value === 'QuestionCircleOutlined' ? '' : value
})
const sourceOptions = computed(
  () =>
    props.context.sourceOptions || [
      { value: 'device', label: t('device.data.751276-13') },
      { value: 'manual', label: t('device.data.751276-14') },
    ]
)
const sourceChoices = computed(() => sourceOptions.value.map(option=>({...option,icon:getMetadataSourceIcon(option.value)})))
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
    if (!active || props.editing.focus !== props.field || !props.editable) return
    await nextTick()
    if (!root.value?.getClientRects().length) return
    if (select.value?.edit) await select.value.edit()
    else select.value?.focus?.()
  }
)
</script>
<style scoped>
.model-item-control {min-width:0;font:inherit}
.model-control-body {min-width:0}
.model-cell-value {position:relative;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-cell-value > .model-value-icon {inset-inline-start:0}
.model-cell-read.has-icon .model-cell-value {padding-inline-start:20px}
.model-value-icon {position:absolute;inset-inline-start:12px;top:9px;font-size:14px;color:var(--ink-3,#8c8c8c)}
.model-field-edit {position:relative;display:inline-flex;max-width:100%;vertical-align:top;padding-inline:6px}
.model-field-edit > .model-field-input {min-width:0;width:auto}
.model-field-edit.has-icon > .model-field-input {margin-inline-start:20px}
.model-active-summary.has-icon {padding-inline-start:12px}
.model-cell-read {display:flex;flex-wrap:wrap;align-items:baseline;gap:0 6px;width:100%;padding:0 12px;border:0;background:none;text-align:start;font:inherit;color:inherit;line-height:32px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-cell-read > .model-cell-value {max-width:100%}
.model-cell-read > .model-cell-summary {white-space:normal}
.is-property-source {font-size:12px;color:var(--ink-2,#595959)}
.model-cell-summary {display:block;line-height:16px;color:var(--ink-3,#8c8c8c);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-active-summary {display:inline-block;max-width:100%;padding-inline:12px;line-height:32px;vertical-align:top}
.model-response-read > .model-cell-value {padding-block:6px;line-height:20px;white-space:normal;overflow:visible}
.model-item-control :deep(.ant-select) {width:100%;font:inherit}
.model-item-control :deep(.ant-select-selector) {font:inherit}
</style>
