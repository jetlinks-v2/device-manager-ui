<template>
  <div class="model-item-fields">
    <section class="model-field-section">
      <h4>{{ t(context.kind==='functions'?'Base.columns.448718-27':context.kind==='events'?'Base.columns.448718-28':'ThingModelEditor.typeParameters') }}</h4>
      <div v-if="editable && ['properties','tags'].includes(context.kind)" class="model-narrow-controls"><label>{{ t('Base.columns.448718-20') }}</label><ModelItemControls field="type" :record="record" :index="index" :context="context" :editable="editable" :editing="editing" /></div>
      <template v-if="editable">
        <TypeParameters v-if="['properties','tags'].includes(context.kind)" ref="parameters" :value="record.valueType || {}" :kind="context.kind" />
        <div v-else class="model-nested-fields"><ObjectItem ref="object" v-model:value="objectValue" :type="context.kind" :level="2" /></div>
      </template>
      <ModelDefinition v-else :value="context.kind==='functions'?{type:'object',properties:record.inputs}:record.valueType" :unit-options="context.unitOptions" />
    </section>
    <section class="model-field-section">
      <template v-if="context.kind==='properties'">
        <h4>{{ t('ThingModelEditor.readwrite') }}</h4>
        <div class="model-narrow-controls"><label>{{ t('Base.columns.448718-22') }}</label><ModelItemControls field="source" :record="record" :index="index" :context="context" :editable="editable" :editing="editing" /><slot name="source-settings" /></div>
        <a-checkbox-group v-if="editable" v-model:value="record.expands.type" class="model-mode-options" :options="modeOptions" />
        <span v-else>{{ readonlyValue(record,'expands') }} · {{ record.expands.type?.map((mode:string)=>modeOptions.find(option=>option.value===mode)?.label||mode).join(' / ') }}</span>
      </template>
      <template v-else-if="context.kind==='functions'">
        <h4>{{ t('Base.columns.448718-28') }}</h4>
        <TypeSelect v-if="editable" v-model:value="record.output" class="inline-edit-surface model-output-type" :bordered="false" />
        <TypeParameters v-if="editable && record.output?.type" ref="output" :value="record.output" :kind="context.kind" />
        <ModelDefinition v-else-if="!editable" :value="record.output" :unit-options="context.unitOptions" />
        <div class="model-description-field"><label>{{ t('Base.columns.448718-26') }}</label><BooleanSelect v-if="editable" v-model:value="record.async" :true-label="t('Base.Base.640395-12')" :false-label="t('Base.Base.640395-13')" :true-value="true" :false-value="false" /><span v-else>{{ readonlyValue(record,'async') }}</span></div>
      </template>
      <div v-if="context.kind==='events'" class="model-narrow-controls"><label>{{ t('Base.columns.448718-31') }}</label><ModelItemControls field="source" :record="record" :index="index" :context="context" :editable="editable" :editing="editing" /></div>
      <div class="model-description-field"><label>{{ t('Base.columns.448718-29') }}</label><I18nTextField v-if="editable" v-model:value="record.description" v-model:i18n-messages="record.expands.i18nMessages" field="description" :label="t('Base.columns.448718-29')" textarea :rows="2" :placeholder="t('ThingModelEditor.descriptionPlaceholder')" :i18n-max-length="200" /><span v-else>{{ record.description || '—' }}</span></div>
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { I18nTextField } from '@jetlinks-web-core/components/I18n'
import { BooleanSelect, TypeSelect } from '../Metadata'
import TypeParameters from './TypeParameters.vue'
import ModelDefinition from './ModelDefinition.vue'
import ModelItemControls from './ModelItemControls.vue'
import ObjectItem from '../Metadata/components/Object/Item.vue'
import type { ThingModelContext, ThingModelItem, ThingModelEditingState } from './types'
import { useReadonlyMetadata } from './useReadonlyMetadata'
const props = defineProps<{
  record: ThingModelItem
  index: number
  context: ThingModelContext
  editable: boolean
  editing: ThingModelEditingState
  register: (validate: () => Promise<unknown>) => () => void
}>()
const { t } = useI18n(),
  { readonlyValue } = useReadonlyMetadata(() => props.context.kind)
const parameters = ref<{ validate: () => Promise<unknown> }>(),
  object = ref<{ validate: () => Promise<unknown> }>(),
  output = ref<{ validate: () => Promise<unknown> }>()
const objectValue = computed({
  get: () => (props.context.kind === 'functions' ? props.record.inputs || [] : props.record.valueType?.properties || []),
  set: (value) => {
    if (props.context.kind === 'functions') props.record.inputs = value
    else props.record.valueType={...props.record.valueType,type:props.record.valueType?.type||'object',properties:value}
  },
})
const modeOptions = computed(() => [
  { value: 'read', label: t('ThingModelEditor.mode.read') },
  { value: 'write', label: t('ThingModelEditor.mode.write') },
  { value: 'report', label: t('ThingModelEditor.mode.report') },
])
let unregister: (() => void) | undefined
async function validate() {
  if (!props.editable) return true
  for (const editor of [parameters.value, object.value, output.value]) {
    if (!editor) continue
    const result = await editor.validate()
    if (result === false) throw new Error(t('ThingModelEditor.invalidParameters'))
  }
  return true
}
onMounted(() => {
  unregister = props.register(validate)
})
onBeforeUnmount(() => unregister?.())
</script>
<style scoped>
.model-item-fields {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px 24px;padding:16px 16px 16px var(--model-details-inset,16px);min-width:0}
.model-field-section {min-width:0}
.model-field-section + .model-field-section {padding-inline-start:24px;border-inline-start:1px solid var(--line,#e8e8e8)}
.model-field-section h4 {margin:0 0 12px;font-size:14px;line-height:22px;font-weight:600;color:var(--ink,#262626)}
.model-nested-fields {min-width:0;overflow:auto}
.model-description-field {display:grid;grid-template-columns:88px minmax(0,1fr);gap:8px;align-items:start;margin-top:16px}
.model-description-field > label,.model-narrow-controls > label {font-size:14px;color:var(--ink-2,#595959);line-height:32px}
.model-narrow-controls {display:none}
.model-mode-options {display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:32px}
.model-output-type {max-width:320px;margin-bottom:12px}
@container thing-model (max-width:740px) {.model-item-fields {grid-template-columns:minmax(0,1fr);gap:16px}.model-field-section + .model-field-section {padding-inline-start:0;border-inline-start:0;padding-top:16px;border-top:1px solid var(--line,#e8e8e8)}.model-narrow-controls {display:grid;grid-template-columns:88px minmax(0,1fr);gap:8px;align-items:center;margin-bottom:12px}}
</style>
