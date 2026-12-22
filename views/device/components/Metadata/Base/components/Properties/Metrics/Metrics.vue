<template>
  <a-form ref="form" :model="draft" class="property-condition-values" :class="{'is-readonly':readonly}" :colon="false">
    <header class="condition-heading"><h4>{{ $t('ThingModelEditor.conditionValues') }}<a-tooltip :title="$t('ThingModelEditor.conditionValuesHelp')" :trigger="['hover','focus']"><AIcon type="InfoCircleOutlined" tabindex="0" :aria-label="$t('ThingModelEditor.conditionValuesHelp')" /></a-tooltip></h4><slot name="actions" /><a-tooltip v-if="!readonly" :title="$t('ThingModelEditor.addConditionValue')"><a-button type="default" size="small" class="condition-add shell-compact-action" :aria-label="$t('ThingModelEditor.addConditionValue')" @click="addValue"><template #icon><AIcon type="PlusOutlined" /></template></a-button></a-tooltip></header>
    <div v-if="!draft.items.length" class="condition-empty">{{ $t(emptyMessage) }}</div>
    <article v-for="(item,index) in draft.items" :key="keyFor(item)" class="condition-value">
      <div class="condition-body"><header class="condition-identity">
        <div class="condition-name">
          <a-form-item :name="['items',index,'name']" :rules="nameRules">
            <InputEditable v-if="!readonly" mode="form" v-model:value="item.name" trigger="text" size="small" :max-length="64" :placeholder="$t('ThingModelEditor.conditionName')" :label="$t('ThingModelEditor.conditionName')" />
            <span v-else>{{ item.name || $t('ThingModelEditor.conditionName') }}</span>
          </a-form-item>
          <a-form-item class="condition-id" :name="['items',index,'id']" :rules="idRules(item)">
            <InputEditable v-if="!readonly" mode="form" v-model:value="item.id" trigger="text" size="small" :text-style="{fontFamily:'monospace'}" :max-length="64" :placeholder="$t('ThingModelEditor.conditionId')" :label="$t('ThingModelEditor.conditionId')" />
            <code v-else>{{ item.id || '—' }}</code>
          </a-form-item>
        </div>
      </header>
      <a-form-item class="condition-value-line" :name="['items',index,'value']" validate-trigger="blur" :rules="[{validator:()=>validateValue(item)}]">
        <div class="condition-expression" @focusout="validateOnLeave(index,$event)">
          <Editable mode="form" v-if="!readonly && (numeric || item.range)" :value="item.range?'range':'fixed'" type="select" :component-props="{'aria-label':$t('ThingModelEditor.conditionValueKind'),options:valueKinds,defaultOpen:true}" @change="setRange(item,$event==='range')" />
          <span v-else class="condition-value-label">{{ $t(item.range?'ThingModelEditor.conditionBetween':'ThingModelEditor.conditionEquals') }}</span>
          <template v-if="item.range">
            <span v-for="position in [0,1]" :key="position" class="condition-bound">
              <span v-if="position" class="condition-value-label">{{ $t('ThingModelEditor.conditionAnd') }}</span>
              <MetricInput v-if="!readonly" inline class="condition-input" :value="rangeValue(item,position)" :options="options" :label="$t(position?'ThingModelEditor.conditionUpper':'ThingModelEditor.conditionLower')" @update:value="setRangeValue(item,position,$event)" />
              <span v-else class="condition-current">{{ displayValue(rangeValue(item,position)) }}</span>
              <span v-if="position && $t('ThingModelEditor.conditionBetweenEnd')" class="condition-value-label">{{ $t('ThingModelEditor.conditionBetweenEnd') }}</span>
            </span>
          </template>
          <MetricInput v-else-if="!readonly" :ref="editor=>setValueEditor(item,editor)" inline class="condition-input" v-model:value="item.value" :options="options" :label="$t('ThingModelEditor.conditionValue')" />
          <span v-else class="condition-current">{{ displayValue(item.value) }}</span>
        </div>
      </a-form-item></div>
      <a-tooltip v-if="!readonly" :title="$t('ThingModelEditor.removeCondition')"><a-button class="condition-remove shell-compact-action" type="default" size="small" danger :aria-label="$t('ThingModelEditor.removeCondition')" @click="draft.items.splice(index,1)"><template #icon><AIcon type="DeleteOutlined" /></template></a-button></a-tooltip>
    </article>
  </a-form>
