<template>
  <section ref="root" class="thing-model-editor" :class="{'is-readonly':!sortable,'is-tag':context.kind==='tags'}" :data-kind="context.kind">
    <div class="model-toolbar">
      <span class="model-count">{{ t('ThingModelEditor.count',{count:rows.length}) }}</span>
      <slot name="toolbar" :is-fullscreen="isFullscreen" :toggle-fullscreen="toggle" />
      <a-button v-if="context.canAdd && !context.readonly" @click="add()"><template #icon><AIcon type="PlusOutlined" /></template>{{ t(`ThingModelEditor.add.${context.kind}`) }}</a-button>
      <a-button v-if="context.kind==='properties' && context.canAdd && !context.readonly" @click="addGroup(t('ThingModelEditor.newGroup'))">{{ t('ThingModelEditor.addGroup') }}</a-button>
      <a-button :aria-label="t('ThingModelEditor.fullscreen')" @click="toggle"><AIcon :type="isFullscreen?'FullscreenExitOutlined':'FullscreenOutlined'" /></a-button>
    </div>
    <a-alert v-if="incoming" type="warning" show-icon :message="t('ThingModelEditor.externalChange')"><template #action><a-button size="small" @click="discard">{{ t('ThingModelEditor.reload') }}</a-button></template></a-alert>
    <div v-if="!rows.length && !groups.length" class="model-empty">
      <AIcon :type="emptyIcon" /><h3>{{ t(`ThingModelEditor.empty.${context.kind}.title`) }}</h3>
      <p>{{ t(`ThingModelEditor.empty.${context.kind}.body`) }}</p><p class="model-empty-note">{{ t(`ThingModelEditor.empty.${context.kind}.note`) }}</p>
      <a-button v-if="context.canAdd && !context.readonly" type="primary" @click="add()">{{ t(`ThingModelEditor.add.${context.kind}`) }}</a-button>
      <p v-else>{{ t('ThingModelEditor.readonlyEmpty') }}</p>
    </div>
    <VueDraggable v-model="groups" :disabled="!sortable" handle=".group-drag" filter=".is-inherited-group" :prevent-on-filter="false" :animation="160" @start="close" @end="syncGroups">
      <section v-for="group in groups" :key="group.id" class="model-group" :class="{'is-inherited-group':group.inherited}">
        <header v-if="grouped" class="model-group-header">
          <button v-if="sortable" class="group-drag" :disabled="group.inherited" :aria-label="t('ThingModelEditor.dragGroup')"><AIcon type="HolderOutlined" /></button>
          <a-button type="text" size="small" :aria-expanded="expanded.includes(group.id)" @click="toggleGroup(group.id)"><AIcon :type="expanded.includes(group.id)?'DownOutlined':'RightOutlined'" /></a-button>
          <I18nTextEditable v-if="!group.implicit" :value="group.name" :i18n-messages="group.messages" field="groupName" :label="t('ThingModelEditor.groupName')" :i18n-max-length="64" :disabled="context.readonly || group.inherited || !(group.items.length?group.items.every(canEdit):context.canAdd)" @change="renameGroup(group,$event.value,$event.i18nMessages)" />
          <span v-else>{{ t('ThingModelEditor.ungrouped') }}</span><span class="model-group-count">{{ group.items.length }}</span>
          <a-button v-if="context.canAdd && !context.readonly" class="group-add" type="text" size="small" :aria-label="t(`ThingModelEditor.add.${context.kind}`)" @click="add(group.id)"><AIcon type="PlusOutlined" /><span>{{ t(`ThingModelEditor.add.${context.kind}`) }}</span></a-button>
          <a-button v-if="!context.readonly && !group.inherited && !group.implicit && group.items.every(canEdit)" type="text" size="small" :aria-label="t('ThingModelEditor.removeGroup')" @click="confirmRemoveGroup(group)"><AIcon type="DeleteOutlined" /></a-button>
        </header>
        <div v-show="!grouped || expanded.includes(group.id)">
          <div class="model-column-head" aria-hidden="true"><span v-if="sortable"></span><span>{{ t('Base.columns.448718-18') }}</span><span class="model-identifier-column">{{ t('Base.columns.448718-14') }}</span><span>{{ t(context.kind==='functions'?'Base.columns.448718-27':context.kind==='events'?'Base.columns.448718-28':'Base.columns.448718-20') }}</span><span v-if="context.kind!=='tags'" class="model-access-column">{{ t(context.kind==='functions'?'Base.columns.448718-26':context.kind==='events'?'Base.columns.448718-31':'ThingModelEditor.readwrite') }}</span><span class="model-description-column">{{ t('Base.columns.448718-29') }}</span><span>{{ t('ThingModelEditor.configure') }}</span></div>
          <VueDraggable v-model="group.items" class="model-rows" :group="{name:dragScope}" handle=".row-drag" filter=".is-locked" :prevent-on-filter="false" :disabled="!sortable" :animation="160" @start="close" @end="syncGroups">
            <ThingModelRow v-for="item in group.items" :key="keyFor(item)" :state="rowState(item)" :context="context" @open="open(item,$event)" @close="close" @star="star(item)" @copy="copy(item)" @remove="confirmRemove(item)" @move="moveByKeyboard(item,$event)">
              <template #type><slot name="type" :record="item" :index="rows.indexOf(item)" :editable="canEdit(item)" :editing="editing(item)" :open="()=>open(item,'type')"><ModelItemControls field="type" :record="item" :index="rows.indexOf(item)" :context="context" :editable="canEdit(item)" :editing="{...editing(item),active:editing(item).active && width>740}" @open="open(item,'type')" /></slot></template>
              <template #source><slot name="source" :record="item" :index="rows.indexOf(item)" :editable="canEdit(item)" :editing="editing(item)" :open="()=>open(item,'source')"><div class="model-source-control"><ModelItemControls field="source" :record="item" :index="rows.indexOf(item)" :context="context" :editable="canEdit(item)" :editing="{...editing(item),active:editing(item).active && width>740}" @open="open(item,'source')" /><slot v-if="editing(item).active" name="source-settings" :record="item" /></div></slot></template>
              <template #actions><slot name="actions" :record="item" /></template>
              <slot :record="item" :index="rows.indexOf(item)" :editable="canEdit(item)" :editing="editing(item)" :register="(validate:()=>Promise<unknown>)=>register(keyFor(item),validate)"><ModelItemFields :record="item" :index="rows.indexOf(item)" :context="context" :editable="canEdit(item)" :editing="editing(item)" :register="(validate:()=>Promise<unknown>)=>register(keyFor(item),validate)"><template #source-settings><slot name="source-settings" :record="item" /></template></ModelItemFields></slot>
            </ThingModelRow>
          </VueDraggable>
          <div v-if="!group.items.length" class="model-drop">{{ t('ThingModelEditor.drop') }}</div>
        </div>
      </section>
    </VueDraggable>
  </section>
