<template>
  <div class="metadata-field-identity"><div class="metadata-field-identity-grid" :class="{'has-required':inputs}">
    <template v-if="editor">
      <a-form-item :name="['rows',editor.index,'name']" :rules="editor.rules.name">
        <I18nTextEditable mode="form" style="width:100%" v-model:value="record.name" v-model:i18n-messages="record.expands.i18nMessages" field="name" :label="t('Base.columns.448718-18')" :placeholder="t('Base.columns.448718-18')" :i18n-max-length="64" :edit-request="editor.active && editor.focus==='name'?editor.request:0" :text-style="{width:'100%',fontSize:'14px',fontWeight:500,'--input-editable-height':'28px'}" />
      </a-form-item>
      <a-form-item :name="['rows',editor.index,'id']" :rules="editor.rules.id">
        <InputEditable ref="identifier" mode="form" v-model:value="record.id" :label="t('Base.columns.448718-14')" :title="t('ThingModelEditor.help.identifier')" :placeholder="t('Metadata.field.identifierLabel')" :max-length="64" :text-style="{width:'100%',fontFamily:'monospace',fontSize:'12px','--input-editable-height':'28px'}" />
      </a-form-item>
    </template>
    <template v-else>
      <component :is="editable?'button':'div'" :type="editable?'button':undefined" class="metadata-field-cell metadata-field-cell--name" data-field-focus="name" :aria-label="editable?t('Metadata.field.editNamed',{name:displayName}):undefined" @click="editable && emit('edit',$event,'name')"><strong :title="displayName">{{ displayName }}</strong></component>
      <component :is="editable?'button':'div'" :type="editable?'button':undefined" class="metadata-field-cell metadata-field-cell--id" data-field-focus="id" :aria-label="editable?t('Metadata.field.editId',{name:displayName}):undefined" @click="editable && emit('edit',$event,'id')"><code :title="record.id || t('ThingModelEditor.idPending')">{{ record.id || t('Metadata.field.identifierLabel') }}</code></component>
    </template>
    <div class="metadata-identity-type">
      <a-form-item v-if="editor" ref="typeItem" class="metadata-type-field" :name="['rows',editor.index,'valueType']" :rules="editor.rules.valueType" :validate-trigger="[]">
        <span class="metadata-identity-type-caption">{{ t('Metadata.field.typeLabel') }}</span>
        <TypeSelect ref="typeSelect" inline :allow-clear="false" v-model:value="record.valueType" :drafts="editor.drafts" :aria-label="t('Base.columns.448718-20')" />
      </a-form-item>
      <template v-else><span class="metadata-identity-type-caption">{{ t('Metadata.field.typeLabel') }}</span><component :is="editable?'button':'span'" :type="editable?'button':undefined" class="metadata-field-cell metadata-identity-type-value" data-field-focus="valueType" :title="record.valueType?.type" :aria-label="editable?t('Metadata.field.editType',{name:displayName}):undefined" @click="editable && emit('edit',$event,'valueType')"><span>{{ record.valueType?.type || t('Metadata.field.chooseType') }}</span><AIcon v-if="editable" type="DownOutlined" /></component></template>
      <a-tooltip v-if="inputs && (editable || editor)" :title="t('Metadata.field.requiredHint')"><a-checkbox v-model:checked="record.expands.required" class="metadata-field-required">{{ t('Metadata.field.required') }}</a-checkbox></a-tooltip>
      <span v-else-if="inputs" class="metadata-field-required">{{ t(record.expands?.required?'Metadata.field.required':'Metadata.field.optional') }}</span>
    </div>
  </div></div>
