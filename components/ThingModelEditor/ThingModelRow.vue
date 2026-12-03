<template>
  <DefineRow v-slot="{editing}">
        <div :ref="editing?undefined:setAnchor" class="model-row" :class="{'is-active':editing&&state.active,'is-locked':!state.editable,'is-viewable':!state.editable,'has-error':state.error}" :data-model-id="state.item.id" :data-model-key="state.key" @click="!state.editable&&toggleDetails($event)">
          <header class="model-heading">
            <AIcon v-if="context.kind!=='properties'" class="model-kind-icon" :type="context.kind==='functions'?'ThunderboltOutlined':context.kind==='events'?'BellOutlined':'TagsOutlined'" aria-hidden="true" />
            <div class="model-identity">
              <div class="model-name">
                <div class="model-name-primary">
                <I18nTextEditable v-if="editing && state.visited && state.editable" v-show="expanded" mode="form" v-model:value="state.item.name" v-model:i18n-messages="state.item.expands.i18nMessages" field="name" :label="t('Base.columns.448718-18')" :i18n-max-length="64" :text-style="{width:'100%','--input-editable-height':'28px'}" :edit-request="expanded && state.focus==='name'?state.request:0" />
                <button v-if="context.kind==='functions' && (!editing || !expanded) && state.editable" type="button" class="model-function-name" :aria-label="t('Base.columns.448718-18')" @click="emit('open','name')">{{ i18nText(state.item.name,state.item.expands.i18nMessages?.name,locale) || t('ThingModelEditor.newItem') }}</button><component :is="!state.editable?'button':'span'" v-else-if="!editing || !expanded || !state.editable" :type="!state.editable?'button':undefined" class="model-name-text" :class="{'model-view-value':!state.editable}" :aria-expanded="!state.editable?expanded:undefined" :aria-controls="!state.editable?surface?.element?.id:undefined" :title="i18nText(state.item.name,state.item.expands.i18nMessages?.name,locale)">{{ i18nText(state.item.name,state.item.expands.i18nMessages?.name,locale) || t('ThingModelEditor.newItem') }}</component>
                <span v-if="unit" class="model-unit" :title="unitLabel">{{ unit }}</span>
                </div>
                <button v-if="context.kind==='properties' && (state.editable || state.item.expands.isKeyMetric)" class="model-star" :class="{'is-starred':state.item.expands.isKeyMetric}" :disabled="!state.editable" :aria-label="t(state.item.expands.isKeyMetric?'ThingModelEditor.unstar':'ThingModelEditor.star')" :aria-pressed="!!state.item.expands.isKeyMetric" @click.stop="emit('star')"><AIcon :type="state.item.expands.isKeyMetric?'StarFilled':'StarOutlined'" /></button>
                <a-tooltip v-if="context.target==='device' && state.item.expands.isProduct" :title="t('ThingModelEditor.inheritedHint')"><a-tag class="model-inherited">{{ t('ThingModelEditor.inherited') }}</a-tag></a-tooltip>
              </div>
              <div v-if="context.kind!=='functions'" class="model-id" @focusin="identifierEditing=true" @input="identifierEditing=true" @focusout="identifierEditing=false" @keydown.enter="!$event.isComposing && (identifierEditing=false)">
                <InputEditable v-if="editing && state.visited && state.editable" v-show="state.active && expanded" mode="form" v-model:value="state.item.id" trigger="text" size="small" :text-style="{width:'100%',fontFamily:'monospace'}" :max-length="64" :placeholder="t('ThingModelEditor.idPending')" :label="t('Base.columns.448718-14')" />
                <component :is="!state.editable?'button':'span'" v-if="!editing || !state.active || !state.editable" :type="!state.editable?'button':undefined" :class="{'model-view-value':!state.editable}" :aria-expanded="!state.editable?expanded:undefined" :aria-controls="!state.editable?surface?.element?.id:undefined"><code :title="state.item.id">{{ state.item.id || t('ThingModelEditor.idPending') }}</code></component>
                <a-tooltip v-if="editing && state.active && state.editable" :title="t('ThingModelEditor.help.identifier')"><button type="button" class="model-field-info" :aria-label="t('ThingModelEditor.help.identifier')"><AIcon type="InfoCircleOutlined" /></button></a-tooltip>
              </div>
            </div>
            <div class="model-actions" @click.stop>
              <button v-if="state.sortable" class="model-drag" :class="{'row-drag':state.editable}" :disabled="!state.editable || state.filtering" :aria-label="t('ThingModelEditor.drag')" @keydown="!state.filtering && emit('move',$event)"><AIcon type="HolderOutlined" /></button>
              <a-dropdown v-if="!context.readonly && (state.editable || context.canAdd)" :trigger="['click']"><a-button class="model-more" type="text" :aria-label="t('ThingModelEditor.more')"><template #icon><AIcon type="MoreOutlined" /></template></a-button><template #overlay><a-menu><a-menu-item v-if="context.canAdd" @click="emit('copy')">{{ t('ThingModelEditor.copy') }}</a-menu-item><a-menu-item v-if="state.editable" danger @click="emit('remove')">{{ t('ThingModelEditor.remove') }}</a-menu-item></a-menu></template></a-dropdown>
              <a-tooltip :title="t(editing&&expanded?'ThingModelEditor.collapse':state.editable?'ThingModelEditor.configure':'ThingModelEditor.details')"><a-button :ref="editing?undefined:setConfigure" class="model-configure" type="text" :aria-label="t(editing&&expanded?'ThingModelEditor.collapse':state.editable?'ThingModelEditor.configure':'ThingModelEditor.details')" :aria-expanded="expanded" :aria-controls="surface?.element?.id" @click="toggleDetails($event)"><template #icon><AIcon :type="editing&&expanded?'UpOutlined':state.editable?'SettingOutlined':'EyeOutlined'" /></template></a-button></a-tooltip>
            </div>
          </header>
          <div v-if="context.kind==='properties' || context.kind==='tags'" class="model-facts">
            <div class="model-type"><slot name="type" :active="editing?expanded:!expanded" /></div>
            <div v-if="context.kind!=='tags'" class="model-access"><slot name="source" :active="editing?expanded:!expanded" :expanded="editing&&expanded" /></div>
          </div>
          <template v-else-if="context.kind==='functions'">
            <div class="model-function-signature">
            <FunctionSignature :record="state.item" :editing="{active:editing&&expanded,focus:state.focus,request:state.request}" :editable="state.editable" :popover-open="!!navigation.current.value" @open="openFunction" @identifier-editing="identifierEditing=$event" />
            <div class="model-function-mode"><slot name="source" :active="editing?expanded:!expanded" :expanded="editing&&expanded" /></div>
            </div>
          </template>
          <template v-else-if="context.kind==='events'">
            <div class="model-event-heading"><div class="model-event-level" :class="`level-${state.item.expands.level || 'unset'}`"><slot name="source" :active="editing?expanded:!expanded" :expanded="editing&&expanded" /></div><div class="model-event-count"><slot name="type" :active="editing?expanded:!expanded" /></div></div>
            <div class="model-field-preview model-event-fields"><span v-for="(field,index) in previewFields" :key="index" :title="field.id">{{ i18nText(field.name,field.expands?.i18nMessages?.name,locale) || field.id }}</span><span v-if="fields.length>3">+{{ fields.length-3 }}</span><small v-if="!fields.length">{{ t('ThingModelEditor.eventNoFields') }}</small></div>
          </template>
          <div v-if="(!editing || !expanded) && description" class="model-description">
            <AIcon type="FileTextOutlined" aria-hidden="true" /><p :title="description">{{ description }}</p>
          </div>
          <p v-if="state.error" class="model-error" role="alert">{{ state.error }}</p>
        </div>
  </DefineRow>
  <article ref="card" class="model-item" :aria-label="i18nText(state.item.name,state.item.expands.i18nMessages?.name,locale) || t('ThingModelEditor.newItem')" :class="[`model-kind-${context.kind}`,{'is-active':expanded,'has-fragment':state.active&&!expanded,'has-error':state.error}]">
  <EditorPopover :context="i18nText(state.item.name,state.item.expands.i18nMessages?.name,locale)" @keydown="emit('keydown',$event)">
    <InlineEditSurface ref="surface" :open="expanded" :label="state.item.name || t('ThingModelEditor.configure')" :options="{placement:'cover',anchor:()=>card,autofocus:!state.editable}">
      <template #display><RowContent :editing="false" /></template>
      <div v-if="state.visited" :class="['model-card-surface',`model-kind-${context.kind}`]">
      <RowContent :editing="true" />
      <div class="model-panel">
        <p v-if="!state.editable" class="model-readonly-note">{{ t(context.target==='device' && state.item.expands.isProduct?'ThingModelEditor.inheritedHint':'ThingModelEditor.definitionReadonly') }}</p>
        <slot /><slot v-if="detailsVisited" name="extension-settings" :actions-target="extensionActions" :identifier-editing="identifierEditing" />
        <div v-if="detailsVisited && (state.editable || description)" class="model-description model-description-editor">
          <AIcon type="FileTextOutlined" aria-hidden="true" />
          <I18nTextEditable v-if="state.editable" mode="form" v-model:value="state.item.description" v-model:i18n-messages="state.item.expands.i18nMessages" field="description" :label="t('Base.columns.448718-29')" textarea :text-style="{'--input-editable-height':'28px'}" :placeholder="t('ThingModelEditor.addDescription')" :i18n-max-length="200" />
          <p v-else>{{ description }}</p>
        </div>
        <footer v-if="detailsVisited" class="model-panel-footer"><span v-if="state.editable && state.dirty">{{ t('ThingModelEditor.unsaved') }}</span><div class="model-panel-actions"><slot name="actions" /><div ref="extensionActions" class="model-extension-actions" /><a-button type="text" @click="closeDetails()">{{ t('ThingModelEditor.collapse') }}</a-button></div></footer>
      </div>
      </div>
    </InlineEditSurface>
  </EditorPopover>
  </article>
