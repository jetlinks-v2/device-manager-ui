<template>
  <div class="model-item-fields" :class="{'has-one-section':['tags','events'].includes(context.kind),'is-function':context.kind==='functions','is-signature-editors':context.kind==='functions'&&editable&&navigation}">
    <EditorLayer v-if="context.kind==='functions' && editable" ref="inputLayer" :label="t('ThingModelEditor.functionInputs')" :validate="validateInputs"><template v-if="navigation" #display /><section class="model-field-section"><ObjectItem inline ref="object" v-model:value="objectValue" :type="context.kind" purpose="inputs" :level="2" @select="selectInput" /></section></EditorLayer>
    <section v-else class="model-field-section">
      <h4 v-if="!['properties','tags'].includes(context.kind) || complexType">{{ t(context.kind==='functions'?'ThingModelEditor.functionInputs':context.kind==='events'?'ThingModelEditor.eventFields':`ThingModelEditor.typeSection.${record.valueType?.type}`) }}<a-tooltip v-if="['functions','events'].includes(context.kind)" :title="t(context.kind==='functions'?'ThingModelEditor.help.inputs':'ThingModelEditor.help.outputs')"><button type="button" class="model-help-button" :aria-label="t(context.kind==='functions'?'ThingModelEditor.help.inputs':'ThingModelEditor.help.outputs')"><AIcon type="InfoCircleOutlined" /></button></a-tooltip></h4>
      <template v-if="editable">
        <EditorLayer v-if="['properties','tags'].includes(context.kind)" ref="structureLayer" :label="rootLabel" :disabled="!navigation||!objectType" :validate="validateParameters"><template #display><StructureLink :value="record.valueType" @configure="structureLayer?.enter($event.currentTarget as HTMLElement)" /></template><TypeParameters ref="parameters" :value="record.valueType || {}" :kind="context.kind" /></EditorLayer>
        <EditorLayer v-else ref="structureLayer" :label="t('ThingModelEditor.eventFields')" :disabled="!navigation" :validate="validateInputs"><template #display><StructureLink :value="{type:'object',properties:objectValue}" @configure="structureLayer?.enter($event.currentTarget as HTMLElement)" /></template><div class="model-nested-fields"><ObjectItem inline ref="object" v-model:value="objectValue" :type="context.kind" :purpose="context.kind==='functions'?'inputs':'fields'" :level="2" @select="selectInput" /></div></EditorLayer>
      </template>
      <p v-else-if="context.kind==='functions' && !objectValue.length || context.kind==='events' && !record.valueType?.properties?.length" class="model-fields-empty">{{ t(context.kind==='functions'?'ThingModelEditor.functionNoInputs':'ThingModelEditor.eventNoFields') }}</p>
      <ModelDefinition v-else :value="context.kind==='functions'?{type:'object',properties:record.inputs}:record.valueType" :unit-options="context.unitOptions" />
    </section>
    <section v-if="['properties','functions'].includes(context.kind)" class="model-field-section">
      <template v-if="context.kind==='properties'">
        <div class="model-access-line"><h4>{{ t('ThingModelEditor.readwrite') }}<a-tooltip :title="t('ThingModelEditor.help.modes')"><button type="button" class="model-help-button" :aria-label="t('ThingModelEditor.help.modes')"><AIcon type="InfoCircleOutlined" /></button></a-tooltip></h4>
        <a-checkbox-group v-if="editable" v-model:value="record.expands.type" class="model-mode-options" :options="modeOptions" />
        <span v-else>{{ readonlyValue(record,'expands') }} · {{ record.expands.type?.map((mode:string)=>modeOptions.find(option=>option.value===mode)?.label||mode).join(' / ') }}</span></div>
        <slot name="source-settings" />
      </template>
      <template v-else-if="context.kind==='functions'">
        <EditorLayer ref="resultLayer" :label="record.output?.type==='array'&&outputObject?t('Metadata.editor.arrayItem',{name:t('ThingModelEditor.functionOutput')}):t('ThingModelEditor.functionOutput')" :validate="validateOutput" :disabled="!editable">
        <template v-if="navigation && editable" #display />
        <section class="model-result-editor">
        <div ref="result" class="model-result-settings"><span class="model-result-label">{{ t('ThingModelEditor.resultType') }}</span><div class="model-result-type"><AIcon v-if="record.output?.type" :type="getMetadataTypeIcon(record.output.type)" aria-hidden="true" /><TypeSelect v-if="editable" ref="outputType" v-model:value="record.output" inline :drafts="outputDrafts" :aria-label="t('ThingModelEditor.functionOutput')" :empty-label="t('ThingModelEditor.functionNoOutput')" :placeholder="t('ThingModelEditor.functionNoOutput')" /><span v-else>{{ record.output?.type||t('ThingModelEditor.functionNoOutput') }}</span></div><a-tooltip :title="t('ThingModelEditor.help.return')"><button type="button" class="model-help-button" :aria-label="t('ThingModelEditor.help.return')"><AIcon type="InfoCircleOutlined" /></button></a-tooltip></div>
        <TypeParameters v-if="editable && record.output?.type" ref="output" :value="record.output" :kind="context.kind" />
        <ModelDefinition v-else-if="!editable && record.output?.type" :value="record.output" :unit-options="context.unitOptions" details-only />
        </section>
        </EditorLayer>
      </template>
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import TypeParameters from '../Metadata/components/Type/Parameters.vue'
import ModelDefinition from './ModelDefinition.vue'
import ObjectItem from '../Metadata/components/Object/Item.vue'
import StructureLink from '../Metadata/components/Object/StructureLink.vue'
import {fieldObjectType} from '../Metadata/components/Object/useFieldTree'
import {i18nText} from '@jetlinks-web-core/components/I18n'
import { TypeSelect, getMetadataTypeIcon } from '../Metadata'
import type { ThingModelContext, ThingModelItem, ThingModelEditingState, ThingModelFocus } from './types'
import { useReadonlyMetadata } from './useReadonlyMetadata'
import EditorLayer from '../Metadata/components/EditorLayer.vue'
import { METADATA_EDITOR_NAVIGATION } from '../Metadata/components/editorNavigation'
const props = defineProps<{
  record: ThingModelItem
  index: number
  context: ThingModelContext
  editable: boolean
  editing: ThingModelEditingState
  register: (validate: () => Promise<unknown>) => () => void
}>()
const emit=defineEmits<{(event:'focus',focus:ThingModelFocus):void}>()
const { t,locale } = useI18n(),
  { readonlyValue } = useReadonlyMetadata(() => props.context.kind)
