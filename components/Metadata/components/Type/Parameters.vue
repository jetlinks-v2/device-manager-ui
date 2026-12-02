<template>
  <a-form ref="form" :name="formId" layout="horizontal" :label-col="{flex:'none'}" :wrapper-col="{flex:'auto'}" :colon="false" label-align="left" :model="formModel" class="model-type-parameters" :class="{'is-complex':['enum','object','array'].includes(value.type)}">
    <template v-if="['int','long','float','double'].includes(value.type)">
      <a-form-item class="model-parameter-unit" :label="t('Double.index.192428-0')" :tooltip="t('ThingModelEditor.help.unit')" name="unit" :rules="[{max:64}]"><UnitSelect v-model:value="value.unit" inline /></a-form-item>
      <ScaleItem v-if="['float','double'].includes(value.type)" v-model:value="value.scale" :tooltip="t('ThingModelEditor.help.scale')" class="model-parameter-number" inline />
    </template>
    <StringItem v-else-if="['string','password'].includes(value.type)" :value="value.maxLength ?? value.expands?.maxLength" :tooltip="t('ThingModelEditor.help.maxLength')" class="model-parameter-number" inline @update:value="setMaxLength" />
    <DateItem v-else-if="value.type==='date'" v-model:value="value.format" :tooltip="t('ThingModelEditor.help.date')" class="model-parameter-date" inline />
    <a-form-item v-else-if="value.type==='file'" :label="t('File.Type.998289-0')" name="bodyType" :rules="[{required:true,message:t('File.Type.998289-1')}]"><Editable mode="form" style="width:100%" v-model:value="value.bodyType" type="select" :component-props="{options:[{label:'URL',value:'url'},{label:'Base64',value:'base64'}],placeholder:t('File.Type.998289-1'),'aria-label':t('File.Type.998289-0')}"><template #option="{label,value:format}"><SelectOption :label="label" :icon="format==='url'?'LinkOutlined':'FileTextOutlined'" :description="t(format==='url'?'Metadata.file.urlHint':'Metadata.file.base64Hint')" /></template></Editable></a-form-item>
    <BooleanItem v-else-if="value.type==='boolean'" :value="booleanValue" class="model-parameter-wide" name="boolean" inline @update:value="setBoolean" />
    <EnumItem inline v-else-if="value.type==='enum'" ref="nested" v-model:value="value.elements" />
    <template v-else-if="value.type==='object'"><StructureLink v-if="!structure" :value="value" @configure="emit('configure',$event)" /><div v-if="structureMounted" v-show="structure" class="model-complex"><h4 class="model-structured-title">{{ t('Metadata.field.children') }}<span>{{ value.properties?.length||0 }}</span></h4><ObjectItem inline ref="nested" v-model:value="value.properties" :type="kind" :level="level" :purpose="purpose" /></div></template>
    <template v-else-if="value.type==='array'">
      <a-form-item class="model-array-type" :label="t('Metadata.field.itemType')"><TypeSelect v-model:value="value.elementType" inline :aria-label="t('Metadata.field.itemType')" /></a-form-item>
      <MetadataTypeParameters v-if="value.elementType?.type" ref="nested" :value="value.elementType" :kind="kind" :level="level+1" :purpose="purpose" :structure="structure" @configure="emit('configure',$event)" />
    </template>
    <p v-else-if="!value.type" class="model-type-placeholder">{{ t('ThingModelEditor.selectType') }}</p>
    <p v-if="typeError" class="model-type-error" role="alert">{{ typeError }}</p>
  </a-form>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { FormInstance } from 'ant-design-vue'
import TypeSelect from './index.vue'
import UnitSelect from '../UnitSelect/index.vue'
import ScaleItem from '../Double/ScaleItem.vue'
import StringItem from '../String/Item.vue'
import DateItem from '../Date/Item.vue'
import BooleanItem from '../Boolean/Item.vue'
import EnumItem from '../Enum/Item.vue'
import ObjectItem from '../Object/Item.vue'
import StructureLink from '../Object/StructureLink.vue'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import Schema from 'async-validator'
import { objectFieldRules } from '../Object/rules'
import {validateMetadataType} from '../../validation'
import type { MetadataType } from '../../../../views/device/Product/typings'
import type {MetadataEditorPlacement,MetadataFieldFocus} from '../editorNavigation'
defineOptions({ name:'MetadataTypeParameters' })
const props = withDefaults(defineProps<{ value: Record<string, any>; kind: MetadataType; level?: number; purpose?:'inputs'|'fields';structure?:boolean }>(), {
  level: 2,
  purpose:'fields',
  structure:true,
})
const emit=defineEmits<{configure:[event:MouseEvent]}>()
const { t } = useI18n(),
  form = ref<FormInstance>(),
  nested = ref<{ validate: () => Promise<unknown>;editPath?:(path:number[],placement?:MetadataEditorPlacement,focus?:MetadataFieldFocus)=>Promise<void>;configurePath?:(path:number[],trigger?:HTMLElement)=>Promise<void>;addPath?:(path:number[])=>Promise<void> }>(),
  typeError=ref('')