</template>
<script setup lang="ts">
import { computed, nextTick, provide, ref, watch } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import InputEditable from '@jetlinks-web-core/components/Editable/InputEditable.vue'
import { useI18n } from 'vue-i18n'
import InlineEditSurface, { useEditorDismiss } from '@jetlinks-web-core/components/InlineEditSurface'
import { I18nTextEditable, i18nText } from '@jetlinks-web-core/components/I18n'
import FunctionSignature from './FunctionSignature.vue'
import EditorPopover from '../Metadata/components/EditorPopover.vue'
import {createMetadataEditorNavigation,METADATA_EDITOR_NAVIGATION} from '../Metadata/components/editorNavigation'
import type { ThingModelContext, ThingModelItem, ThingModelFocus } from './types'
import {isFunctionFragmentFocus,modelUnitText} from './model'
const props = defineProps<{
  state: {
    key: string
    item: ThingModelItem
    active: boolean
    visited: boolean
    editable: boolean
    sortable: boolean
    filtering: boolean
    error: string
    focus: ThingModelFocus
    request: number
    dirty: boolean
    existing: boolean
  }
  context: ThingModelContext
}>()
const emit = defineEmits<{
  (event: 'open', field: ThingModelFocus): void
  (event: 'close' | 'star' | 'copy' | 'remove'): void
  (event: 'move', value: KeyboardEvent): void
  (event: 'keydown', value: KeyboardEvent): void
}>()
const { t, locale } = useI18n(),
  card = ref<HTMLElement>(),
  anchor = ref<HTMLElement>(),
  extensionActions = ref<HTMLElement>(),
  viewTrigger = ref<HTMLElement>(),
  configure = ref<{$el:HTMLElement}>(),
  surface = ref<InstanceType<typeof InlineEditSurface>>()
