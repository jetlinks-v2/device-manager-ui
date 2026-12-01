<template>
  <article class="model-item" :aria-label="i18nText(state.item.name,state.item.expands.i18nMessages?.name,locale) || t('ThingModelEditor.newItem')" :class="[`model-kind-${context.kind}`,{'is-active':state.active,'has-error':state.error}]">
    <InlineEditSurface ref="surface" :open="state.active" :label="state.item.name || t('ThingModelEditor.configure')" :options="{placement:'expand',autofocus:false}">
      <template #display>
        <div ref="anchor" class="model-row" :class="{'is-active':state.active,'is-locked':!state.editable,'has-error':state.error}" :data-model-id="state.item.id" :data-model-key="state.key">
          <header class="model-heading">
            <button v-if="state.sortable" class="model-drag" :class="{'row-drag':state.editable}" :disabled="!state.editable || state.filtering" :aria-label="t('ThingModelEditor.drag')" @keydown="!state.filtering && emit('move',$event)"><AIcon type="HolderOutlined" /></button>
            <AIcon v-if="context.kind!=='properties'" class="model-kind-icon" :type="context.kind==='functions'?'ThunderboltOutlined':context.kind==='events'?'BellOutlined':'TagsOutlined'" aria-hidden="true" />
            <div class="model-identity">
              <div class="model-name">
                <I18nTextEditable v-if="state.visited && state.editable" v-show="state.active" v-model:value="state.item.name" v-model:i18n-messages="state.item.expands.i18nMessages" field="name" :label="t('Base.columns.448718-18')" :i18n-max-length="64" :text-style="{width:'100%'}" :edit-request="state.active && state.focus==='name'?state.request:0" />
                <span v-if="!state.active || !state.editable" class="model-name-text" :title="i18nText(state.item.name,state.item.expands.i18nMessages?.name,locale)">{{ i18nText(state.item.name,state.item.expands.i18nMessages?.name,locale) || t('ThingModelEditor.newItem') }}</span>
                <button v-if="context.kind==='properties' && (state.editable || state.item.expands.isKeyMetric)" class="model-star" :class="{'is-starred':state.item.expands.isKeyMetric}" :disabled="!state.editable" :aria-label="t(state.item.expands.isKeyMetric?'ThingModelEditor.unstar':'ThingModelEditor.star')" :aria-pressed="!!state.item.expands.isKeyMetric" @click.stop="emit('star')"><AIcon :type="state.item.expands.isKeyMetric?'StarFilled':'StarOutlined'" /></button>
              </div>
              <div class="model-id">
                <InputEditable v-if="state.visited && state.editable" v-show="state.active" v-model:value="state.item.id" trigger="text" size="small" :text-style="{width:'100%',fontFamily:'monospace'}" :max-length="64" :placeholder="t('ThingModelEditor.idPending')" :label="t('Base.columns.448718-14')" />
                <code v-if="!state.active || !state.editable" :title="state.item.id">{{ state.item.id || t('ThingModelEditor.idPending') }}</code>
                <a-tooltip v-if="state.active" :title="t('ThingModelEditor.help.identifier')"><button type="button" class="model-field-info" :aria-label="t('ThingModelEditor.help.identifier')"><AIcon type="InfoCircleOutlined" /></button></a-tooltip>
                <a-tag v-if="context.target==='device' && state.item.expands.isProduct">{{ t('ThingModelEditor.inherited') }}</a-tag>
              </div>
            </div>
            <div class="model-actions">
              <a-tooltip :title="t(state.active?'ThingModelEditor.collapse':state.editable?'ThingModelEditor.configure':'ThingModelEditor.details')"><a-button ref="configure" class="model-configure" type="text" :aria-label="t(state.active?'ThingModelEditor.collapse':state.editable?'ThingModelEditor.configure':'ThingModelEditor.details')" :aria-expanded="state.active" :aria-controls="surface?.element?.id" @click="state.active?emit('close'):emit('open','details')"><template #icon><AIcon :type="state.active?'UpOutlined':state.editable?'SettingOutlined':'EyeOutlined'" /></template></a-button></a-tooltip>
            </div>
          </header>
          <div v-if="context.kind==='properties' || context.kind==='tags'" class="model-facts">
            <div class="model-type"><slot name="type" /></div>
            <div v-if="context.kind!=='tags'" class="model-access"><slot name="source" /></div>
          </div>
          <template v-else-if="context.kind==='functions'">
            <div class="model-function-flow">
              <span class="model-fact-caption">{{ t('ThingModelEditor.functionInputs') }}</span>
              <div class="model-function-arguments"><span v-for="(field,index) in previewFields" :key="index" :title="i18nText(field.name,field.expands?.i18nMessages?.name,locale) || field.id">{{ index?' · ':'' }}{{ i18nText(field.name,field.expands?.i18nMessages?.name,locale) || field.id }}</span><span v-if="fields.length>3" class="model-function-secondary">+{{ fields.length-3 }}</span><small v-if="!fields.length">{{ t('ThingModelEditor.functionNoInputs') }}</small></div>
              <span class="model-fact-caption">{{ t('ThingModelEditor.functionOutput') }}</span>
              <TypeSelect v-if="state.active && state.editable" v-model:value="state.item.output" inline class="model-function-type" :aria-label="t('ThingModelEditor.functionOutput')" />
              <div v-else class="model-function-output" :title="readonlyValue(state.item,'output')">{{ state.item.output?.type?getMetadataTypeLabel(state.item.output.type,t):t('ThingModelEditor.functionNoOutput') }}</div>
              <span class="model-fact-caption">{{ t('ThingModelEditor.responseMode') }}</span>
              <div class="model-function-mode"><slot name="source" /></div>
            </div>
          </template>
          <template v-else-if="context.kind==='events'">
            <div class="model-event-heading"><div class="model-event-level" :class="`level-${state.item.expands.level || 'unset'}`"><slot name="source" /></div><div class="model-event-count"><slot name="type" /></div></div>
            <div class="model-field-preview model-event-fields"><span v-for="(field,index) in previewFields" :key="index" :title="field.id">{{ i18nText(field.name,field.expands?.i18nMessages?.name,locale) || field.id }}</span><span v-if="fields.length>3">+{{ fields.length-3 }}</span><small v-if="!fields.length">{{ t('ThingModelEditor.eventNoFields') }}</small></div>
          </template>
          <div v-if="state.visited && state.editable || state.item.description" v-show="state.active || state.item.description" class="model-description">
            <div v-if="state.visited && state.editable" v-show="state.active"><I18nTextField v-model:value="state.item.description" v-model:i18n-messages="state.item.expands.i18nMessages" field="description" :label="t('Base.columns.448718-29')" textarea class="inline-edit-surface" :bordered="false" :auto-size="{minRows:1,maxRows:4}" :placeholder="t('ThingModelEditor.descriptionPlaceholder')" :i18n-max-length="200" /></div>
            <p v-if="!state.active || !state.editable" :title="i18nText(state.item.description,state.item.expands.i18nMessages?.description,locale)">{{ i18nText(state.item.description,state.item.expands.i18nMessages?.description,locale) }}</p>
          </div>
          <p v-if="state.error" class="model-error" role="alert">{{ state.error }}</p>
        </div>
      </template>
      <div v-if="state.visited" class="model-panel"><slot /><slot name="extension-settings" /><footer class="model-panel-footer"><span v-if="state.editable && state.dirty">{{ t('ThingModelEditor.unsaved') }}</span><a-dropdown v-if="!context.readonly && (state.editable || context.canAdd)" :trigger="['click']"><a-button type="text" :aria-label="t('ThingModelEditor.more')"><template #icon><AIcon type="MoreOutlined" /></template></a-button><template #overlay><a-menu><a-menu-item v-if="context.canAdd" @click="emit('copy')">{{ t('ThingModelEditor.copy') }}</a-menu-item><a-menu-item v-if="state.editable" danger @click="emit('remove')">{{ t('ThingModelEditor.remove') }}</a-menu-item></a-menu></template></a-dropdown><slot name="actions" /><a-button type="text" @click="emit('close')">{{ t('ThingModelEditor.collapse') }}</a-button></footer></div>
    </InlineEditSurface>
  </article>