const structureMounted=ref(props.structure)
watch(()=>props.structure,value=>{if(value)structureMounted.value=true})
async function mountStructure(){structureMounted.value=true;await nextTick()}
const formId='metadata-type-'+useId()
const booleanKeys = ['trueText', 'trueValue', 'falseText', 'falseValue'] as const
const booleanValue = computed(() => Object.fromEntries(booleanKeys.map((key) => [key, props.value[key]])))
const formModel = computed(() => ({ ...props.value, boolean: booleanValue.value }))
function setBoolean(value: Record<string, unknown>) {
  for (const key of booleanKeys) props.value[key] = value[key]
}
function setMaxLength(value: number) {
  props.value.expands = { ...props.value.expands, maxLength: value }
  if ('maxLength' in props.value) props.value.maxLength = value
}
async function validate() {
  typeError.value=''
  try{await new Schema({valueType:objectFieldRules(()=>[],t).valueType}).validate({valueType:props.value})}
  catch(error){typeError.value=(error as {errors?:{message:string}[]}).errors?.[0]?.message || t('ThingModelEditor.invalidParameters');throw error}
  if(props.value.type==='object'&&!structureMounted.value){
    try{await validateMetadataType(props.value,t)}catch(error){await mountStructure();try{await nested.value?.validate()}catch{/* The nested owner reveals the invalid field. */}throw error}
  }
  await form.value?.validate()
  if (nested.value && await nested.value.validate() === false) throw new Error(t('ThingModelEditor.invalidParameters'))
  return true
}
watch(()=>[props.value.type,props.value.unit,props.value.scale,props.value.format,props.value.bodyType,props.value.properties?.length,props.value.elements?.length,props.value.elementType?.type,...booleanKeys.map(key=>props.value[key])],()=>{typeError.value=''})
defineExpose({validate,editPath:async(path:number[],placement?:MetadataEditorPlacement,focus?:MetadataFieldFocus)=>{await mountStructure();await nested.value?.editPath?.(path,placement,focus)},configurePath:async(path:number[],trigger?:HTMLElement)=>{await mountStructure();await nested.value?.configurePath?.(path,trigger)},addPath:async(path:number[])=>{await mountStructure();await nested.value?.addPath?.(path)}})
</script>
<style scoped>
.model-type-parameters {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));align-items:start;gap:4px 12px;min-width:0;max-width:640px;font-size:12px;line-height:20px}
.model-type-parameters.is-complex {display:block;max-width:none}
.model-type-parameters :deep(.ant-form-item) {margin-bottom:0;min-width:0;max-width:100%}
.model-type-parameters > :deep(.ant-form-item > .ant-form-item-row) {display:grid;grid-template-columns:fit-content(40%) minmax(0,1fr);column-gap:8px;align-items:start}
.model-type-parameters :deep(.ant-form-item-label) {padding:0;max-width:128px;white-space:normal;text-align:start}
.model-type-parameters :deep(.ant-form-item-label > label) {height:auto;min-height:28px;font-size:12px;line-height:18px;color:var(--ink-2,#595959)}
.model-type-parameters :deep(.ant-form-item-control) {min-width:0;font-size:12px;line-height:20px}
.model-type-parameters :deep(.ant-form-item-control-input) {min-height:28px}
.model-type-parameters :deep(.editable-field) {--editable-field-height:28px}
.model-parameter-wide,.model-parameter-date {grid-column:1 / -1}
.model-type-parameters :deep(.ant-input-number),.model-type-parameters :deep(.ant-select) {width:100%;min-width:0}
.model-type-parameters > :deep(*) { min-width:0; }
.model-complex {min-width:0;border-top:1px solid var(--line,#e8e8e8);padding-top:4px}
.model-structured-title {display:flex;align-items:center;gap:8px;margin:0 0 4px;font-size:12px;line-height:24px;font-weight:500;color:var(--ink-2,#595959)}
.model-structured-title>span {font-weight:400;color:var(--ink-3,#8c8c8c)}
.model-array-type {margin-bottom:8px!important}
.model-type-placeholder { color:var(--ink-3,#8c8c8c); }
.model-type-error {margin:4px 0 0;color:var(--jet-theme-error-color,#ff4d4f);font-size:12px;line-height:18px}
</style>