</template>
<script setup lang="ts">
import {computed,nextTick,ref,watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {I18nTextEditable,i18nText} from '@jetlinks-web-core/components/I18n'
import InputEditable from '@jetlinks-web-core/components/Editable/InputEditable.vue'
import TypeSelect from '../Type/index.vue'
import type {MetadataItem} from '../../../../views/device/Product/typings'
import type {objectFieldRules} from './rules'
import type {MetadataFieldFocus} from '../editorNavigation'
const props=defineProps<{record:MetadataItem;fallbackName?:string;editable?:boolean;inputs?:boolean;editor?:{index:number;request:number;active:boolean;focus?:MetadataFieldFocus;drafts:Map<string,Record<string,unknown>>;rules:ReturnType<typeof objectFieldRules>}}>()
const emit=defineEmits<{edit:[event:MouseEvent,focus:MetadataFieldFocus]}>()
const {t,locale}=useI18n()
const identifier=ref<{edit:()=>unknown}>(),typeSelect=ref<{focus:()=>unknown}>(),typeItem=ref<{clearValidate:()=>void}>()
const displayName=computed(()=>i18nText(props.record.name,props.record.expands?.i18nMessages?.name,locale.value)||props.record.id||props.fallbackName||t('ThingModelEditor.newItem'))
const editedType=computed(()=>props.editor?props.record.valueType:undefined)
watch(()=>[props.editor?.active,props.editor?.request,props.editor?.focus] as const,async([active,request,focus])=>{if(!active||!request||!focus||focus==='name')return;await nextTick();if(props.editor?.active&&props.editor.request===request&&props.editor.focus===focus){if(focus==='id')await identifier.value?.edit();else await typeSelect.value?.focus()}},{immediate:true})
// A changed type or child definition supersedes the old error; completion still validates the full schema.
watch(editedType,()=>typeItem.value?.clearValidate(),{deep:true,flush:'post'})
</script>
<style scoped>
.metadata-field-identity {container:metadata-row / inline-size;flex:1;min-width:0;width:100%}
.metadata-field-identity-grid {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr);gap:0 12px;align-items:start;flex:1;min-width:0;width:100%;font-size:14px;line-height:28px}
.metadata-field-identity-grid.has-required {grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.6fr)}
.metadata-field-cell {display:block;min-width:0;width:100%;padding:0;border:0;border-radius:2px;background:none;color:inherit;font:inherit;line-height:28px;text-align:start}
button.metadata-field-cell {cursor:pointer}
button.metadata-field-cell:hover {background:var(--jet-theme-bg-layout,#fafafa)}
button.metadata-field-cell:focus-visible {outline:2px solid var(--jet-theme-primary,#1677ff);outline-offset:2px}
.metadata-field-cell > strong,.metadata-field-cell > code {display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:28px}
.metadata-field-cell > strong {font-size:14px;font-weight:500}
.metadata-field-cell > code {font-family:monospace;font-size:12px;font-weight:400;color:var(--ink-2,#595959)}
.metadata-field-identity-grid > :deep(.ant-form-item) {min-width:0;margin:0}
.metadata-field-identity-grid :deep(.ant-form-item-control-input) {min-height:28px}
.metadata-identity-type {display:flex;flex-wrap:wrap;align-items:flex-start;gap:0 8px;min-width:0;font-size:12px;line-height:28px;color:var(--ink-2,#595959)}
.metadata-type-field {flex:1 1 48px;min-width:min(48px,100%);margin:0}
.metadata-field-required {display:inline-flex;align-items:center;flex:none;max-width:100%;min-height:28px;font-size:12px;line-height:28px;color:var(--ink-2,#595959)}
.metadata-identity-type :deep(.ant-form-item-control-input) {min-height:28px}
.metadata-identity-type :deep(.ant-form-item-control) {font-size:12px;line-height:28px}
.metadata-identity-type :deep(.ant-form-item-row) {width:100%}
.metadata-identity-type :deep(.editable-field) {display:block}
.metadata-identity-type :deep(.ant-form-item-control-input-content) {display:flex;align-items:center;gap:8px;min-width:0}
.metadata-identity-type :deep(.ant-form-item-control-input-content > div) {flex:1;min-width:0}
.metadata-identity-type-value {display:flex;align-items:center;gap:6px;flex:1 1 48px;min-width:min(48px,100%);padding-inline:6px;white-space:nowrap}
.metadata-identity-type-value > span:first-child {min-width:0;overflow:hidden;text-overflow:ellipsis}
.metadata-identity-type-value > .anticon {flex:none;margin-inline-start:auto;font-size:14px;color:var(--ink-3,#8c8c8c)}
.metadata-identity-type-caption {display:none;font-size:12px;color:var(--ink-2,#595959)}
@container metadata-row (max-width:368px){
  .metadata-field-identity-grid,.metadata-field-identity-grid.has-required {grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
  .metadata-identity-type {grid-column:1 / -1}
  .metadata-identity-type-caption {display:block;flex:none;width:40px}
  .has-required .metadata-identity-type-caption {display:none}
}
</style>