</template>
<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Modal } from 'ant-design-vue'
import { VueDraggable } from 'vue-draggable-plus'
import { I18nTextEditable } from '@jetlinks-web-core/components/I18n'
import ThingModelRow from './ThingModelRow.vue'
import ModelItemControls from './ModelItemControls.vue'
import ModelItemFields from './ModelItemFields.vue'
import { useThingModelEditor } from './useThingModelEditor'
import type { ThingModelColumn, ThingModelContext, ThingModelItem, ThingModelGroup } from './types'
const props = defineProps<{ dataSource: ThingModelItem[]; columns: ThingModelColumn[]; context: ThingModelContext }>()
const emit = defineEmits<{ (event: 'update:dataSource', value: ThingModelItem[]): void; (event: 'change'): void }>()
const { t } = useI18n(),
  dragScope = `thing-model-${useId()}`
const editor = useThingModelEditor(props, {
  update: (value) => emit('update:dataSource', value),
  change: () => emit('change'),
})
const {
  root,
  width,
  groups,
  rows,
  active,
  activeFocus,
  editRequest,
  expanded,
  visited,
  errors,
  incoming,
  grouped,
  sortable,
  isFullscreen,
  toggle,
  keyFor,
  canEdit,
  open,
  close,
  add,
  remove,
  copy,
  star,
  syncGroups,
  addGroup,
  renameGroup,
  removeGroup,
  moveByKeyboard,
  register,
  validate,
  accept,
  discard,
} = editor
const emptyIcon = computed(
  () =>
    ({
      properties: 'DashboardOutlined',
      functions: 'ThunderboltOutlined',
      events: 'BellOutlined',
      tags: 'TagsOutlined',
    }[props.context.kind])
)
function toggleGroup(id: string) {
  expanded.value = expanded.value.includes(id)
    ? expanded.value.filter((value) => value !== id)
    : [...expanded.value, id]
}
function rowState(item: ThingModelItem) {
  const index = rows.value.indexOf(item),
    key = keyFor(item)
  return {
    key,
    item,
    active: active.value === key,
    focus: activeFocus.value,
    request: editRequest.value,
    dirty: editor.dirty.value,
    visited: visited.value.has(key),
    editable: canEdit(item),
    sortable: sortable.value,
    error: Object.entries(errors.value)
      .filter(([name]) => name.startsWith(`${index}-`))
      .map(([, value]) => value)
      .filter(Boolean)
      .join('；'),
  }
}
function editing(item:ThingModelItem){return {active:active.value===keyFor(item),focus:activeFocus.value,request:editRequest.value}}
function confirmRemove(item: ThingModelItem) {
  Modal.confirm({
    title: t('ThingModelEditor.removeConfirm', { name: item.name || item.id || t('ThingModelEditor.newItem') }),
    onOk: () => remove(item),
  })
}
function confirmRemoveGroup(group: ThingModelGroup) {
  Modal.confirm({
    title: t('ThingModelEditor.removeGroupConfirm', { name: group.name, count: group.items.length }),
    onOk: () => removeGroup(group),
  })
}
defineExpose({ validate, accept, discard, replace: editor.replace, dirty: editor.dirty })
</script>
<style scoped>
.thing-model-editor { --model-columns:24px minmax(160px,260px) minmax(110px,160px) minmax(170px,1fr) minmax(160px,1fr) minmax(100px,1fr) auto; --model-content-start:2; container:thing-model / inline-size; min-width:0; background:var(--jet-theme-bg-container,#fff); }
.thing-model-editor.is-readonly { --model-columns:minmax(160px,260px) minmax(110px,160px) minmax(170px,1fr) minmax(160px,1fr) minmax(100px,1fr) auto; --model-content-start:1; }
.thing-model-editor.is-tag {--model-columns:24px minmax(160px,260px) minmax(110px,160px) minmax(170px,1fr) minmax(100px,1fr) auto}
.thing-model-editor.is-tag.is-readonly {--model-columns:minmax(160px,260px) minmax(110px,160px) minmax(170px,1fr) minmax(100px,1fr) auto}
.model-column-head { display:grid;grid-template-columns:var(--model-columns);gap:16px;padding:8px 16px;color:var(--ink-3,#8c8c8c);font-size:12px;border-bottom:1px solid var(--line,#e8e8e8); }
.thing-model-editor:fullscreen { padding:24px; overflow:auto; }
.model-toolbar { display:flex; align-items:center; flex-wrap:wrap; gap:8px; padding:0 0 16px; }
.model-count { margin-inline-end:auto; color:var(--ink-2,#595959); }
.model-group { min-width:0; }
.model-group-header { display:flex; align-items:center; gap:8px; min-height:44px; padding:8px 12px; background:var(--jet-theme-bg-layout,#fafafa); border-bottom:1px solid var(--line,#e8e8e8); }
.model-group-count { margin-inline-end:auto; color:var(--ink-3,#8c8c8c); }
.group-drag { width:24px; border:0; background:none; color:var(--ink-3,#8c8c8c); cursor:grab; touch-action:none; }
.group-drag:disabled { visibility:hidden; }
.model-rows { min-height:12px; }
.model-source-control {display:flex;align-items:center;gap:8px;min-width:0}.model-source-control > :first-child {flex:1;min-width:0}
.model-drop { padding:16px; color:var(--ink-3,#8c8c8c); text-align:center; }
.model-empty { padding:48px 16px; text-align:center; max-width:600px; margin:auto; }
.model-empty > :first-child { font-size:28px; color:var(--jet-theme-primary,#1677ff); }
.model-empty h3 { margin:16px 0 8px; }
.model-empty p { line-height:1.8; }
.model-empty-note { color:var(--ink-3,#8c8c8c); }
@container thing-model (max-width:1100px) { .model-group { --model-columns:24px minmax(150px,240px) minmax(170px,1fr) minmax(150px,1fr) auto; } .is-readonly .model-group { --model-columns:minmax(150px,240px) minmax(170px,1fr) minmax(150px,1fr) auto; } .model-identifier-column,.model-description-column {display:none} }
@container thing-model (max-width:740px) { .model-group { --model-columns:24px minmax(0,1fr) minmax(100px,1fr) auto; } .is-readonly .model-group { --model-columns:minmax(0,1fr) minmax(100px,1fr) auto; } .model-access-column {display:none} .model-group-header { gap:4px; flex-wrap:nowrap; } .model-group-header > :deep(.i18n-text-editable) { flex:0 1 auto; min-width:0; } .group-add > span:last-child { display:none; } }
@container thing-model (max-width:480px) { .model-column-head {display:none} .model-group {--model-columns:24px minmax(0,1fr) auto} .is-readonly .model-group {--model-columns:minmax(0,1fr) auto} }
@container thing-model (min-width:741px) and (max-width:1100px) {.is-tag .model-group {--model-columns:24px minmax(150px,240px) minmax(170px,1fr) auto}.is-readonly.is-tag .model-group {--model-columns:minmax(150px,240px) minmax(170px,1fr) auto}}
</style>
