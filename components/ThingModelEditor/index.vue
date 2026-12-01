<template>
  <ConfigProvider component-size="middle">
  <section ref="root" class="thing-model-editor" :class="{'is-readonly':!sortable,'is-tag':context.kind==='tags','is-dragging-items':dragging==='item','is-dragging-groups':dragging==='group'}" :data-kind="context.kind" @keydown="onKeydown">
    <div class="model-toolbar">
      <div class="model-search">
        <a-input v-model:value="search" allow-clear :placeholder="t('ThingModelEditor.searchPlaceholder')" :aria-label="t('ThingModelEditor.searchPlaceholder')"><template #prefix><AIcon type="SearchOutlined" /></template></a-input>
        <span class="model-count" role="status">{{ filtering?t('ThingModelEditor.searchCount',{count:matchedRows.size,total:rows.length}):t('ThingModelEditor.count',{count:rows.length}) }}</span>
      </div>
      <slot name="toolbar" :is-fullscreen="isFullscreen" :toggle-fullscreen="toggle" />
      <a-button v-if="context.canAdd && !context.readonly" @click="add()"><template #icon><AIcon type="PlusOutlined" /></template>{{ t(`ThingModelEditor.add.${context.kind}`) }}</a-button>
      <a-button v-if="context.kind==='properties' && context.canAdd && !context.readonly" @click="addGroup(t('ThingModelEditor.newGroup'))">{{ t('ThingModelEditor.addGroup') }}</a-button>
      <a-tooltip :title="t('ThingModelEditor.keyboardHelp')"><a-button type="text" :aria-label="t('ThingModelEditor.keyboardHelp')"><template #icon><AIcon type="QuestionCircleOutlined" /></template></a-button></a-tooltip>
      <a-button :aria-label="t('ThingModelEditor.fullscreen')" @click="toggle"><template #icon><AIcon :type="isFullscreen?'FullscreenExitOutlined':'FullscreenOutlined'" /></template></a-button>
    </div>
    <a-alert v-if="incoming" type="warning" show-icon :message="t('ThingModelEditor.externalChange')"><template #action><a-button size="small" @click="discard">{{ t('ThingModelEditor.reload') }}</a-button></template></a-alert>
    <div v-if="!rows.length && !groups.length" class="model-empty">
      <AIcon :type="emptyIcon" /><h3>{{ t(`ThingModelEditor.empty.${context.kind}.title`) }}</h3>
      <p>{{ t(`ThingModelEditor.empty.${context.kind}.body`) }}</p><p class="model-empty-note">{{ t(`ThingModelEditor.empty.${context.kind}.note`) }}</p>
      <a-button v-if="context.canAdd && !context.readonly" type="primary" @click="add()">{{ t(`ThingModelEditor.add.${context.kind}`) }}</a-button>
      <p v-else>{{ t('ThingModelEditor.readonlyEmpty') }}</p>
    </div>
    <div v-if="rows.length || groups.length" class="model-list">
    <VueDraggable v-model="groups" :disabled="!sortable || filtering" draggable=".model-group" handle=".group-drag" filter=".is-inherited-group" ghost-class="model-group-ghost" chosen-class="model-group-chosen" :prevent-on-filter="false" :animation="160" @start="startGroupDrag" @end="finishDrag">
      <section v-for="group in groups" v-show="!filtering || group.items.some(item=>matchedRows.has(item))" :key="group.id" class="model-group" :class="{'is-inherited-group':group.inherited}">
        <header v-if="grouped" class="model-group-header">
          <a-button type="text" :aria-expanded="expanded.includes(group.id)" @click="toggleGroup(group.id)"><template #icon><AIcon :type="expanded.includes(group.id)?'DownOutlined':'RightOutlined'" /></template></a-button>
          <I18nTextEditable v-if="!group.implicit" :value="group.name" :i18n-messages="group.messages" field="groupName" :text-style="{fontWeight:600}" :label="t('ThingModelEditor.groupName')" :i18n-max-length="64" :disabled="context.readonly || group.inherited || !(group.items.length?group.items.every(canEdit):context.canAdd)" @change="renameGroup(group,$event.value,$event.i18nMessages)" />
          <span v-else class="model-group-name">{{ t('ThingModelEditor.ungrouped') }}</span><span class="model-group-count">{{ t('ThingModelEditor.count',{count:group.items.length}) }}</span>
          <button v-if="sortable" class="group-drag group-secondary" :disabled="group.inherited || filtering" :aria-label="t('ThingModelEditor.dragGroup')" @keydown="!filtering && moveGroupByKeyboard(group,$event)"><AIcon type="HolderOutlined" /></button>
          <a-button v-if="context.canAdd && !context.readonly" class="group-add group-action" type="text" :aria-label="t(`ThingModelEditor.add.${context.kind}`)" @click="add(group.id)"><template #icon><AIcon type="PlusOutlined" /></template><span>{{ t(`ThingModelEditor.add.${context.kind}`) }}</span></a-button>
          <a-button v-if="!context.readonly && !group.inherited && !group.implicit && group.items.every(canEdit)" class="group-action group-secondary" type="text" :aria-label="t('ThingModelEditor.removeGroup')" @click="confirmRemoveGroup(group)"><template #icon><AIcon type="DeleteOutlined" /></template></a-button>
        </header>
        <div v-show="!grouped || expanded.includes(group.id) || filtering">
          <VueDraggable v-model="group.items" class="model-rows" :class="{'is-empty':!group.items.length}" :group="{name:dragScope}" draggable=".model-row-shell" handle=".row-drag" filter=".is-locked" ghost-class="model-drag-ghost" chosen-class="model-drag-chosen" drag-class="model-drag-moving" :prevent-on-filter="false" :disabled="!sortable || filtering" :animation="160" @start="startDrag" @end="finishDrag">
            <div v-for="item in group.items" :key="keyFor(item)" v-row-viewport="keyFor(item)" v-show="!filtering || matchedRows.has(item)" v-memo="[item,indexFor(item),context,shouldMount(item),active===keyFor(item),active===keyFor(item) && editRequest,active===keyFor(item) && editor.dirty.value,visited.has(keyFor(item)),canEdit(item),isExisting(item),sortable,filtering,matchedRows.has(item),rowErrors.get(indexFor(item))]" class="model-row-shell" :class="{'is-locked':!canEdit(item),'is-editing':active===keyFor(item)}" :data-model-key="keyFor(item)" @focusin="focusRow(item)">
            <ThingModelRow v-if="shouldMount(item)" :state="rowState(item)" :context="context" @open="open(item,$event)" @close="close" @star="star(item)" @copy="copy(item)" @remove="confirmRemove(item)" @move="!filtering && moveByKeyboard(item,$event)">
              <template #type><slot name="type" :record="item" :index="indexFor(item)" :editable="canEdit(item)" :editing="editing(item)" :open="()=>open(item,'type')"><ModelItemControls field="type" :record="item" :index="indexFor(item)" :context="context" :editable="canEdit(item)" :editing="editing(item)" @open="open(item,'type')" /></slot></template>
              <template #source><slot name="source" :record="item" :index="indexFor(item)" :editable="canEdit(item)" :editing="editing(item)" :open="()=>open(item,'source')"><div class="model-source-control"><ModelItemControls field="source" :record="item" :index="indexFor(item)" :context="context" :editable="canEdit(item)" :editing="editing(item)" @open="open(item,'source')" /><slot v-if="editing(item).active" name="source-settings" :record="item" /></div></slot></template>
              <template #actions><slot name="actions" :record="item" /></template>
              <slot :record="item" :index="indexFor(item)" :editable="canEdit(item)" :editing="editing(item)" :register="(validate:()=>Promise<unknown>)=>register(keyFor(item),validate)"><ModelItemFields :record="item" :index="indexFor(item)" :context="context" :editable="canEdit(item)" :editing="editing(item)" :register="(validate:()=>Promise<unknown>)=>register(keyFor(item),validate)"><template #source-settings><slot name="source-settings" :record="item" /></template></ModelItemFields></slot>
            </ThingModelRow>
            </div>
            <div v-if="!group.items.length && !filtering" class="model-drop">{{ t('ThingModelEditor.drop') }}</div>
          </VueDraggable>
        </div>
      </section>
    </VueDraggable>
    <div v-if="filtering && !matchedRows.size" class="model-no-results"><p>{{ t('ThingModelEditor.noResults') }}</p><a-button @click="search=''">{{ t('ThingModelEditor.clearSearch') }}</a-button></div>
    </div>
  </section>
  </ConfigProvider>