const [DefineRow,RowContent]=createReusableTemplate<{editing:boolean}>()
function setAnchor(value:unknown){anchor.value=value as HTMLElement|undefined}
function setConfigure(value:unknown){configure.value=value as {$el:HTMLElement}|undefined}
const returnTrigger=()=>viewTrigger.value?.isConnected?viewTrigger.value:configure.value?.$el
function openDetails(event?:MouseEvent){viewTrigger.value=(event?.target as HTMLElement)?.closest?.<HTMLElement>('button')||configure.value?.$el;openFunction('details')}
function closeDetails(restoreFocus=true){emit('close');if(restoreFocus)void nextTick(()=>returnTrigger()?.focus({preventScroll:true}))}
function toggleDetails(event?:MouseEvent){if(expanded.value)closeDetails();else openDetails(event)}
const panel = computed(() => surface.value?.element)
const cardOpen=ref(false),identifierEditing=ref(false)
watch([()=>props.state.active,()=>props.state.focus],([active,focus])=>{
  if(!active){cardOpen.value=false;identifierEditing.value=false}
  else if(!isFunctionFragmentFocus(focus)&&focus!=='source')cardOpen.value=true
},{immediate:true})
const expanded=computed(()=>props.state.active && (props.context.kind!=='functions'||cardOpen.value))
const detailsVisited=ref(false)
watch(expanded,value=>{if(value)detailsVisited.value=true},{immediate:true})
const navigation=createMetadataEditorNavigation()
provide(METADATA_EDITOR_NAVIGATION,navigation)
function openFunction(focus:ThingModelFocus,anchor?:HTMLElement){if(navigation){if(anchor)navigation.anchor.value=anchor;if(!focus.startsWith('input:')&&!['add-input','output'].includes(focus))navigation.close(false)}emit('open',focus)}
watch([()=>props.state.active,()=>props.state.focus],([active,focus])=>{if(!active||props.context.kind==='functions'&&!isFunctionFragmentFocus(focus))navigation.close(false)})
const description = computed(() => i18nText(props.state.item.description,props.state.item.expands.i18nMessages?.description,locale.value))
const unit=computed(()=>props.context.kind==='properties'?modelUnitText(props.state.item.valueType?.unit,props.context.unitOptions,true):'')
const unitLabel=computed(()=>modelUnitText(props.state.item.valueType?.unit,props.context.unitOptions))
const fields = computed<ThingModelItem[]>(() => {
  const value = props.context.kind === 'functions' ? props.state.item.inputs : props.state.item.valueType?.properties
  return Array.isArray(value) ? value : []
})
const previewFields = computed(() => fields.value.slice(0,3))
useEditorDismiss({
  active: expanded,
  panel,
  anchor: () => anchor.value,
  trigger: returnTrigger,
  dismiss: closeDetails,
})
</script>
<style scoped>
.model-item {position:relative;min-width:0;font-size:var(--fs-14,14px);line-height:22px;border:1px solid var(--line,#e8e8e8);border-radius:var(--r-2,6px);background:var(--jet-theme-bg-container,#fff)}
.model-card-surface {min-width:0;font-size:var(--fs-14,14px);font-weight:400;line-height:22px;background:var(--jet-theme-bg-container,#fff)}
.model-item.is-active {border-color:var(--jet-theme-primary,#1677ff);box-shadow:var(--shadow-2,0 4px 16px rgb(0 0 0 / 12%))}
.model-item.has-fragment {border-color:var(--jet-theme-primary,#1677ff)}
.model-item:hover:not(.is-active) {border-color:var(--line-strong,#bfbfbf)}
.model-item.has-error {border-color:var(--jet-theme-error-color,#ff4d4f)}
.model-row {container:model-card / inline-size;min-width:0;padding:8px 12px}
.model-row.is-viewable {cursor:pointer}
.model-view-value {display:block;max-width:100%;min-width:0;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}
.model-view-value:hover {color:var(--jet-theme-primary,#1677ff)}
.model-view-value:focus-visible {outline:2px solid var(--jet-theme-primary,#1677ff);outline-offset:2px}
.model-name-primary .model-view-value {line-height:28px}
.model-heading {display:flex;align-items:flex-start;gap:8px;min-width:0}
.model-identity {flex:1;min-width:0}
.model-kind-icon {display:flex;align-items:center;justify-content:center;flex:none;width:24px;height:28px;font-size:16px;color:var(--ink-2,#595959)}
.model-kind-functions .model-kind-icon {color:var(--jet-theme-primary,#1677ff)}
.model-name {display:flex;align-items:center;gap:4px;min-height:28px;font-weight:500}
.model-name > :not(.model-star) {flex:1;min-width:0}
.model-name-primary {display:flex;align-items:center;gap:6px;min-width:0}
.model-name-primary > :not(.model-unit) {flex:0 1 auto;min-width:0;max-width:100%}
.model-name-primary > :deep(.i18n-text-editable) {flex:1;min-width:min(72px,100%)}
.model-name-primary > .model-unit {flex:0 1 auto;max-width:45%;font-size:12px;line-height:28px;font-weight:400;color:var(--ink-2,#595959);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-name > .model-inherited {flex:none;max-width:40%;margin:0;font-size:12px;font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-function-name {padding:0;border:0;background:none;color:inherit;text-align:start;font:inherit;cursor:pointer;line-height:28px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-function-name:hover {color:var(--jet-theme-primary,#1677ff)}
.model-name-text {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-id {display:flex;align-items:center;gap:6px;min-height:24px;color:var(--ink-2,#595959);font-size:var(--fs-12,12px)}
.model-id > :not(.model-field-info):not(.ant-tag) {flex:1;min-width:0}
.model-id code {display:block;font-size:inherit;line-height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-field-info {flex:none;width:20px;height:24px;padding:0;border:0;background:none;color:var(--ink-3,#8c8c8c);cursor:help}
.model-id :deep(.ant-tag) {margin:0;font-size:11px;line-height:18px}
.model-star,.model-drag {flex:none;width:24px;height:28px;padding:0;border:0;background:none;font-size:14px;color:var(--ink-3,#8c8c8c);cursor:pointer}
.model-star.is-starred {color:#d89614}
.model-drag {cursor:grab;touch-action:none}
.model-drag:disabled {visibility:hidden}
.model-actions {display:flex;align-items:center;gap:2px;flex:none}
.model-actions :deep(.ant-btn) {width:28px;height:28px;flex:none;padding:0}
.model-actions :deep(.anticon),.model-panel-footer :deep(.ant-btn .anticon) {font-size:14px}
.model-configure[aria-expanded="true"] {color:var(--ink-2,#595959)}
@media (hover:hover) {.model-item:not(.is-active):not(:hover):not(:focus-within) .model-more {visibility:hidden}}
.model-facts {display:flex;flex-wrap:wrap;align-items:flex-start;gap:4px 12px;min-width:0;margin-top:4px}
.model-kind-properties .model-facts {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.model-type {flex:1 1 200px;min-width:0}
.model-access {flex:0 1 auto;min-width:0;max-width:100%}
.model-function-flow {display:grid;grid-template-columns:64px minmax(0,1fr);align-items:start;gap:4px 12px;min-width:0;margin-top:8px}
.model-fact-caption {display:block;font-size:var(--fs-12,12px);line-height:32px;color:var(--ink-2,#595959)}
.model-function-arguments {display:flex;flex-wrap:wrap;align-items:center;gap:0 4px;min-height:32px;min-width:0;padding-inline:12px;font-size:inherit}
.model-function-arguments > span {max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-function-arguments small,.model-function-secondary {color:var(--ink-3,#8c8c8c);font-size:12px}
.model-function-output {min-height:32px;padding-inline:12px;line-height:32px;overflow-wrap:anywhere}
.model-function-result {min-width:0}
.model-function-return {position:relative;min-width:0;padding-inline-start:20px}
.model-return-icon {position:absolute;inset-inline-start:6px;top:9px;font-size:14px;color:var(--ink-3,#8c8c8c)}
.model-function-return .model-function-output {padding-inline:12px 0}
.model-function-signature {display:block;min-width:0}
.model-function-signature > .function-signature {flex:0 1 auto;max-width:100%}
.model-function-mode {flex:0 1 auto;min-width:0;max-width:100%;color:var(--ink-2,#595959);font-size:12px}
.model-function-mode :deep(.model-response-read) {padding:0;line-height:28px}
.model-function-mode :deep(.model-cell-value) {padding-block:0;padding-inline-end:0;line-height:28px}
.model-function-mode :deep(.model-value-icon) {top:7px}
.model-event-heading {display:flex;flex-wrap:wrap;align-items:flex-start;gap:12px;margin-top:8px}
.model-event-level {flex:0 1 180px;min-width:0;border-inline-start:2px solid var(--line,#e8e8e8);padding-inline-start:8px}
.model-event-level.level-warn {border-color:var(--jet-theme-warning,#faad14)}
.model-event-level.level-urgent,.model-event-level.level-error,.model-event-level.level-fatal {border-color:var(--jet-theme-error-color,#ff4d4f)}
.model-event-count {flex:1 1 140px;min-width:0}
.model-field-preview {display:flex;flex-wrap:wrap;gap:4px 8px;min-width:0}
.model-field-preview > span {max-width:100%;padding:1px 6px;border-radius:var(--r-1,3px);background:var(--jet-theme-bg-layout,#fafafa);color:var(--ink-2,#595959);font-size:12px;line-height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-field-preview > small {font-size:12px;line-height:20px;color:var(--ink-3,#8c8c8c)}
.model-event-fields {margin-top:8px}
.model-description {display:flex;align-items:flex-start;gap:8px;min-width:0;margin-top:8px;color:var(--ink-2,#595959);font-size:14px;line-height:22px}
.model-description > .anticon {flex:none;margin-top:4px;color:var(--ink-3,#8c8c8c)}
.model-description > :not(.anticon) {flex:1;min-width:0}
.model-description-editor {margin:0;padding:8px 12px}
.model-description p {display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:0;overflow-wrap:anywhere}
.model-panel {container:thing-model / inline-size;background:inherit;color:var(--ink,#262626);border-top:1px solid var(--line,#e8e8e8)}
.model-readonly-note {margin:0;padding:6px 12px 0;color:var(--ink-2,#595959);font-size:12px;line-height:20px}
.model-panel-footer {display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:4px;padding:4px 12px;border-top:1px solid var(--line,#e8e8e8);color:var(--ink-3,#8c8c8c);font-size:12px}
.model-panel-footer > span {margin-inline-end:auto}
.model-panel-actions,.model-extension-actions {display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px;min-width:0}
.model-panel-actions {margin-inline-start:auto}
.model-panel-footer :deep(.ant-btn) {height:28px}
.model-panel-footer :deep(.ant-btn-icon-only) {width:28px;padding:0}
.model-error {color:var(--jet-theme-error-color,#ff4d4f);font-size:12px;margin:8px 0 0}
@container thing-model (max-width:400px) {.model-kind-icon {display:none}}
</style>
