<template>
  <VueDraggable ref="root" :model-value="value" :disabled="readonly" class="metadata-tree" draggable=".metadata-tree-node" handle=".metadata-tree-drag" ghost-class="metadata-tree-ghost" :animation="140" @update:model-value="!readonly && emit('update:value',$event)">
    <p v-if="!value.length" class="metadata-tree-empty">{{ t('Metadata.field.empty') }}</p>
    <div v-for="(record,index) in value" :key="keyFor(record)" class="metadata-tree-node">
      <div class="metadata-tree-row">
        <button v-if="children(record)?.length" type="button" class="metadata-tree-toggle" :aria-label="t('Metadata.field.toggleNamed',{name:i18nText(record.name,record.expands?.i18nMessages?.name,locale)||record.id})" :aria-expanded="expanded.has(keyFor(record))" @click="toggle(record)"><AIcon :type="expanded.has(keyFor(record))?'DownOutlined':'RightOutlined'" /></button><span v-else class="metadata-tree-toggle" />
        <FieldSummary :record="record" :kind="kind" :readonly="readonly" :inputs="inputs" @edit="(event,focus)=>edit(index,event,focus)" />
        <div v-if="!readonly" class="metadata-tree-actions"><button v-if="children(record)" type="button" class="metadata-tree-add" :aria-label="t('Metadata.field.add')" @click="emit('add',[index])"><AIcon type="PlusOutlined" /></button><span v-else />
          <button type="button" class="metadata-tree-drag" :aria-label="t('Metadata.field.drag')" @keydown="move(index,$event)"><AIcon type="HolderOutlined" /></button><span />
        </div>
      </div>
      <StructureLink v-if="!readonly" :value="record.valueType" class="metadata-tree-structure" @configure="emit('configure',[index],$event.currentTarget as HTMLElement)" />
      <div v-if="readonly" class="metadata-tree-detail"><slot name="details" :record="record" /><FieldDescription :record="record" /></div>
      <FieldDescription v-else :record="record" class="metadata-tree-description" />
      <div v-if="!readonly" class="metadata-tree-inline" />
      <FieldTree v-if="children(record) && expanded.has(keyFor(record))" :value="children(record)!" :kind="kind" :readonly="readonly" :inputs="inputs" @edit="(path,target,focus)=>emit('edit',[index,...path],target,focus)" @configure="(path,trigger)=>emit('configure',[index,...path],trigger)" @add="emit('add',[index,...$event])" @update:value="replaceChildren(record,$event)"><template #details="slotProps"><slot name="details" v-bind="slotProps" /></template></FieldTree>
    </div>
  </VueDraggable>
</template>
<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import {inject,onBeforeUnmount,ref} from 'vue'
import {VueDraggable} from 'vue-draggable-plus'
import {i18nText} from '@jetlinks-web-core/components/I18n'
import FieldSummary from './FieldSummary.vue'
import FieldDescription from './FieldDescription.vue'
import StructureLink from './StructureLink.vue'
import {useFieldTree} from './useFieldTree'
import {METADATA_EDITOR_NAVIGATION,type MetadataFieldFocus} from '../editorNavigation'
import type {MetadataItem,MetadataType} from '../../../../views/device/Product/typings'
defineOptions({name:'FieldTree'})
const props=defineProps<{value:MetadataItem[];kind:MetadataType;readonly?:boolean;inputs?:boolean}>()
defineSlots<{details?(props:{record:MetadataItem}):unknown}>()
const emit=defineEmits<{edit:[path:number[],target?:HTMLElement,focus?:MetadataFieldFocus];configure:[path:number[],trigger?:HTMLElement];add:[path:number[]];'update:value':[value:MetadataItem[]]}>()
const {t,locale}=useI18n()
const root=ref<{$el?:HTMLElement}>(),navigation=inject(METADATA_EDITOR_NAVIGATION,undefined)
const {expanded,keyFor,children,toggle,replaceChildren,move}=useFieldTree(()=>props.value,value=>emit('update:value',value))
function edit(index:number,event?:MouseEvent,focus:MetadataFieldFocus='name'){const target=(event?.currentTarget as HTMLElement|undefined)?.closest('.metadata-tree-node')?.querySelector<HTMLElement>(':scope > .metadata-tree-inline');emit('edit',[index],target||undefined,focus)}
onBeforeUnmount(()=>{const entry=navigation?.current.value;if(entry?.inline&&entry.inlineTarget&&root.value?.$el?.contains(entry.inlineTarget)){navigation?.back(false);entry.inlineTarget=undefined;entry.viewParent=undefined}})
</script>
<style scoped>
.metadata-tree {min-width:0;padding-inline-start:12px;border-inline-start:1px solid var(--line,#e8e8e8)}
.metadata-tree-node {min-width:0}
.metadata-tree-node:has(> .metadata-tree-inline > .is-visible) > .metadata-tree-row,.metadata-tree-node:has(> .metadata-tree-inline > .is-visible) > .metadata-tree-description {display:none}
.metadata-tree-inline :deep(.metadata-field.is-inline-editor) {padding-top:6px}
.metadata-tree-detail {margin-inline-start:28px;font-size:12px;color:var(--ink-2,#595959)}
.metadata-tree-description {margin:0 0 4px 28px}
.metadata-tree-structure {margin-inline-start:28px;max-width:calc(100% - 28px)}
.metadata-tree-node:has(> .metadata-tree-structure:focus) {background:var(--jet-theme-primary-1,#e6f4ff)}
.metadata-tree-node:has(> .metadata-tree-inline > .is-visible) > .metadata-tree-structure {display:none}
.metadata-tree-empty {margin:0;color:var(--ink-3,#8c8c8c);font-size:12px;line-height:28px}
.metadata-tree-row {display:flex;align-items:flex-start;gap:4px;min-width:0;min-height:40px;padding-block:6px}
.metadata-tree-actions {display:grid;grid-template-columns:24px 24px 28px;flex:none;width:76px}
.metadata-tree-toggle,.metadata-tree-drag,.metadata-tree-add {display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:28px;padding:0;border:0;background:none;color:var(--ink-3,#8c8c8c);font-size:12px}
.metadata-tree-toggle {cursor:pointer}
.metadata-tree-drag {cursor:grab;touch-action:none}
.metadata-tree-add {cursor:pointer}
@media(hover:hover){.metadata-tree-row:not(:hover):not(:focus-within) .metadata-tree-drag,.metadata-tree-row:not(:hover):not(:focus-within) .metadata-tree-add {visibility:hidden}}
.metadata-tree-ghost {outline:1px dashed var(--jet-theme-primary,#1677ff);background:var(--jet-theme-primary-1,#e6f4ff)}
.metadata-tree-ghost>* {visibility:hidden}
</style>
