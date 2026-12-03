<template>
  <code class="function-signature" :class="{'is-editing':editing.active}">
    <span class="signature-call">
    <InputEditable v-if="editing.active && editable" ref="identifier" mode="form" v-model:value="record.id" :max-length="64" :label="t('Base.columns.448718-14')" :title="t('ThingModelEditor.help.identifier')" :placeholder="t('Metadata.field.identifierLabel')" :text-style="{width:`${identifierWidth}ch`,maxWidth:'100%',fontFamily:'inherit','--input-editable-height':'28px'}" class="function-signature-name" @focusin="emit('identifier-editing',true)" @input="emit('identifier-editing',true)" @focusout="emit('identifier-editing',false)" @keydown.enter="!$event.isComposing && emit('identifier-editing',false)" />
    <button v-else-if="editable" type="button" class="signature-token function-signature-name" :title="record.id" :aria-label="t('ThingModelEditor.editFunctionId')" @click="open('id',$event)">{{ record.id || t('ThingModelEditor.idPending') }}</button>
    <span v-else class="function-signature-name" :title="record.id">{{ record.id || t('ThingModelEditor.idPending') }}</span><span class="signature-punctuation">(</span></span>
    <span v-for="(parameter,index) in inputs" :key="index" class="signature-argument"><button v-if="editable" type="button" class="signature-token" :class="{'is-selected':expanded && editing.focus===`input:${index}`}" :title="parameter?.id" :aria-label="t('ThingModelEditor.editFunctionParameter',{name:parameterName(parameter,index)})" aria-haspopup="dialog" :aria-expanded="expanded && editing.focus===`input:${index}`" @click="open(`input:${index}`,$event)">{{ parameterName(parameter,index) }}</button><span v-else :title="parameter?.id">{{ parameterName(parameter,index) }}</span><span v-if="index<inputs.length-1" class="signature-punctuation">, </span></span>
    <span class="signature-tail"><button v-if="editable" type="button" class="signature-add" :aria-label="t('Metadata.field.addParameter')" aria-haspopup="dialog" @click="open('add-input',$event)"><AIcon type="PlusOutlined" /><span v-if="!inputs.length">{{ t('ThingModelEditor.parameter') }}</span></button><span class="signature-punctuation">): </span>
    <button v-if="editable" type="button" class="signature-token signature-return" :class="{'is-selected':expanded && editing.focus==='output'}" :aria-label="t('ThingModelEditor.editFunctionReturn')" aria-haspopup="dialog" :aria-expanded="expanded && editing.focus==='output'" @click="open('output',$event)">{{ returnType }}<AIcon type="DownOutlined" class="signature-chevron" /></button><span v-else class="signature-return">{{ returnType }}</span></span>
  </code>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { i18nText } from '@jetlinks-web-core/components/I18n'
import InputEditable from '@jetlinks-web-core/components/Editable/InputEditable.vue'
import type { ThingModelItem, ThingModelEditingState, ThingModelFocus } from './types'

const props=defineProps<{record:ThingModelItem;editing:ThingModelEditingState;editable:boolean;popoverOpen?:boolean}>()
const emit=defineEmits<{(event:'open',focus:ThingModelFocus,anchor?:HTMLElement):void;(event:'identifier-editing',value:boolean):void}>()
const {t,locale}=useI18n(),identifier=ref<{edit:()=>Promise<void>}>()
const identifierWidth=ref(12)
// Form mode updates the model on each keystroke; keep the initial slot until the card closes.
watch(()=>props.editing.active,active=>{if(active)identifierWidth.value=Math.min(32,Math.max(12,(props.record.id?.length||0)+1))},{immediate:true})
const inputs=computed<ThingModelItem[]>(()=>Array.isArray(props.record.inputs)?props.record.inputs:[])
const expanded=computed(()=>props.popoverOpen??props.editing.active)
function open(focus:ThingModelFocus,event?:MouseEvent){emit('open',focus,event?.currentTarget as HTMLElement|undefined)}
const returnType=computed(()=>{const type=props.record.output?.type;return type?String(type).slice(0,1).toUpperCase()+String(type).slice(1):t('ThingModelEditor.functionNoOutput')})
const parameterName=(parameter:ThingModelItem,index:number)=>i18nText(parameter?.name,parameter?.expands?.i18nMessages?.name,locale.value)||parameter?.id||t('ThingModelEditor.signatureParameter',{index:index+1})
watch([()=>props.editing.active,()=>props.editing.focus,()=>props.editing.request],async([active,focus])=>{if(active&&focus==='id'&&props.editable){await nextTick();await identifier.value?.edit()}})
</script>
<style scoped>
.function-signature {display:block;min-width:0;padding:4px 0;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:clamp(12px,calc(4px + 2.5cqi),14px);line-height:28px;white-space:normal;overflow-wrap:anywhere}
.signature-call {display:inline-flex;align-items:center;max-width:100%;vertical-align:top}
.signature-call > .function-signature-name {min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.signature-call > .signature-punctuation {flex:none}
.signature-token {display:inline;max-width:100%;padding:0 1px;border:0;border-radius:2px;background:none;color:inherit;font:inherit;line-height:28px;text-align:start;cursor:pointer;overflow-wrap:anywhere}
.signature-token:hover,.signature-token.is-selected {background:var(--jet-theme-primary-1,#e6f4ff);color:var(--jet-theme-primary,#1677ff)}
.is-editing .signature-token:not(.function-signature-name) {box-shadow:inset 0 -1px var(--line-strong,#bfbfbf)}
.signature-chevron {margin-inline-start:5px;font-size:10px;color:var(--ink-3,#8c8c8c)}
.signature-token:focus-visible,.signature-add:focus-visible {outline:2px solid var(--jet-theme-primary,#1677ff);outline-offset:2px}
.function-signature-name {color:var(--jet-theme-primary,#1677ff);font-weight:500}
.signature-argument {display:inline-flex;align-items:center;max-width:100%;vertical-align:top;white-space:nowrap}
.signature-argument > .signature-token,.signature-argument > span:not(.signature-punctuation) {min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.signature-argument > .signature-punctuation {flex:none}
.signature-tail {display:inline-flex;align-items:center;max-width:100%;white-space:nowrap;vertical-align:top}
.signature-punctuation {color:var(--ink-2,#595959)}
.signature-return {color:var(--ink-1,#262626);font-weight:500}
.signature-add {display:inline-flex;align-items:center;justify-content:center;gap:3px;min-width:24px;height:28px;padding:0 4px;border:0;background:none;color:var(--ink-2,#595959);vertical-align:middle;cursor:pointer;font-size:12px}
</style>
