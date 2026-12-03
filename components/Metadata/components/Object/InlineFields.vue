<template>
  <a-form ref="form" :name="formId" :model="{rows}" :colon="false" class="metadata-inline-fields" :data-metadata-fields="rows.length?'list':'empty'">
    <div v-if="rows.length" class="metadata-field-columns" :class="{'has-required':purpose==='inputs'}" aria-hidden="true"><div><span>{{ t('Base.columns.448718-18') }}</span><span>{{ t('Metadata.field.identifierLabel') }}</span><span>{{ t('Metadata.field.typeLabel') }}</span></div></div>
    <VueDraggable v-model="rows" class="metadata-field-list" draggable=".metadata-layer-anchor" handle=".metadata-field-drag" ghost-class="metadata-field-ghost" :animation="160">
      <EditorLayer v-for="(record,index) in rows" :key="keyFor(record)" :ref="element=>setLayer(record,element)" :label="labelFor(record,index)" inline :validate="()=>finish(record)" @open="edit(record,false,true,undefined,$event)">
        <template #display="{open}">
          <article class="metadata-field" :class="{'is-first':index===0,'is-structure-target':active===keyFor(record)}">
            <header class="metadata-field-heading">
              <button v-if="tree.children(record)?.length" type="button" class="metadata-field-toggle" :aria-label="t('Metadata.field.toggleNamed',{name:i18nText(record.name,record.expands?.i18nMessages?.name,locale)||record.id})" :aria-expanded="tree.expanded.value.has(tree.keyFor(record))" @click="tree.toggle(record)"><AIcon :type="tree.expanded.value.has(tree.keyFor(record))?'DownOutlined':'RightOutlined'" /></button><span v-else class="metadata-field-toggle">{{ purpose==='inputs'&&level===2?index+1:'' }}</span>
              <FieldSummary :record="record" :kind="type" :inputs="purpose==='inputs'" :fallback-name="purpose==='inputs'&&level===2?t('ThingModelEditor.signatureParameter',{index:index+1}):undefined" @edit="(event,focus)=>open(event,focus)" />
              <div class="metadata-field-actions"><button v-if="tree.children(record)" type="button" class="metadata-field-add-child" :aria-label="t('Metadata.field.add')" @click="addPath([index])"><AIcon type="PlusOutlined" /></button><span v-else />
                <button type="button" class="metadata-field-drag" :aria-label="t('Metadata.field.drag')" @keydown="move(record,$event)"><AIcon type="HolderOutlined" /></button>
                <a-button type="text" class="metadata-field-remove" :aria-label="t('Metadata.field.remove')" @click="remove(record)"><template #icon><AIcon type="DeleteOutlined" /></template></a-button>
              </div>
            </header>
            <StructureLink :value="record.valueType" class="metadata-field-structure" @configure="configurePath([index],$event.currentTarget as HTMLElement)" />
            <FieldDescription :record="record" />
            <FieldTree v-if="tree.children(record) && tree.expanded.value.has(tree.keyFor(record))" :value="tree.children(record)!" :kind="type" :inputs="purpose==='inputs'" @edit="(path,target,focus)=>editTreePath([index,...path],target,focus)" @configure="(path,trigger)=>configurePath([index,...path],trigger)" @add="addPath([index,...$event])" @update:value="tree.replaceChildren(record,$event)" />
          </article>
        </template>
      <template #default="{current,inline}"><article v-if="!navigation || visited.has(keyFor(record))" class="metadata-field" :class="{'is-first':index===0,'is-editing':active===keyFor(record),'is-current-field':active===keyFor(record)&&(!navigation||current&&inline),'is-isolated':!!navigation && !inline,'is-inline-editor':!!navigation && inline}" :data-field-key="keyFor(record)">
        <FieldSummary v-if="navigation&&!inline" :record="record" :kind="type" :inputs="purpose==='inputs'" readonly />
        <header v-show="!navigation||inline" class="metadata-field-heading">
          <span v-if="navigation && inline && current && active===keyFor(record)" class="metadata-field-order">{{ isParameters?index+1:'' }}</span>
          <template v-if="!navigation"><button v-if="active!==keyFor(record) && tree.children(record)?.length" type="button" class="metadata-field-toggle" :aria-label="t('Metadata.field.toggleNamed',{name:i18nText(record.name,record.expands?.i18nMessages?.name,locale)||record.id})" :aria-expanded="tree.expanded.value.has(tree.keyFor(record))" @click="tree.toggle(record)"><AIcon :type="tree.expanded.value.has(tree.keyFor(record))?'DownOutlined':'RightOutlined'" /></button><span v-else class="metadata-field-toggle">{{ isParameters?index+1:'' }}</span></template>
          <FieldSummary v-if="active!==keyFor(record) || navigation&&!current&&inline" :record="record" :kind="type" :inputs="purpose==='inputs'" :fallback-name="isParameters?t('ThingModelEditor.signatureParameter',{index:index+1}):undefined" @edit="(event,focus)=>edit(record,false,true,undefined,focus)" />
          <FieldIdentity v-if="visited.has(keyFor(record))" v-show="active===keyFor(record)&&(!navigation||current||!inline)" :record="record" :inputs="purpose==='inputs'" :editor="{index,request:editRequest,active:active===keyFor(record)&&(!navigation||current&&inline),focus:requestedFocus,drafts:draftsFor(record),rules:rulesFor(record)}" />
          <div class="metadata-field-actions">
            <span />
            <button v-if="!navigation" type="button" class="metadata-field-drag" :aria-label="t('Metadata.field.drag')" @keydown="move(record,$event)"><AIcon type="HolderOutlined" /></button><button v-else-if="inline && current && active===keyFor(record)" type="button" class="metadata-field-toggle" :aria-label="t('Metadata.field.collapse')" @click="navigation.back()"><AIcon type="UpOutlined" /></button><span v-else />
            <a-button v-if="!navigation||current" type="text" class="metadata-field-remove" :aria-label="t('Metadata.field.remove')" @click="remove(record)"><template #icon><AIcon type="DeleteOutlined" /></template></a-button><span v-else />
          </div>
        </header>
        <StructureLink v-if="!navigation && active!==keyFor(record)" :value="record.valueType" class="metadata-field-structure" @configure="configurePath([index])" />
        <FieldTree v-if="!navigation && active!==keyFor(record) && tree.children(record) && tree.expanded.value.has(tree.keyFor(record))" :value="tree.children(record)!" :kind="type" :inputs="purpose==='inputs'" @edit="(path,target,focus)=>editTreePath([index,...path],target,focus)" @configure="(path,trigger)=>configurePath([index,...path],trigger)" @add="addPath([index,...$event])" @update:value="tree.replaceChildren(record,$event)" />
        <MetadataTypeParameters v-if="visited.has(keyFor(record)) && record.valueType?.type" v-show="active===keyFor(record)" :ref="element=>setParameters(record,element)" :value="record.valueType" :kind="type" :level="level+1" :purpose="purpose" :structure="!navigation||!inline" class="metadata-field-parameters" @configure="configurePath([index],$event?.currentTarget as HTMLElement)" />
        <FieldDescription :record="record" :editing="active===keyFor(record)&&(!navigation||current&&inline)" />
        <div v-if="active===keyFor(record) && !navigation" class="metadata-field-footer"><a-button type="text" :aria-label="t('Metadata.field.done')" :title="t('Metadata.field.doneHint')" @click="finish(record)"><template #icon><AIcon type="CheckOutlined" /></template>{{ t('Metadata.field.done') }}</a-button></div>
      </article></template>
      </EditorLayer>
    </VueDraggable>
    <p v-if="!rows.length" class="metadata-fields-empty">{{ t(isParameters?'ThingModelEditor.functionNoInputs':type==='events'&&level===1?'ThingModelEditor.eventNoFields':'Metadata.field.empty') }}</p>
    <a-button type="text" class="metadata-field-add" :aria-label="t(isParameters?'Metadata.field.addParameter':'Metadata.field.add')" @click="add"><template #icon><AIcon type="PlusOutlined" /></template>{{ t(isParameters?'Metadata.field.addParameter':'Metadata.field.add') }}</a-button>
  </a-form>