const parameters = ref<{ validate: () => Promise<unknown> }>(),
  object = ref<{ validate: () => Promise<unknown>;add:()=>void;editAt:(index:number)=>Promise<void>|undefined }>(),
  output = ref<{ validate: () => Promise<unknown> }>(),
  outputType=ref<{focus:()=>void}>(),result=ref<HTMLElement>(),
  inputLayer=ref<{open:()=>void;reveal:()=>void}>(),resultLayer=ref<{open:()=>void;reveal:()=>void}>(),structureLayer=ref<{enter:(trigger?:HTMLElement)=>void;reveal:()=>void}>()
const navigation=inject(METADATA_EDITOR_NAVIGATION,undefined)
const objectType=computed(()=>fieldObjectType(props.record)),outputObject=computed(()=>fieldObjectType({valueType:props.record.output}))
const rootLabel=computed(()=>{const name=i18nText(props.record.name,props.record.expands.i18nMessages?.name,locale.value)||props.record.id||t('ThingModelEditor.newItem');return props.record.valueType?.type==='array'?t('Metadata.editor.arrayItem',{name}):name})
const complexType = computed(() => ['object','array'].includes(props.record.valueType?.type || ''))
const outputDrafts = new Map<string,Record<string,unknown>>()
function selectInput(index:number|undefined){if(index!==undefined&&props.context.kind==='functions'&&props.editing.active)emit('focus',`input:${index}`)}
watch([()=>props.editing.active,()=>props.editing.focus,()=>props.editing.request],async([active,focus])=>{
  if(!active||!props.editable||props.context.kind!=='functions')return
  await nextTick()
  if(focus==='add-input')object.value?.add()
  else if(focus.startsWith('input:'))await object.value?.editAt(Number(focus.slice(6)))
  else if(focus==='output'){if(navigation)resultLayer.value?.open();else outputType.value?.focus()}
},{immediate:true})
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
async function validateInputs(){return object.value?.validate()}
async function validateParameters(){return parameters.value?.validate()}
async function validateOutput(){if(props.record.output?.type)return output.value?.validate();return true}
async function validate() {
  if (!props.editable) return true
  for (const [editor,layer] of [[parameters.value,structureLayer.value],[object.value,inputLayer.value||structureLayer.value],[output.value,resultLayer.value]] as const) {
    if (!editor) continue
    try {
      const result = await editor.validate()
      if (result === false) throw new Error(t('ThingModelEditor.invalidParameters'))
    } catch(error) {layer?.reveal();throw error}
  }
  return true
}
onMounted(() => {
  unregister = props.register(validate)
})
onBeforeUnmount(() => unregister?.())
</script>
<style scoped>
.model-item-fields {display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding:8px 12px 8px var(--model-details-inset,12px);min-width:0}
.model-item-fields.is-signature-editors {display:none}
.model-field-section {min-width:0}
.is-function > .model-field-section + .model-field-section {padding-top:8px;border-top:1px solid var(--line,#e8e8e8)}
.is-function > .model-field-section > h4 {color:var(--ink-1,#262626);font-weight:500}
.model-result-settings {display:flex;flex-wrap:wrap;align-items:start;gap:4px 12px;margin-bottom:8px;min-width:0}
.model-result-editor {min-width:0}
.model-result-label {flex:none;font-size:12px;line-height:32px;color:var(--ink-2,#595959)}
.model-result-type {display:flex;align-items:center;flex:1 1 180px;min-width:0;gap:2px;min-height:32px}
.model-result-type > :last-child {flex:1;min-width:0}
.model-result-type > .anticon {flex:none;font-size:14px;color:var(--ink-3,#8c8c8c)}
.has-one-section > .model-field-section:first-child {grid-column:1 / -1}
.model-help-button {width:24px;height:32px;margin-inline-start:2px;padding:0;border:0;background:none;color:var(--ink-3,#8c8c8c);cursor:help;vertical-align:middle}
.model-field-section h4 {margin:0 0 4px;font-size:12px;line-height:20px;font-weight:500;color:var(--ink-2,#595959)}
.model-access-line {display:flex;flex-wrap:wrap;align-items:center;gap:0 12px;min-height:32px}
.model-access-line > h4 {display:flex;align-items:center;flex:none;margin:0;min-height:32px;font-weight:400}
.model-nested-fields {min-width:0}
.model-fields-empty {margin:0;color:var(--ink-2,#595959);font-size:12px;line-height:24px}
.model-mode-options {display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:32px}
</style>
