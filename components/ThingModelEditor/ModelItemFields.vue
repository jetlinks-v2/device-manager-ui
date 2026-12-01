<template>
  <div class="model-item-fields" :class="{'has-one-section':['tags','events'].includes(context.kind)}">
    <section class="model-field-section">
      <h4>{{ t(context.kind==='functions'?'Base.columns.448718-27':context.kind==='events'?'Base.columns.448718-28':'ThingModelEditor.typeParameters') }}</h4>
      <template v-if="editable">
        <TypeParameters v-if="['properties','tags'].includes(context.kind)" ref="parameters" :value="record.valueType || {}" :kind="context.kind" />
        <div v-else class="model-nested-fields"><ObjectItem ref="object" v-model:value="objectValue" :type="context.kind" :level="2" /></div>
      </template>
      <ModelDefinition v-else :value="context.kind==='functions'?{type:'object',properties:record.inputs}:record.valueType" :unit-options="context.unitOptions" />
    </section>
    <section v-if="['properties','functions'].includes(context.kind)" class="model-field-section">
      <template v-if="context.kind==='properties'">
        <h4>{{ t('ThingModelEditor.readwrite') }}<a-tooltip :title="t('ThingModelEditor.help.modes')"><button type="button" class="model-help-button" :aria-label="t('ThingModelEditor.help.modes')"><AIcon type="InfoCircleOutlined" /></button></a-tooltip></h4>
        <a-checkbox-group v-if="editable" v-model:value="record.expands.type" class="model-mode-options" :options="modeOptions" />
        <span v-else>{{ readonlyValue(record,'expands') }} · {{ record.expands.type?.map((mode:string)=>modeOptions.find(option=>option.value===mode)?.label||mode).join(' / ') }}</span>
        <slot name="source-settings" />
      </template>
      <template v-else-if="context.kind==='functions'">
        <h4>{{ t('Base.columns.448718-28') }}</h4>
        <TypeParameters v-if="editable && record.output?.type" ref="output" :value="record.output" :kind="context.kind" />
        <ModelDefinition v-else-if="!editable" :value="record.output" :unit-options="context.unitOptions" />
      </template>
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import TypeParameters from './TypeParameters.vue'
import ModelDefinition from './ModelDefinition.vue'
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
.model-item-fields {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px 24px;padding:12px 12px 12px var(--model-details-inset,12px);min-width:0}
.model-field-section {min-width:0}
.has-one-section > .model-field-section:first-child {grid-column:1 / -1}
.model-field-section + .model-field-section {padding-inline-start:24px;border-inline-start:1px solid var(--line,#e8e8e8)}
.model-help-button {width:24px;height:24px;margin-inline-start:4px;padding:0;border:0;background:none;color:inherit;cursor:help;vertical-align:middle}
.model-field-section h4 {margin:0 0 6px;font-size:12px;line-height:20px;font-weight:400;color:var(--ink-3,#8c8c8c)}
.model-nested-fields {min-width:0;overflow:auto}
.model-mode-options {display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:32px}
@container thing-model (max-width:900px) {.model-item-fields {grid-template-columns:minmax(0,1fr);gap:12px}.model-field-section + .model-field-section {padding-inline-start:0;border-inline-start:0;padding-top:12px;border-top:1px solid var(--line,#e8e8e8)}}
</style>