</template>
<script setup lang="ts">
import { computed, nextTick, provide, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { FormInstance } from 'ant-design-vue'
import { cloneDeep, isEqual } from 'lodash-es'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import InputEditable from '@jetlinks-web-core/components/Editable/InputEditable.vue'
import MetricInput from './item.vue'
import { createConditionValue, normalizeConditionValues, conditionValueError, type PropertyConditionValue, type PropertyConditionScalar } from './conditionValues'
const props=withDefaults(defineProps<{readonly?:boolean;value?:PropertyConditionValue[];type?:string;options?:Array<{label:string;value:unknown}>}>(),{readonly:false,value:()=>[],options:()=>[]})
const {t:$t}=useI18n(),form=ref<FormInstance>()
const draft=reactive<{items:PropertyConditionValue[]}>({items:[]})
provide('metricsType',computed(()=>props.type))
function reset(value=props.value){draft.items=normalizeConditionValues(value)}
watch(()=>props.value,reset,{immediate:true,deep:true})
const numeric=computed(()=>['int','long','float','double'].includes(props.type || ''))
const emptyMessage=computed(()=>numeric.value?'ThingModelEditor.conditionValuesEmpty':props.type==='boolean'?'ThingModelEditor.conditionBooleanEmpty':props.type==='date'?'ThingModelEditor.conditionDateEmpty':'ThingModelEditor.conditionTextEmpty')
const valueKinds=computed(()=>[{value:'fixed',label:$t('ThingModelEditor.conditionEquals'),icon:'NumberOutlined',description:$t('ThingModelEditor.conditionFixed')},{value:'range',label:$t('ThingModelEditor.conditionBetween'),icon:'ColumnWidthOutlined',description:$t('ThingModelEditor.conditionRange')}])
const keys=new WeakMap<PropertyConditionValue,number>();let nextKey=0
function keyFor(item:PropertyConditionValue){if(!keys.has(item))keys.set(item,++nextKey);return keys.get(item)!}
const valueEditors=new WeakMap<PropertyConditionValue,InstanceType<typeof MetricInput>>()
function setValueEditor(item:PropertyConditionValue,editor:unknown){if(editor)valueEditors.set(item,editor as InstanceType<typeof MetricInput>);else valueEditors.delete(item)}
async function addValue(){draft.items.push(createConditionValue(draft.items,index=>$t('ThingModelEditor.defaultReferenceName',{index})));const item=draft.items[draft.items.length-1];await nextTick();await valueEditors.get(item)?.edit?.()}
const nameRules=computed(()=>[{required:true,message:$t('Metrics.Metrics.112798-7')},{max:64,message:$t('Metrics.Metrics.112798-4')}])
function idRules(item:PropertyConditionValue){return[{required:true,message:$t('Metrics.Metrics.112798-3')},{max:64,message:$t('Metrics.Metrics.112798-4')},{pattern:/^[a-zA-Z0-9_\-]+$/,message:$t('Metrics.Metrics.112798-5')},{validator:()=>draft.items.some(other=>other!==item&&other.id===item.id)?Promise.reject(new Error($t('Metrics.Metrics.112798-2'))):Promise.resolve()}]}
function setRange(item:PropertyConditionValue,range:boolean){if(item.range===range)return;item.range=range;item.value=range?[undefined,undefined]:undefined;form.value?.clearValidate()}
function rangeValue(item:PropertyConditionValue,index:number){return Array.isArray(item.value)?item.value[index]:undefined}
function setRangeValue(item:PropertyConditionValue,index:number,value:PropertyConditionScalar){const values=Array.isArray(item.value)?[...item.value]:[undefined,undefined];values[index]=value;item.value=values}
function displayValue(value:unknown){return props.options.find(option=>option.value===value)?.label ?? (value==null?'—':String(value))}
function validateValue(item:PropertyConditionValue){const error=conditionValueError(item,props.type);return error?Promise.reject(new Error($t(error))):Promise.resolve()}
function validateOnLeave(index:number,event:FocusEvent){if(props.readonly||(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node|null))return;void form.value?.validateFields([['items',index,'value']]).catch(()=>{})}
async function getData(){await form.value?.validate();return cloneDeep(draft.items)}
const dirty=computed(()=>!isEqual(draft.items,normalizeConditionValues(props.value)))
defineExpose({getData,dirty,reset})
</script>
<style scoped>
.property-condition-values {min-width:0;font-size:12px;line-height:20px}
.property-condition-values :deep(.ant-form-item) {margin:0;min-width:0;font:inherit}
.property-condition-values :deep(.ant-row),.property-condition-values :deep(.ant-col) {font:inherit}
.property-condition-values :deep(.ant-form-item-control-input) {min-height:24px}
.property-condition-values :deep(.ant-form-item-explain) {font-size:12px;line-height:18px}
.property-condition-values :deep(.editable-field) {--editable-field-height:26px;font-size:inherit}
.property-condition-values :deep(.ant-btn) {font-size:12px}
.condition-heading {display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:28px}
.condition-heading h4 {display:flex;align-items:center;gap:4px;margin:0;font-size:12px;line-height:20px;font-weight:500;color:var(--ink-2,#595959)}
.condition-heading h4 :deep(.anticon) {font-size:14px;color:var(--ink-3,#8c8c8c)}
.condition-empty {padding:4px 0 8px;color:var(--ink-2,#595959);font-size:12px;line-height:20px}
.condition-value {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:4px 8px;min-width:0;padding:4px 0}
.condition-value + .condition-value {border-top:1px solid var(--line,#e8e8e8)}
.condition-body {display:grid;grid-template-columns:minmax(90px,.8fr) minmax(0,1.5fr);align-items:center;gap:2px 10px;min-width:0}
.condition-identity {min-width:0}
.condition-name {min-width:0;font-size:12px;line-height:20px;overflow-wrap:anywhere}
.condition-id {font-size:12px;color:var(--ink-2,#595959)}
.condition-id code {font-size:inherit}
.condition-remove {width:28px;height:28px;padding:0;flex:none;color:var(--ink-3,#8c8c8c)}
.condition-remove :deep(.anticon),.condition-add :deep(.anticon) {font-size:14px}
.condition-value-line {min-width:0}
.condition-expression {display:flex;align-items:center;flex-wrap:wrap;gap:2px 4px;min-width:0;min-height:26px}
.condition-bound {display:inline-flex;align-items:center;gap:4px;min-width:0;max-width:100%}
.condition-input {min-width:0;max-width:100%;flex:0 1 auto}
.condition-current {min-width:0;overflow-wrap:anywhere}
.condition-value-label {font-size:12px;color:var(--ink-2,#595959)}
.condition-add {width:28px;height:28px;padding:0;color:var(--jet-theme-primary,#1677ff)}
.is-readonly .condition-value {grid-template-columns:minmax(0,1fr)}
.is-readonly .condition-expression {justify-content:flex-end}
@container thing-model (max-width:420px) {
  .condition-body {grid-template-columns:minmax(0,1fr)}
  .condition-name {display:flex;align-items:baseline;flex-wrap:wrap;gap:0 10px}
  .is-readonly .condition-expression {justify-content:flex-start}
}
</style>
