<template>
  <div v-if="!state.empty || !context.readonly" ref="toolbar" class="model-toolbar" :class="{'is-readonly':context.readonly}">
    <div v-if="!state.empty" class="model-search">
      <a-input :value="state.search" allow-clear :placeholder="t('ThingModelEditor.searchPlaceholder')" :aria-label="t('ThingModelEditor.searchPlaceholder')" @update:value="emit('search',$event)"><template #prefix><AIcon type="SearchOutlined" /></template></a-input>
      <span class="model-count" role="status">{{ state.filtering?t('ThingModelEditor.searchCount',{count:state.count,total:state.total}):t('ThingModelEditor.count',{count:state.total}) }}</span>
    </div>
    <div class="model-toolbar-actions">
      <a-button v-if="!state.empty && context.canAdd && !context.readonly" type="text" class="model-add" :aria-label="t(`ThingModelEditor.add.${context.kind}`)" @click="emit('add')"><template #icon><AIcon type="PlusOutlined" /></template><span class="model-add-full">{{ t(`ThingModelEditor.add.${context.kind}`) }}</span><span class="model-add-short">{{ t('ThingModelEditor.addShort') }}</span></a-button>
      <a-dropdown v-if="$slots['import-options'] && !context.readonly" :trigger="['click']">
        <a-button type="text" class="model-import" :aria-label="t('ThingModelEditor.import')" :title="t('ThingModelEditor.import')"><AIcon class="model-import-icon" type="ImportOutlined" /><span class="model-import-label">{{ t('ThingModelEditor.import') }}</span><AIcon type="DownOutlined" /></a-button>
        <template #overlay><a-menu><slot name="import-options" /></a-menu></template>
      </a-dropdown>
      <slot name="toolbar" :is-fullscreen="state.fullscreen" :toggle-fullscreen="()=>emit('fullscreen')" />
      <a-dropdown :trigger="['click']">
        <a-button type="text" :aria-label="t('ThingModelEditor.modelActions')"><template #icon><AIcon type="MoreOutlined" /></template></a-button>
        <template #overlay><a-menu>
          <a-menu-item v-if="context.kind==='properties' && context.canAdd && !context.readonly" @click="emit('addGroup')"><AIcon type="FolderAddOutlined" />{{ t('ThingModelEditor.addGroup') }}</a-menu-item>
          <slot name="more-options" />
          <a-menu-item @click="emit('fullscreen')"><AIcon :type="state.fullscreen?'FullscreenExitOutlined':'FullscreenOutlined'" />{{ t('ThingModelEditor.fullscreen') }}</a-menu-item>
          <a-menu-item @click="showKeyboardHelp"><AIcon type="QuestionCircleOutlined" />{{ t('ThingModelEditor.shortcuts') }}</a-menu-item>
        </a-menu></template>
      </a-dropdown>
      <a-button class="model-fullscreen" type="text" :aria-label="t('ThingModelEditor.fullscreen')" @click="emit('fullscreen')"><template #icon><AIcon :type="state.fullscreen?'FullscreenExitOutlined':'FullscreenOutlined'" /></template></a-button>
      <div v-if="!context.readonly && (!state.empty || state.dirty)" class="model-primary-action"><slot name="primary-action" /></div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { Modal } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { ThingModelContext } from './types'
defineProps<{
  context: ThingModelContext
  state: {search:string;count:number;total:number;filtering:boolean;fullscreen:boolean;empty:boolean;dirty:boolean}
}>()
const emit = defineEmits<{
  (event:'search',value:string):void
  (event:'add'|'addGroup'|'fullscreen'):void
}>()
const { t } = useI18n()
const toolbar = ref<HTMLElement>()
function showKeyboardHelp() {
  Modal.info({title:t('ThingModelEditor.shortcuts'),content:t('ThingModelEditor.keyboardHelp'),
    getContainer:()=>toolbar.value?.ownerDocument.fullscreenElement as HTMLElement || toolbar.value?.ownerDocument.body || document.body})
}
</script>
<style scoped>
.model-toolbar {display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;min-width:0;container:model-toolbar / inline-size}
.model-search {display:flex;align-items:center;gap:8px;flex:1 1 260px;min-width:160px}
.model-search > :first-child {flex:1;min-width:0;max-width:300px}
.model-count {color:var(--ink-2,#595959);white-space:nowrap;font-size:12px}
.model-toolbar-actions {display:flex;align-items:center;gap:4px;flex:none;margin-inline-start:auto}
.model-toolbar :deep(.ant-btn) {height:32px;flex-shrink:0}
.model-toolbar :deep(.ant-btn-icon-only) {width:32px;padding:0}
.model-toolbar-actions > :deep(.ant-btn-text) {padding-inline:8px}
.model-toolbar-actions > :deep(.ant-btn-icon-only) {padding:0}
.model-import :deep(.anticon:last-child) {font-size:10px}
.model-import-icon {display:none;font-size:14px}
.model-primary-action:empty {display:none}
.model-add-short {display:none}
@container thing-model (max-width:640px) {
  .model-search {flex-basis:100%;min-width:0}
  .model-search > :first-child {max-width:none}
  .model-toolbar-actions {justify-content:flex-end;max-width:100%}
  .model-add-full,.model-fullscreen {display:none}
  .model-add-short {display:inline}
  .model-toolbar.is-readonly {flex-wrap:nowrap}
  .is-readonly .model-search {flex-basis:0;min-width:0}
}
@container thing-model (max-width:400px) {.model-import-label {display:none}.model-import-icon {display:inline-block}}
</style>