</template>
<script setup lang="ts">
import { computed, inject, nextTick, ref, toRaw, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { cloneDeep, isEqual } from 'lodash-es'
import type { FormInstance } from 'ant-design-vue'
import { VueDraggable } from 'vue-draggable-plus'
import { i18nText } from '@jetlinks-web-core/components/I18n'
import MetadataTypeParameters from '../Type/Parameters.vue'
import EditorLayer from '../EditorLayer.vue'
import FieldSummary from './FieldSummary.vue'
import FieldIdentity from './FieldIdentity.vue'
import FieldDescription from './FieldDescription.vue'
import FieldTree from './FieldTree.vue'
import StructureLink from './StructureLink.vue'
import {useFieldTree} from './useFieldTree'
import {METADATA_EDITOR_NAVIGATION,type MetadataEditorPlacement,type MetadataFieldFocus} from '../editorNavigation'
import { handlePureRecord } from '../../utils'
import { objectFieldRules } from './rules'
import {validateMetadataFields} from '../../validation'
import type { MetadataItem, MetadataType } from '../../../../views/device/Product/typings'

const props = withDefaults(defineProps<{value?:MetadataItem[];type:MetadataType;level?:number;purpose?:'inputs'|'fields'}>(),{level:1,purpose:'fields'})
const emit = defineEmits<{(event:'update:value',value:MetadataItem[]):void;(event:'select',index:number|undefined):void}>()
const { t, locale } = useI18n(), form=ref<FormInstance>(), rows=ref<MetadataItem[]>([])
const formId='metadata-fields-'+useId()
type FieldLayer={open:(placement?:MetadataEditorPlacement)=>void;enter:(trigger?:HTMLElement)=>void;reveal:()=>void}
const navigation=inject(METADATA_EDITOR_NAVIGATION,undefined),layers=new Map<object,FieldLayer>()
type ParametersEditor={validate:()=>Promise<unknown>;editPath?:(path:number[],placement?:MetadataEditorPlacement,focus?:MetadataFieldFocus)=>Promise<void>;configurePath?:(path:number[],trigger?:HTMLElement)=>Promise<void>;addPath?:(path:number[])=>Promise<void>}
const parameters=new Map<object,ParametersEditor>(), drafts=new WeakMap<object,Map<string,Record<string,unknown>>>()
const active=ref<number>(), editRequest=ref(0),visited=ref(new Set<number>())
const requestedFocus=ref<MetadataFieldFocus>()
const isParameters=computed(()=>props.purpose==='inputs'&&props.level===2)
const tree=useFieldTree(()=>rows.value,value=>{rows.value=value})
const {keyFor}=tree
function labelFor(record:MetadataItem,index:number){const name=i18nText(record.name,record.expands.i18nMessages?.name,locale.value)||record.id||(isParameters.value?t('ThingModelEditor.signatureParameter',{index:index+1}):t('ThingModelEditor.newItem'));return record.valueType?.type==='array'&&tree.children(record)?t('Metadata.editor.arrayItem',{name}):name}
const clean=()=>rows.value.map(row=>handlePureRecord(cloneDeep(row)))
watch(()=>props.value,value=>{
  if(isEqual(value||[],clean()))return
  tree.reset()
  rows.value=cloneDeep(value||[]).map(row=>({...row,expands:row.expands||{},valueType:row.valueType||{}}))
  active.value=undefined
  visited.value.clear()
},{deep:true,immediate:true})
watch(rows,()=>{const value=clean();if(!isEqual(value,props.value||[]))emit('update:value',value)},{deep:true})
function draftsFor(record:MetadataItem){const key=toRaw(record);if(!drafts.has(key))drafts.set(key,new Map());return drafts.get(key)!}
const rulesFor=(record:MetadataItem)=>objectFieldRules(()=>rows.value,t,record)
function setParameters(record:MetadataItem,element:unknown){const key=toRaw(record);if(element)parameters.set(key,element as ParametersEditor);else parameters.delete(key)}
function setLayer(record:MetadataItem,element:unknown){const key=toRaw(record);if(element)layers.set(key,element as FieldLayer);else layers.delete(key)}
async function edit(record:MetadataItem,reveal=false,navigate=true,placement?:MetadataEditorPlacement,focus:MetadataFieldFocus='name'){const changed=active.value!==keyFor(record);active.value=keyFor(record);visited.value.add(keyFor(record));requestedFocus.value=navigate?focus:undefined;if(changed&&(!reveal||!navigation))emit('select',rows.value.indexOf(record));editRequest.value++;await nextTick();if(active.value!==keyFor(record))return;if(navigation){if(navigate){const layer=layers.get(toRaw(record));if(reveal)layer?.reveal();else layer?.open(placement)}}else form.value?.$el.querySelector(`[data-field-key="${keyFor(record)}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'})}
async function editPath(path:number[],placement?:MetadataEditorPlacement,focus:MetadataFieldFocus='name'){const record=rows.value[path[0]];if(!record)return;await edit(record,false,path.length===1,placement,focus);if(path.length>1)await parameters.get(toRaw(record))?.editPath?.(path.slice(1),placement,focus)}
function editTreePath(path:number[],target?:HTMLElement,focus:MetadataFieldFocus='name'){return editPath(path,target&&navigation?{target,parent:navigation.layer.value,trigger:target.parentElement?.querySelector<HTMLElement>(`[data-field-focus="${focus}"]`)||undefined}:undefined,focus)}
async function configurePath(path:number[],trigger?:HTMLElement){const record=rows.value[path[0]];if(!record)return;await edit(record,false,false);layers.get(toRaw(record))?.enter(path.length===1?trigger:undefined);await nextTick();if(path.length>1)await parameters.get(toRaw(record))?.configurePath?.(path.slice(1),trigger)}
async function addPath(path:number[]){if(!path.length){add();return}const record=rows.value[path[0]];if(!record)return;await configurePath([path[0]]);await parameters.get(toRaw(record))?.addPath?.(path.slice(1))}
function add(){const record={expands:props.purpose==='inputs'?{required:false}:{},valueType:{}};rows.value.push(record);void edit(record)}
function remove(record:MetadataItem){if(active.value===keyFor(record)){active.value=undefined;emit('select',undefined)};rows.value.splice(rows.value.indexOf(record),1)}
async function finish(record:MetadataItem){
  const index=rows.value.indexOf(record)
  try{await form.value?.validateFields(['name','id','valueType'].map(field=>['rows',index,field]))}
  catch{if(navigation){if(navigation.current.value&&!navigation.current.value.inline)navigation.backLayer();await edit(record)}return false}
  try{
    if(await parameters.get(toRaw(record))?.validate()===false)return false
    if(active.value!==keyFor(record))return true
    if(!navigation){active.value=undefined;emit('select',undefined);await nextTick();form.value?.$el.querySelector(`[data-field-key="${keyFor(record)}"] [data-field-focus="${requestedFocus.value||'name'}"]`)?.focus({preventScroll:true})}
    return true
  }catch{return false}
}
function move(record:MetadataItem,event:KeyboardEvent){
  if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!['ArrowUp','ArrowDown'].includes(event.key))return
  event.preventDefault();event.stopPropagation()
  const from=rows.value.indexOf(record),to=from+(event.key==='ArrowUp'?-1:1)
  if(to<0||to>=rows.value.length)return
  rows.value.splice(from,1);rows.value.splice(to,0,record)
}
async function validate(){
  try{await validateMetadataFields(rows.value,t)}catch(error){
    const path=(error as {path?:number[]}).path||[],row=rows.value[path[0]]
    if(row){await editPath(path);try{await form.value?.validateFields(['name','id','valueType'].map(field=>['rows',path[0],field]));await parameters.get(toRaw(row))?.validate()}catch{/* Mounted controls display the original field errors. */}}
    throw error
  }
  try{await form.value?.validate()}catch(error){const name=(error as {errorFields?:{name:(string|number)[]}[]}).errorFields?.[0]?.name||[];const row=rows.value[Number(name[1])];if(row)await edit(row);form.value?.scrollToField(name);throw error}
  for(const row of rows.value){try{const result=await parameters.get(toRaw(row))?.validate();if(result===false)throw new Error(t('ThingModelEditor.invalidParameters'))}catch(error){await edit(row,true);throw error}}
  return clean()
}
defineExpose({validate,add,editPath,configurePath,addPath,editAt:(index:number)=>{const record=rows.value[index];if(record)return edit(record)}})
</script>
<style scoped>
.metadata-inline-fields,.metadata-field-list,.metadata-field {min-width:0}
.metadata-field-columns {container:metadata-row / inline-size;margin:0 80px 4px 28px}
.metadata-field-columns > div {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;color:var(--ink-3,#8c8c8c);font-size:12px;line-height:20px}
.metadata-field-columns.has-required > div {grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.6fr)}
@container metadata-row (max-width:368px){.metadata-field-columns > div,.metadata-field-columns.has-required > div {grid-template-columns:repeat(2,minmax(0,1fr))}.metadata-field-columns > div > :last-child {display:none}}
.metadata-field {--metadata-field-inset:28px;position:relative;padding:8px 0;border-bottom:1px solid var(--line,#e8e8e8)}
.metadata-field.is-isolated {--metadata-field-inset:0px;padding:0;border-bottom:0}
.metadata-field.is-inline-editor {--metadata-field-inset:0px;padding-inline-start:28px}
.metadata-field.is-first {padding-top:0}
.metadata-field.is-structure-target {background:var(--jet-theme-primary-1,#e6f4ff)}
.metadata-field.is-current-field {background:var(--jet-theme-bg-container,#fff);border-radius:4px}
.metadata-field.is-current-field::before {content:'';position:absolute;inset-inline-start:0;inset-block:8px;width:2px;background:var(--jet-theme-primary,#1677ff);pointer-events:none}
.metadata-field-heading {position:relative;display:flex;align-items:flex-start;gap:4px}
.metadata-field-order {position:absolute;inset-inline-start:-28px;top:0;display:flex;align-items:center;justify-content:center;width:24px;height:28px;color:var(--ink-3,#8c8c8c);font-size:12px;font-variant-numeric:tabular-nums}
.metadata-field-footer {display:flex;justify-content:flex-end;margin-top:4px}
.metadata-field-footer :deep(.ant-btn) {height:28px;padding:0 8px;font-size:14px}
.metadata-field-actions {display:grid;grid-template-columns:24px 24px 28px;flex:none;width:76px;min-height:28px}
.metadata-field-drag {flex:none;width:24px;height:28px;padding:0;border:0;background:none;color:var(--ink-3,#8c8c8c);cursor:grab;touch-action:none}
.metadata-field-toggle {display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:28px;padding:0;border:0;background:none;color:var(--ink-3,#8c8c8c);font-size:12px;cursor:pointer}
.metadata-field-add-child {flex:none;width:24px;height:28px;padding:0;border:0;background:none;color:var(--ink-3,#8c8c8c);font-size:12px;cursor:pointer}
@media(hover:hover){.metadata-field-heading:not(:hover):not(:focus-within) .metadata-field-drag,.metadata-field-heading:not(:hover):not(:focus-within) .metadata-field-remove,.metadata-field-heading:not(:hover):not(:focus-within) .metadata-field-add-child {visibility:hidden}}
.metadata-field-remove {flex:none;width:28px;height:28px;padding:0;color:var(--ink-3,#8c8c8c);font-size:14px}
.metadata-field-parameters {margin:4px 0 0 var(--metadata-field-inset);max-width:calc(100% - var(--metadata-field-inset))}
.metadata-field-description {margin:4px 0 0 var(--metadata-field-inset)}
.metadata-field-structure {margin-inline-start:var(--metadata-field-inset);max-width:calc(100% - var(--metadata-field-inset))}
.metadata-field :deep(.ant-form-item) {min-width:0;margin-bottom:0}
.metadata-field :deep(.ant-form-item-explain) {font-size:12px;line-height:18px}
.metadata-field-add {height:32px;margin-top:4px;padding-inline:8px;font-size:14px}
.metadata-fields-empty {margin:0;color:var(--ink-3,#8c8c8c);font-size:12px;line-height:24px}
.metadata-field-ghost {outline:1px dashed var(--jet-theme-primary,#1677ff);outline-offset:-1px;background:var(--jet-theme-primary-1,#e6f4ff)}
.metadata-field-ghost > * {visibility:hidden}
</style>
