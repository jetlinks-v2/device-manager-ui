<template>
  <a-collapse v-if="state.grouped" class="model-group-collapse" collapsible="icon" :active-key="state.expanded || state.filtering ? [group.id] : []" @change="emit('toggle')">
    <a-collapse-panel :key="group.id" force-render>
      <template #header>
        <div ref="heading" class="model-group-heading" @keypress.stop>
          <I18nTextEditable v-if="!group.implicit" :value="group.name" :i18n-messages="group.messages" field="groupName" :edit-request="state.editRequest" :text-style="{fontWeight:500,fontSize:'14px','--input-editable-height':'28px'}" :label="t('ThingModelEditor.groupName')" :i18n-max-length="64" :disabled="context.readonly || group.inherited || !state.editable" @change="emit('rename',$event.value,$event.i18nMessages)" />
          <span v-else class="model-group-name">{{ t('ThingModelEditor.ungrouped') }}</span>
          <span class="model-group-count">{{ t('ThingModelEditor.count',{count:group.items.length}) }}</span>
        </div>
      </template>
      <template #extra>
        <div class="model-group-actions" @click.stop @keypress.stop>
          <button v-if="state.sortable" class="group-drag group-secondary" :disabled="group.inherited || state.filtering" :aria-label="t('ThingModelEditor.dragGroup')" @keydown="!state.filtering && emit('move',$event)"><AIcon type="HolderOutlined" /></button>
          <a-button v-if="context.canAdd && !context.readonly" class="group-add" type="text" :aria-label="t(`ThingModelEditor.add.${context.kind}`)" @click="emit('add')"><template #icon><AIcon type="PlusOutlined" /></template><span>{{ t(`ThingModelEditor.add.${context.kind}`) }}</span></a-button>
          <a-button v-if="!context.readonly && !group.inherited && !group.implicit && state.editable" class="group-secondary" type="text" :aria-label="t('ThingModelEditor.removeGroup')" @click="emit('remove')"><template #icon><AIcon type="DeleteOutlined" /></template></a-button>
        </div>
      </template>
      <slot />
    </a-collapse-panel>
  </a-collapse>
  <slot v-else />
</template>
<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import {nextTick,ref,watch} from 'vue'
import {I18nTextEditable} from '@jetlinks-web-core/components/I18n'
import type {ThingModelContext,ThingModelGroup} from './types'
const props=defineProps<{group:ThingModelGroup;context:ThingModelContext;state:{grouped:boolean;expanded:boolean;filtering:boolean;sortable:boolean;editable:boolean;editRequest?:number}}>()
const emit=defineEmits<{toggle:[];add:[];remove:[];move:[event:KeyboardEvent];rename:[name:string,messages:ThingModelGroup['messages']]}>()
const {t}=useI18n()
const heading=ref<HTMLElement>()
watch(()=>props.state.editRequest,async request=>{if(request){await nextTick();heading.value?.scrollIntoView({block:'nearest',inline:'nearest'})}},{immediate:true})
</script>
<style scoped>
.model-group-collapse {min-width:0}
.model-group-collapse :deep(.ant-collapse-header-text) {min-width:0}
.model-group-heading {display:flex;align-items:center;gap:8px;min-width:0;min-height:28px}
.model-group-heading > :deep(.i18n-text-editable) {min-width:0;max-width:100%}
.model-group-name {min-width:0;font-size:14px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-group-count {flex:none;color:var(--ink-3,#8c8c8c);font-size:12px;white-space:nowrap}
.model-group-actions {display:flex;align-items:center;gap:2px}
.model-group-actions :deep(.ant-btn) {height:28px;padding-inline:8px;font-size:14px}
.model-group-actions :deep(.ant-btn-icon-only) {width:28px;padding:0}
.group-drag {flex:none;width:28px;height:28px;padding:0;border:0;background:none;color:var(--ink-3,#8c8c8c);cursor:grab;touch-action:none}
.group-drag:disabled {visibility:hidden}
@media (hover:hover) and (pointer:fine){.model-group-collapse:not(:hover):not(:focus-within) .group-secondary:not(:disabled) {opacity:0}}
@container thing-model (max-width:640px){.model-group-heading {gap:4px}.group-add > span:last-child {display:none}}
</style>