</template>
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import InputEditable from '@jetlinks-web-core/components/Editable/InputEditable.vue'
import { useI18n } from 'vue-i18n'
import InlineEditSurface, { useEditorDismiss } from '@jetlinks-web-core/components/InlineEditSurface'
import { I18nTextEditable, I18nTextField, i18nText } from '@jetlinks-web-core/components/I18n'
import { useReadonlyMetadata } from './useReadonlyMetadata'
import { TypeSelect, getMetadataTypeLabel } from '../Metadata'
import type { ThingModelContext, ThingModelItem, ThingModelFocus } from './types'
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
}>()
const { t, locale } = useI18n(),
  anchor = ref<HTMLElement>(),
  configure = ref<{$el:HTMLElement}>(),
  surface = ref<InstanceType<typeof InlineEditSurface>>()
const panel = computed(() => surface.value?.element)
const { readonlyValue } = useReadonlyMetadata(() => props.context.kind)
const fields = computed<ThingModelItem[]>(() => {
  const value = props.context.kind === 'functions' ? props.state.item.inputs : props.state.item.valueType?.properties
  return Array.isArray(value) ? value : []
})
const previewFields = computed(() => fields.value.slice(0,3))
useEditorDismiss({
  active: computed(() => props.state.active),
  panel,
  anchor: () => anchor.value,
  trigger: () => configure.value?.$el,
  dismiss: restoreFocus => {
    emit('close')
    if (restoreFocus) void nextTick(() => configure.value?.$el.focus({preventScroll:true}))
  },
})
</script>
<style scoped>
.model-item {position:relative;min-width:0;font-size:var(--fs-14,14px);line-height:22px;border:1px solid var(--line,#e8e8e8);border-radius:var(--r-2,6px);background:var(--jet-theme-bg-container,#fff)}
.model-item.is-active {position:absolute;inset:0 0 auto;max-height:calc(100vh - 32px);overflow:auto;overscroll-behavior:contain;border-color:var(--line-strong,#bfbfbf);box-shadow:var(--shadow-2,0 4px 16px rgb(0 0 0 / 12%))}
.model-item:hover:not(.is-active) {border-color:var(--line-strong,#bfbfbf)}
.model-item.has-error {border-color:var(--jet-theme-error-color,#ff4d4f)}
.model-row {min-width:0;padding:12px}
.model-heading {display:flex;align-items:flex-start;gap:8px;min-width:0}
.model-identity {flex:1;min-width:0}
.model-kind-icon {display:flex;align-items:center;justify-content:center;flex:none;width:24px;height:32px;font-size:16px;color:var(--ink-2,#595959)}
.model-kind-functions .model-kind-icon {color:var(--jet-theme-primary,#1677ff)}
.model-name {display:flex;align-items:center;gap:4px;min-height:32px;font-weight:500}
.model-name > :not(.model-star) {flex:1;min-width:0}
.model-name-text {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-id {display:flex;align-items:center;gap:6px;min-height:24px;color:var(--ink-2,#595959);font-size:var(--fs-12,12px)}
.model-id > :not(.model-field-info):not(.ant-tag) {flex:1;min-width:0}
.model-id code {font-size:inherit;line-height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-field-info {flex:none;width:20px;height:24px;padding:0;border:0;background:none;color:var(--ink-3,#8c8c8c);cursor:help}
.model-id :deep(.ant-tag) {margin:0;font-size:11px;line-height:18px}
.model-star,.model-drag {flex:none;width:24px;height:32px;padding:0;border:0;background:none;font-size:14px;color:var(--ink-3,#8c8c8c);cursor:pointer}
.model-star.is-starred {color:#d89614}
.model-drag {cursor:grab;touch-action:none}
.model-drag:disabled {visibility:hidden}
.model-actions {display:flex;align-items:center;gap:2px;flex:none}
.model-actions :deep(.ant-btn) {width:32px;height:32px;flex:none;padding:0}
.model-actions :deep(.anticon),.model-panel-footer :deep(.ant-btn .anticon) {font-size:16px}
.model-configure[aria-expanded="true"] {color:var(--jet-theme-primary,#1677ff);background:var(--accent-soft,#e6f4ff)}
.model-facts {display:flex;flex-wrap:wrap;align-items:flex-start;gap:6px 16px;min-width:0;margin-top:8px}
.model-type {flex:1 1 220px;min-width:0;max-width:360px}
.model-access {flex:1 1 120px;min-width:0;max-width:220px}
.model-function-flow {display:grid;grid-template-columns:64px minmax(0,1fr);align-items:start;gap:4px 12px;min-width:0;margin-top:8px}
.model-fact-caption {display:block;font-size:var(--fs-12,12px);line-height:32px;color:var(--ink-2,#595959)}
.model-function-arguments {display:flex;flex-wrap:wrap;align-items:center;gap:0 4px;min-height:32px;min-width:0;padding-inline:12px;font-size:inherit}
.model-function-arguments > span {max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-function-arguments small,.model-function-secondary {color:var(--ink-3,#8c8c8c);font-size:12px}
.model-function-output {min-height:32px;padding-inline:12px;line-height:32px;overflow-wrap:anywhere}
.model-function-type {padding-inline:6px}
.model-function-mode {min-width:0}
.model-event-heading {display:flex;flex-wrap:wrap;align-items:flex-start;gap:12px;margin-top:8px}
.model-event-level {flex:0 1 180px;min-width:0;border-inline-start:2px solid var(--line,#e8e8e8);padding-inline-start:8px}
.model-event-level.level-warn {border-color:var(--jet-theme-warning,#faad14)}
.model-event-level.level-urgent,.model-event-level.level-error,.model-event-level.level-fatal {border-color:var(--jet-theme-error-color,#ff4d4f)}
.model-event-count {flex:1 1 140px;min-width:0}
.model-field-preview {display:flex;flex-wrap:wrap;gap:4px 8px;min-width:0}
.model-field-preview > span {max-width:100%;padding:1px 6px;border-radius:var(--r-1,3px);background:var(--jet-theme-bg-layout,#fafafa);color:var(--ink-2,#595959);font-size:12px;line-height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.model-field-preview > small {font-size:12px;line-height:20px;color:var(--ink-3,#8c8c8c)}
.model-event-fields {margin-top:8px}
.model-description {min-width:0;margin-top:8px;color:var(--ink-2,#595959);font-size:12px;line-height:20px}
.model-description p {display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:0;overflow-wrap:anywhere}
.model-panel {container:thing-model / inline-size;background:inherit;color:var(--ink,#262626);border-top:1px solid var(--line,#e8e8e8)}
.model-panel-footer {display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:8px;padding:8px 12px;border-top:1px solid var(--line,#e8e8e8);color:var(--ink-3,#8c8c8c);font-size:12px}
.model-panel-footer > span {margin-inline-end:auto}
.model-panel-footer :deep(.ant-btn) {height:32px}
.model-panel-footer :deep(.ant-btn-icon-only) {width:32px;padding:0}
.model-error {color:var(--jet-theme-error-color,#ff4d4f);font-size:12px;margin:8px 0 0}
@container thing-model (max-width:400px) {.model-kind-icon {display:none}}
</style>