</template>
<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { refDebounced } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { Modal, ConfigProvider } from 'ant-design-vue'
import { VueDraggable } from 'vue-draggable-plus'
import { I18nTextEditable } from '@jetlinks-web-core/components/I18n'
import ThingModelRow from './ThingModelRow.vue'
import ModelItemControls from './ModelItemControls.vue'
import ModelItemFields from './ModelItemFields.vue'
import { useThingModelEditor } from './useThingModelEditor'
import { matchesModelSearch } from './model'
import { useModelRowViewport } from './useModelRowViewport'
import type { ThingModelColumn, ThingModelContext, ThingModelItem, ThingModelGroup } from './types'
const props = defineProps<{ dataSource: ThingModelItem[]; columns: ThingModelColumn[]; context: ThingModelContext }>()
const emit = defineEmits<{ (event: 'update:dataSource', value: ThingModelItem[]): void; (event: 'change' | 'save'): void }>()
const { t } = useI18n(),
  dragScope = `thing-model-${useId()}`
const dragging = ref<'item'|'group'|''>('')
const editor = useThingModelEditor(props, {
  update: (value) => emit('update:dataSource', value),
  change: () => emit('change'),
  save: () => emit('save'),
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
  isExisting,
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
  moveGroupByKeyboard,
  onKeydown,
  register,
  validate,
  accept,
  discard,
} = editor
const indexByRow = computed(() => new Map(rows.value.map((item, index) => [item, index])))
const indexFor = (item: ThingModelItem) => indexByRow.value.get(item)!
const rowErrors = computed(() => {
  const result = new Map<number, string[]>()
  for (const [name, message] of Object.entries(errors.value)) {
    const index = Number(name.split('-')[0])
    if (message) result.set(index, [...(result.get(index) || []), message])
  }
  return result
})
const { rowViewport: vRowViewport, isVisible, resetHeights } = useModelRowViewport(
  computed(() => rows.value.length > 100),
  () => `${props.context.target}:${props.context.scope}:${props.context.kind}`
)
watch(width, resetHeights)
// shortcut: keep visited editors mounted for local drafts; virtualize them once those drafts have an external owner.
const shouldMount = (item: ThingModelItem) => isVisible(keyFor(item)) || visited.value.has(keyFor(item))
const search = ref('')
const debouncedSearch = refDebounced(search, 250)
const query = computed(() => search.value ? debouncedSearch.value.trim() : '')
const filtering = computed(() => !!query.value)
const matchedRows = computed(() => new Set(rows.value.filter(item => matchesModelSearch(item, query.value))))
watch(query, () => {
  if (active.value && !rows.value.some(item => keyFor(item) === active.value && matchedRows.value.has(item))) close()
})
watch(() => [props.context.scope, props.context.kind], () => { search.value = '' })
watch(active, key => {
  if (key && rows.value.some(item => keyFor(item) === key && !matchedRows.value.has(item))) search.value = ''
})
const emptyIcon = computed(
  () =>
    ({
      properties: 'DashboardOutlined',
      functions: 'ThunderboltOutlined',
      events: 'BellOutlined',
      tags: 'TagsOutlined',
    }[props.context.kind])
)
function startDrag(event: {item: HTMLElement}) {
  dragging.value = 'item'
  close()
  const key = event.item.dataset.modelKey
  if (key) visited.value.add(key)
}
function startGroupDrag() { dragging.value = 'group'; close() }
function finishDrag() { syncGroups(); dragging.value = '' }
function focusRow(item: ThingModelItem) {
  const key = keyFor(item)
  visited.value.add(key)
  if (active.value && active.value !== key) close()
}
function toggleGroup(id: string) {
  expanded.value = expanded.value.includes(id)
    ? expanded.value.filter((value) => value !== id)
    : [...expanded.value, id]
}
function rowState(item: ThingModelItem) {
  const index = indexFor(item),
    key = keyFor(item)
  return {
    key,
    item,
    active: active.value === key,
    focus: active.value === key ? activeFocus.value : 'name' as const,
    request: active.value === key ? editRequest.value : 0,
    dirty: active.value === key && editor.dirty.value,
    existing: isExisting(item),
    visited: visited.value.has(key),
    editable: canEdit(item),
    sortable: sortable.value,
    filtering: filtering.value,
    error: rowErrors.value.get(index)?.join('；') || '',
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
.thing-model-editor {--model-details-inset:12px;container:thing-model / inline-size;min-width:0;background:var(--jet-theme-bg-container,#fff)}
.thing-model-editor:fullscreen { padding:24px; overflow:auto; }
.model-toolbar :deep(.ant-btn),.model-group-header :deep(.ant-btn) {height:32px;flex-shrink:0}
.model-group-header :deep(.ant-btn-icon-only),.model-toolbar > :deep(.ant-btn-icon-only) {width:32px;padding:0}
.model-toolbar { display:flex; align-items:center; flex-wrap:wrap; gap:8px; padding:0 0 12px; }
.model-search {display:flex;align-items:center;gap:12px;min-width:0;margin-inline-end:auto}
.model-search > :first-child {width:260px;max-width:100%}
.model-count {color:var(--ink-2,#595959);white-space:nowrap;font-size:13px}
.model-list {min-width:0}
.model-no-results {padding:32px 16px;text-align:center;color:var(--ink-3,#8c8c8c)}
.model-group { min-width:0; }
.model-group + .model-group {margin-top:12px}
.model-group-header { display:flex; align-items:center; gap:8px; min-height:40px; padding:4px 12px; background:var(--jet-theme-bg-layout,#fafafa); border:1px solid var(--line,#e8e8e8);border-radius:var(--r-2,6px); }
.model-group-name {font-weight:600}
.model-group-count { margin-inline-end:auto; color:var(--ink-2,#595959); font-size:12px; white-space:nowrap; }
.group-drag { flex:none; width:32px; height:32px; padding:0; border:0; background:none; color:var(--ink-3,#8c8c8c); cursor:grab; touch-action:none; }
.group-action {flex:none}
.group-add {padding-inline:8px}
.group-drag:disabled { visibility:hidden; }
@media (hover:hover) and (pointer:fine) {
  .model-group-header .group-secondary:not(:disabled) {opacity:0}
  .model-group-header:hover .group-secondary,.model-group-header:focus-within .group-secondary {opacity:1}
}
.model-rows {display:grid;grid-template-columns:minmax(0,1fr);align-items:start;gap:12px;min-height:8px;padding-block:12px}
@container thing-model (min-width:840px) {.model-rows {grid-template-columns:repeat(2,minmax(0,1fr))}}
@container thing-model (min-width:1280px) {.model-rows {grid-template-columns:repeat(3,minmax(0,1fr))}}
.model-row-shell {position:relative;min-width:0}
.model-row-shell.is-editing {height:var(--model-row-height,136px);z-index:10}
.model-row-shell:empty {height:var(--model-row-height,136px);border:1px solid var(--line,#e8e8e8);border-radius:var(--r-2,6px)}
.model-drag-chosen {outline:1px solid var(--jet-theme-primary,#1677ff);outline-offset:2px;border-radius:var(--r-2,6px)}
.model-drag-ghost {outline:2px dashed var(--jet-theme-primary,#1677ff);outline-offset:-2px;border-radius:var(--r-2,6px);background:var(--accent-soft,#e6f4ff)}
.model-drag-ghost > :deep(.model-item) {opacity:.22}
.model-drag-moving {cursor:grabbing;box-shadow:var(--shadow-2,0 4px 16px rgb(0 0 0 / 12%))}
.is-dragging-items .model-rows {outline:1px dashed var(--line-strong,#bfbfbf);outline-offset:-1px;border-radius:var(--r-2,6px)}
.is-dragging-items .model-rows:has(.model-drag-ghost) {outline-color:var(--jet-theme-primary,#1677ff);background:var(--accent-soft,#e6f4ff)}
.model-rows.is-empty {align-items:center;min-height:36px;padding-block:0}
.is-dragging-items .model-rows.is-empty {min-height:132px}
.model-rows:has(.model-drag-ghost) > .model-drop {display:none}
.model-group-ghost {outline:2px dashed var(--jet-theme-primary,#1677ff);outline-offset:2px;border-radius:var(--r-2,6px)}
.model-group-ghost > * {opacity:.22}
.model-group-chosen > .model-group-header {background:var(--accent-soft,#e6f4ff)}

.model-source-control {display:flex;align-items:center;gap:8px;min-width:0}.model-source-control > :first-child {flex:1;min-width:0}
.model-drop {grid-column:1 / -1;padding:8px 12px;color:var(--ink-3,#8c8c8c);text-align:center;font-size:12px}
.model-empty { padding:48px 16px; text-align:center; max-width:600px; margin:auto; }
.model-empty > :first-child { font-size:28px; color:var(--jet-theme-primary,#1677ff); }
.model-empty h3 { margin:16px 0 8px; }
.model-empty p { line-height:1.8; }
.model-empty-note { color:var(--ink-3,#8c8c8c); }

@container thing-model (max-width:640px) {.model-group-header {gap:4px}.model-group-header > :deep(.i18n-text-editable) {min-width:0}.group-add > span:last-child {display:none}.model-search {flex-basis:100%}.model-search > :first-child {flex:1;width:auto}}


</style>
