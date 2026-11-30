<template>
  <div ref="root" class="model-item-control" :data-control="field">
    <EditTableFormItem v-if="field==='type' && ['properties','tags'].includes(context.kind)" :name="[index,'valueType']">
      <TypeSelect v-if="editable" v-show="editing.active" ref="select" v-model:value="record.valueType" :drafts="drafts" class="inline-edit-surface" size="small" :bordered="false" :open="dropdownOpen" @dropdownVisibleChange="dropdownOpen=$event" /><span v-show="editing.active && editable && !!summary" class="model-cell-summary">{{ summary }}</span>
      <button v-show="!editing.active || !editable" type="button" class="model-cell-read" :aria-label="`${record.name} · ${t('Base.columns.448718-20')}`" @click="emit('open')">{{ readonlyValue(record,'valueType') }}<span v-if="summary" class="model-cell-summary">{{ summary }}</span></button>
    </EditTableFormItem>
    <EditTableFormItem v-else-if="field==='source' && context.kind==='properties'" :name="[index,'expands']">
      <a-select v-if="editable" v-show="editing.active" ref="select" class="inline-edit-surface" size="small" :value="record.expands.source" :bordered="false" :options="sourceOptions" :placeholder="t('components.Source.418270-0')" :open="dropdownOpen" @dropdownVisibleChange="dropdownOpen=$event" @change="changeSource" /><span v-show="editing.active && editable && !!accessModes" class="model-cell-summary">{{ accessModes }}</span>
      <button v-show="!editing.active || !editable" type="button" class="model-cell-read" :aria-label="`${record.name} · ${t('ThingModelEditor.readwrite')}`" @click="emit('open')">{{ record.expands.source?readonlyValue(record,'expands'):t('components.Source.418270-0') }}<span v-if="accessModes" class="model-cell-summary">{{ accessModes }}</span></button>
    </EditTableFormItem>
    <EditTableFormItem v-else-if="field==='source' && context.kind==='events'" :name="[index,'expands']"><a-select v-if="editing.active && editable" ref="select" v-model:value="record.expands.level" class="inline-edit-surface" :bordered="false" :options="EventLevel" /><button v-else class="model-cell-read" @click="emit('open')">{{ readonlyValue(record,'expands') }}</button></EditTableFormItem>
    <button v-else type="button" class="model-cell-read" @click="emit('open')">{{ otherSummary }}</button>
  </div>
</template>
<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { EditTableFormItem, TypeSelect } from '../Metadata'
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
const emit = defineEmits<{ (event: 'open'): void }>()
const getDrafts=inject<(item:ThingModelItem)=>Map<string,Record<string,unknown>>>(MODEL_TYPE_DRAFTS)
const drafts=computed(()=>getDrafts?.(props.record))
const { t } = useI18n(),
  { readonlyValue } = useReadonlyMetadata(() => props.context.kind)
const root = ref<HTMLElement>(),
  select = ref<{ focus?: () => void }>(),
  dropdownOpen = ref<boolean>()
const summary = computed(() => modelTypeSummary(props.record.valueType, t, props.context.unitOptions).join(' · '))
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
.model-cell-read {display:block;width:100%;padding:0;border:0;background:none;text-align:start;font:inherit;color:inherit;cursor:pointer;line-height:24px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-cell-read:focus-visible {outline:2px solid var(--jet-theme-primary,#1677ff);outline-offset:2px}
.model-cell-read span {color:var(--ink-3,#8c8c8c);font-size:12px}
.model-cell-summary {display:block;line-height:18px;color:var(--ink-3,#8c8c8c);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-item-control :deep(.ant-select) {width:100%;font:inherit}
.model-item-control :deep(.ant-select-selector) {font:inherit}
</style>
