<template>
  <ConfigProvider component-size="middle" :get-popup-container="popupContainer" :theme="{components:{Collapse:{colorFillAlter:'var(--jet-theme-bg-layout,#fafafa)',paddingSM:4,padding:8,lineHeight:2,borderRadiusLG:4}}}">
  <section ref="root" class="thing-model-editor" :class="{'is-readonly':!sortable,'is-tag':context.kind==='tags','is-dragging-items':dragging==='item','is-dragging-groups':dragging==='group'}" :data-kind="context.kind" @keydown="onKeydown">
    <ThingModelToolbar :context="context" :state="{search,count:matchedRows.size,total:rows.length,filtering,fullscreen:isFullscreen,empty:!rows.length&&!groups.length,dirty:editor.dirty.value}" @search="search=$event" @add="add()" @add-group="createGroup" @fullscreen="toggle">
      <template v-if="$slots.toolbar" #toolbar="slotProps"><slot name="toolbar" v-bind="slotProps" /></template>
      <template v-if="$slots['primary-action']" #primary-action><slot name="primary-action" /></template>
      <template v-if="$slots['import-options']" #import-options><slot name="import-options" /></template>
      <template v-if="$slots['more-options']" #more-options><slot name="more-options" /></template>
    </ThingModelToolbar>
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
        <ThingModelGroup :group="group" :context="context" :state="{grouped,expanded:expanded.includes(group.id),filtering,sortable,editable:group.items.length?group.items.every(canEdit):context.canAdd,editRequest:!filtering&&editGroupId===group.id?groupEditRequest:0}" @toggle="toggleGroup(group.id)" @rename="(name,messages)=>renameGroup(group,name,messages)" @add="add(group.id)" @remove="confirmRemoveGroup(group)" @move="moveGroupByKeyboard(group,$event)">
          <VueDraggable v-model="group.items" class="model-rows" :class="{'is-empty':!group.items.length}" :group="{name:dragScope}" draggable=".model-row-shell" handle=".row-drag" filter=".is-locked" ghost-class="model-drag-ghost" chosen-class="model-drag-chosen" drag-class="model-drag-moving" :prevent-on-filter="false" :disabled="!sortable || filtering" :animation="160" @start="startDrag" @end="finishDrag">
            <div v-for="item in group.items" :key="keyFor(item)" v-row-viewport="keyFor(item)" v-show="!filtering || matchedRows.has(item)" v-memo="[item,indexFor(item),context,shouldMount(item),active===keyFor(item),active===keyFor(item) && activeFocus,active===keyFor(item) && editRequest,active===keyFor(item) && editor.dirty.value,visited.has(keyFor(item)),canEdit(item),isExisting(item),sortable,filtering,matchedRows.has(item),rowErrors.get(indexFor(item))]" class="model-row-shell" :class="{'is-locked':!canEdit(item),'is-editing':active===keyFor(item) && !(context.kind==='functions'&&(isFunctionFragmentFocus(activeFocus)||activeFocus==='source'))}" :data-model-key="keyFor(item)" @focusin="focusRow(item)">
            <ThingModelRow v-if="shouldMount(item)" :state="rowState(item)" :context="context" @open="open(item,$event)" @keydown="onKeydown" @close="close" @star="star(item)" @copy="copy(item)" @remove="confirmRemove(item)" @move="!filtering && moveByKeyboard(item,$event)">
              <template #type="{active}"><slot name="type" :record="item" :index="indexFor(item)" :editable="canEdit(item)" :editing="controlEditing(item,active)" :open="()=>open(item,'type')"><ModelItemControls field="type" :record="item" :index="indexFor(item)" :context="context" :editable="canEdit(item)" :editing="controlEditing(item,active)" @open="open(item,'type')" /></slot></template>
              <template #source="{expanded,active}"><slot name="source" :record="item" :index="indexFor(item)" :editable="canEdit(item)" :editing="sourceEditing(item,expanded,active)" :open="()=>open(item,'source')"><div class="model-source-control"><ModelItemControls field="source" :record="item" :index="indexFor(item)" :context="context" :editable="canEdit(item)" :editing="sourceEditing(item,expanded,active)" @open="open(item,'source')" /></div></slot></template>
              <template #actions><slot name="actions" :record="item" /></template>
              <template #extension-settings="{actionsTarget,identifierEditing}"><slot name="extension-settings" :record="item" :editable="canEdit(item)" :actions-target="actionsTarget" :identifier-editing="identifierEditing" /></template>
              <slot :record="item" :index="indexFor(item)" :editable="canEdit(item)" :editing="editing(item)" :register="(validate:()=>Promise<unknown>)=>register(keyFor(item),validate)"><ModelItemFields :record="item" :index="indexFor(item)" :context="context" :editable="canEdit(item)" :editing="editing(item)" :register="(validate:()=>Promise<unknown>)=>register(keyFor(item),validate)" @focus="activeFocus=$event"><template #source-settings><slot name="source-settings" :record="item" /></template></ModelItemFields></slot>
            </ThingModelRow>
            </div>
            <div v-if="!group.items.length && !filtering" class="model-drop">{{ t('ThingModelEditor.drop') }}</div>
          </VueDraggable>
        </ThingModelGroup>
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
import ThingModelGroup from './ThingModelGroup.vue'
import ThingModelRow from './ThingModelRow.vue'
import ThingModelToolbar from './ThingModelToolbar.vue'
import ModelItemControls from './ModelItemControls.vue'
import ModelItemFields from './ModelItemFields.vue'
import { useThingModelEditor } from './useThingModelEditor'
import { matchesModelSearch,isFunctionFragmentFocus } from './model'
import { useModelRowViewport } from './useModelRowViewport'
import type { ThingModelColumn, ThingModelContext, ThingModelItem, ThingModelGroup as ModelGroup } from './types'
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
const editGroupId=ref<string>(),groupEditRequest=ref(0)
function createGroup(){close();search.value='';const group=addGroup(t('ThingModelEditor.newGroup'));if(group){editGroupId.value=group.id;groupEditRequest.value++}}
function popupContainer(trigger?: HTMLElement) {
  const document = trigger?.ownerDocument || root.value?.ownerDocument
  return (document?.fullscreenElement || document?.body || window.document.body) as HTMLElement
}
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
function controlEditing(item:ThingModelItem,activeSurface=true){const state=editing(item);return {...state,active:state.active&&activeSurface}}
function sourceEditing(item:ThingModelItem,expanded=false,activeSurface=true){const state=controlEditing(item,activeSurface);return props.context.kind==='functions'?{...state,active:state.active&&(expanded||state.focus==='source')}:state}
function confirmRemove(item: ThingModelItem) {
  Modal.confirm({
    title: t('ThingModelEditor.removeConfirm', { name: item.name || item.id || t('ThingModelEditor.newItem') }),
    okText:t('Save.index.912481-0'),cancelText:t('Save.index.912481-1'),okButtonProps:{danger:true},
    onOk: () => remove(item),
  })
}
function confirmRemoveGroup(group: ModelGroup) {
  Modal.confirm({
    title: t('ThingModelEditor.removeGroupConfirm', { name: group.name, count: group.items.length }),
    okText:t('Save.index.912481-0'),cancelText:t('Save.index.912481-1'),okButtonProps:{danger:true},
    onOk: () => removeGroup(group),
  })
}
defineExpose({ validate, accept, discard, replace: editor.replace, dirty: editor.dirty })
</script>
<style scoped>
.thing-model-editor {--model-details-inset:12px;container:thing-model / inline-size;min-width:0;background:var(--jet-theme-bg-container,#fff)}
.thing-model-editor:fullscreen { padding:24px; overflow:auto; }
.model-list {min-width:0}
.model-no-results {padding:32px 16px;text-align:center;color:var(--ink-3,#8c8c8c)}
.model-group { min-width:0; }
.model-group + .model-group {margin-top:4px}
.model-rows {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));align-items:stretch;gap:8px;min-height:8px}
.model-row-shell {position:relative;min-width:0}
.model-row-shell > :deep(.model-item:not(.is-active)) {height:100%}
.model-row-shell.is-editing {z-index:10}
.model-row-shell:empty {height:var(--model-row-height,136px);border:1px solid var(--line,#e8e8e8);border-radius:var(--r-2,6px)}
.model-drag-ghost {outline:2px dashed var(--jet-theme-primary,#1677ff);outline-offset:-2px;border-radius:var(--r-2,6px);background:var(--accent-soft,#e6f4ff)}
.model-drag-ghost > :deep(.model-item) {visibility:hidden}
.model-drag-moving {cursor:grabbing;box-shadow:var(--shadow-2,0 4px 16px rgb(0 0 0 / 12%))}
.is-dragging-items .model-group:has(.model-drag-ghost) :deep(.ant-collapse-header) {background:var(--accent-soft,#e6f4ff)}
.model-rows.is-empty {align-items:center;min-height:36px;padding-block:0}
.is-dragging-items .model-rows.is-empty {min-height:132px;background:var(--jet-theme-bg-layout,#fafafa);border-radius:var(--r-2,6px)}
.model-rows:has(.model-drag-ghost) > .model-drop {display:none}
.model-group-ghost {outline:2px dashed var(--jet-theme-primary,#1677ff);outline-offset:2px;border-radius:var(--r-2,6px)}
.model-group-ghost > * {opacity:.22}
.model-group-chosen :deep(.ant-collapse-header) {background:var(--accent-soft,#e6f4ff)}

.model-source-control {display:flex;align-items:center;gap:8px;min-width:0}.model-source-control > :first-child {flex:1;min-width:0}
.model-drop {grid-column:1 / -1;padding:8px 12px;color:var(--ink-3,#8c8c8c);text-align:center;font-size:12px}
.model-empty { padding:48px 16px; text-align:center; max-width:600px; margin:auto; }
.model-empty > :first-child { font-size:28px; color:var(--jet-theme-primary,#1677ff); }
.model-empty h3 { margin:16px 0 8px; }
.model-empty p { line-height:1.8; }
.model-empty-note { color:var(--ink-3,#8c8c8c); }



</style>
