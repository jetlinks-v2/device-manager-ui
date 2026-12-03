<template>
  <div ref="anchor" class="metadata-layer-anchor">
  <template v-if="navigation && !disabled">
    <slot v-if="!inline || !visible" name="display" :open="open"><button type="button" class="metadata-layer-enter" @click="open"><span>{{ label }}</span><AIcon type="RightOutlined" /></button></slot>
    <Teleport :to="inline ? entry.inlineTarget || 'body' : navigation.target.value || 'body'" :disabled="inline ? !entry.inlineTarget : !navigation.target.value">
      <Transition :css="!inline" name="metadata-layer"><div ref="element" v-show="visible" class="metadata-editor-layer" :class="{'is-inline':inline,'is-current':active,'is-visible':visible}" :inert="visible?undefined:true" :aria-hidden="visible?undefined:true" :data-editor-layer="entry.id"><slot :current="active" :inline="inline" /></div></Transition>
    </Teleport>
  </template>
  <slot v-else :current="active" :inline="inline" />
  </div>
</template>
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, provide, ref, shallowReactive, useId, watch } from 'vue'
import { METADATA_EDITOR_NAVIGATION, METADATA_EDITOR_PARENT, type MetadataEditorEntry, type MetadataEditorPlacement, type MetadataFieldFocus } from './editorNavigation'
import {useEditorLayerMotion} from './useEditorLayerMotion'
const props=defineProps<{label:string;validate?:()=>Promise<unknown>;disabled?:boolean;inline?:boolean}>()
const emit=defineEmits<{open:[focus?:MetadataFieldFocus]}>()
const navigation=inject(METADATA_EDITOR_NAVIGATION,undefined),parent=inject(METADATA_EDITOR_PARENT,undefined),element=ref<HTMLElement>(),anchor=ref<HTMLElement>()
const inline=ref(!!props.inline)
const entry=shallowReactive<MetadataEditorEntry>({id:useId(),parent,get inline(){return inline.value},set inline(value){inline.value=!!value},label:()=>props.label,validate:async()=>props.validate?.()})
const active=computed(()=>navigation?.current.value===entry),visible=computed(()=>inline.value?navigation?.viewPath.value.includes(entry):navigation?.layer.value===entry)
watch([()=>props.inline,()=>navigation?.path.value.includes(entry)],([,included])=>{if(!included)inline.value=!!props.inline})
useEditorLayerMotion(active,()=>inline.value?entry.inlineTarget?.parentElement||anchor.value:undefined)
watch(()=>navigation?.path.value.includes(entry),async included=>{if(included)return;await nextTick();if(!navigation?.path.value.includes(entry)){entry.inlineTarget=undefined;entry.viewParent=undefined}})
if(navigation)provide(METADATA_EDITOR_PARENT,entry)
watch(element,value=>{entry.element=value})
watch(()=>props.disabled,disabled=>{if(disabled&&navigation?.path.value.includes(entry)){if(parent)navigation.show(parent,false);else navigation.close(false)}})
function rememberTrigger(trigger:HTMLElement|undefined,root:HTMLElement|undefined,focus:string='name'){entry.trigger=()=>trigger?.isConnected?trigger:root?.querySelector<HTMLElement>(`[data-field-focus="${focus}"]`)||undefined}
function show(placement?:MetadataEditorPlacement){
  if(props.disabled)return
  if(placement||navigation?.current.value!==entry){
    inline.value=!!props.inline
    entry.viewParent=placement?.parent;entry.inlineTarget=placement?.target
    if(placement?.trigger)rememberTrigger(placement.trigger,placement.target.parentElement||undefined,placement.trigger.dataset.fieldFocus)
    // Hidden error branches need their object parents; reopening the current tree field keeps its original position.
    if(!placement)for(let ancestor=parent;ancestor;ancestor=ancestor.parent){ancestor.inline=false;ancestor.viewParent=undefined;ancestor.inlineTarget=undefined}
  }
  if(!entry.trigger)rememberTrigger(undefined,anchor.value)
  navigation?.show(entry)
}
async function open(event?:MouseEvent,focus?:MetadataFieldFocus){const trigger=event?.currentTarget instanceof HTMLElement?event.currentTarget:undefined;rememberTrigger(trigger,anchor.value,focus);if(trigger&&navigation&&!navigation.current.value)navigation.anchor.value=trigger;emit('open',focus);await nextTick();show()}
onBeforeUnmount(()=>{if(navigation?.path.value.includes(entry)){const previous=entry.viewParent||parent;if(previous)navigation.show(previous);else navigation.close(false)}})
defineExpose({
  open:show,
  enter:(trigger?:HTMLElement)=>{if(props.disabled)return;rememberTrigger(trigger,trigger?.closest<HTMLElement>('.metadata-tree-node')||anchor.value,'structure');if(navigation&&!navigation.current.value&&trigger)navigation.anchor.value=trigger;entry.viewParent=undefined;entry.inlineTarget=undefined;inline.value=false;navigation?.show(entry)},
  reveal:()=>{if(!props.disabled&&navigation&&!navigation.path.value.includes(entry))navigation.show(entry)},
})
</script>
<style scoped>
.metadata-layer-anchor {position:relative;min-width:0}
.metadata-layer-enter {display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:32px;padding:4px 6px;border:0;background:none;color:var(--ink-2,#595959);font:inherit;text-align:start;cursor:pointer}
.metadata-layer-enter:hover {background:var(--jet-theme-bg-layout,#fafafa)}
.metadata-layer-enter>span {min-width:0;overflow-wrap:anywhere}
.metadata-layer-enter>.anticon {flex:none;font-size:12px}
.metadata-editor-layer {min-width:0}
.metadata-layer-enter-active,.metadata-layer-leave-active {transition:opacity 180ms ease,transform 180ms cubic-bezier(.2,0,0,1)}
.metadata-layer-enter-from {opacity:0;transform:translateY(var(--metadata-layer-shift,8px))}
.metadata-layer-leave-active {position:absolute;inset-inline:12px;top:8px;pointer-events:none}
.metadata-layer-leave-to {opacity:0;transform:translateY(calc(-1 * var(--metadata-layer-shift,8px)))}
@media(prefers-reduced-motion:reduce){.metadata-layer-enter-active,.metadata-layer-leave-active {transition:none}}
</style>
