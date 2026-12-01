<template>
  <article class="model-item" :class="{'is-active':state.active,'has-error':state.error}">
  <InlineEditSurface ref="surface" :open="state.active" :label="state.item.name || t('ThingModelEditor.configure')" :options="{placement:'expand',autofocus:false}">
    <template #display>
      <div ref="anchor" class="model-row" :class="{'is-active':state.active,'is-locked':!state.editable,'has-error':state.error}" :data-model-id="state.item.id" :data-model-key="state.key">
        <button v-if="state.sortable" class="model-drag" :class="{'row-drag':state.editable}" :disabled="!state.editable || state.filtering" :aria-label="t('ThingModelEditor.drag')" @keydown="!state.filtering && emit('move',$event)"><AIcon type="HolderOutlined" /></button>
        <div class="model-identity">
          <div class="model-name" @click="!state.active && emit('open','name')">
            <I18nTextEditable v-model:value="state.item.name" v-model:i18n-messages="state.item.expands.i18nMessages" field="name" :label="t('Base.columns.448718-18')" :i18n-max-length="64" :disabled="!state.editable" :edit-request="state.active && state.focus==='name'?state.request:0" />
            <button v-if="context.kind==='properties' && (state.editable || state.item.expands.isKeyMetric)" class="model-star" :class="{'is-starred':state.item.expands.isKeyMetric}" :disabled="!state.editable" :aria-label="t(state.item.expands.isKeyMetric?'ThingModelEditor.unstar':'ThingModelEditor.star')" :aria-pressed="!!state.item.expands.isKeyMetric" @click.stop="emit('star')"><AIcon :type="state.item.expands.isKeyMetric?'StarFilled':'StarOutlined'" /></button>
          </div>
          <div class="model-id"><a-input v-if="newIdentifier" v-model:value="state.item.id" class="inline-edit-surface" :bordered="false" :maxlength="64" :placeholder="t('Base.Base.640395-9')" :aria-label="t('Base.columns.448718-14')" /><code v-else>{{ state.item.id || t('ThingModelEditor.idPending') }}</code><a-tag v-if="context.target==='device' && state.item.expands.isProduct">{{ t('ThingModelEditor.inherited') }}</a-tag></div>
        </div>
        <div class="model-identifier"><a-input v-if="newIdentifier" v-model:value="state.item.id" class="inline-edit-surface" :bordered="false" :maxlength="64" :placeholder="t('Base.Base.640395-9')" :aria-label="t('Base.columns.448718-14')" /><code v-else>{{ state.item.id || t('ThingModelEditor.idPending') }}</code></div>
        <div class="model-type"><slot name="type" /></div>
        <div v-if="context.kind!=='tags'" class="model-access"><slot name="source" /></div>
        <div class="model-description"><I18nTextEditable v-if="state.item.description" v-model:value="state.item.description" v-model:i18n-messages="state.item.expands.i18nMessages" field="description" :label="t('Base.columns.448718-29')" :disabled="!state.editable" textarea :i18n-max-length="200" /></div>
        <div class="model-actions">
          <a-button class="model-row-action" type="link" :aria-expanded="state.active" :aria-controls="surface?.element?.id" @click="state.active?emit('close'):emit('open','name')">{{ t(state.active?'ThingModelEditor.collapse':!state.editable?'ThingModelEditor.details':'ThingModelEditor.edit') }}</a-button>
          <a-dropdown v-if="!context.readonly && (state.editable || context.canAdd)" trigger="click"><a-button type="text" :aria-label="t('ThingModelEditor.more')"><template #icon><AIcon type="MoreOutlined" /></template></a-button><template #overlay><a-menu><a-menu-item v-if="context.canAdd" @click="emit('copy')">{{ t('ThingModelEditor.copy') }}</a-menu-item><a-menu-item v-if="state.editable" danger @click="emit('remove')">{{ t('ThingModelEditor.remove') }}</a-menu-item></a-menu></template></a-dropdown>
        </div>
        <span v-if="state.error" class="model-error" role="alert">{{ state.error }}</span>
      </div>
    </template>
    <div v-if="state.visited" class="model-panel"><slot /><footer class="model-panel-footer"><span v-if="state.editable && state.dirty">{{ t('ThingModelEditor.unsaved') }}</span><slot name="actions" /><a-button @click="emit('close')">{{ t('ThingModelEditor.collapse') }}</a-button></footer></div>
  </InlineEditSurface>
  </article>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import InlineEditSurface, { useEditorDismiss } from '@jetlinks-web-core/components/InlineEditSurface'
import { I18nTextEditable } from '@jetlinks-web-core/components/I18n'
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
  }
  context: ThingModelContext
}>()
const emit = defineEmits<{
  (event: 'open', field: ThingModelFocus): void
  (event: 'close' | 'star' | 'copy' | 'remove'): void
  (event: 'move', value: KeyboardEvent): void
}>()
const { t } = useI18n(),
  anchor = ref<HTMLElement>(),
  surface = ref<InstanceType<typeof InlineEditSurface>>()
const newIdentifier = computed(
  () => props.state.active && props.state.editable && !props.context.immutableIds.includes(props.state.item.id || '')
)
const panel = computed(() => surface.value?.element)
useEditorDismiss({
  active: computed(() => props.state.active),
  panel,
  anchor: () => anchor.value,
  dismiss: () => emit('close'),
})
</script>
<style scoped>
.model-item {position:relative;min-width:0;border-bottom:1px solid var(--line,#e8e8e8);background:var(--jet-theme-bg-container,#fff)}
.model-item:last-child {border-bottom:0}
.model-row.is-active {background:var(--accent-soft,#e6f4ff)}
.model-item::before {content:'';position:absolute;inset:0 auto 0 0;width:2px;z-index:1;pointer-events:none}
.model-item.is-active::before {background:var(--jet-theme-primary,#1677ff)}
.model-item.has-error::before {background:var(--jet-theme-error-color,#ff4d4f)}
.model-row { display:grid;grid-template-columns:var(--model-columns);gap:16px;align-items:center;min-height:60px;padding:6px 16px;background:inherit; }
.model-row > * {min-width:0}
.model-name {display:flex;align-items:center;gap:4px}
.model-name > :first-child {flex:0 1 auto;min-width:0}
.model-id {display:none;align-items:center;gap:6px;color:var(--ink-3,#8c8c8c);font-size:12px;overflow-wrap:anywhere}
.model-id :deep(.ant-tag) {margin:0;font-size:11px;line-height:18px}
.model-identifier {color:var(--ink-3,#8c8c8c);overflow-wrap:anywhere;font-size:12px}
.model-star,.model-drag {flex:none;width:24px;height:32px;padding:0;border:0;background:none;color:var(--ink-3,#8c8c8c);cursor:pointer}
.model-star.is-starred {color:#d89614}.model-drag {cursor:grab;touch-action:none}.model-drag:disabled {visibility:hidden}
.model-actions {display:flex;justify-content:flex-end;align-items:center;gap:2px;white-space:nowrap}
.model-row-action {padding-inline:8px}
.model-description {color:var(--ink-2,#595959)}
.model-panel {container:thing-model / inline-size;background:inherit;color:var(--ink,#262626);border-top:1px solid var(--line,#e8e8e8)}
.model-panel-footer {display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:8px;padding:8px 16px 8px var(--model-details-inset,16px);border-top:1px solid var(--line,#e8e8e8);background:var(--jet-theme-bg-layout,#fafafa);color:var(--ink-3,#8c8c8c);font-size:12px}
.model-panel-footer > span {margin-inline-end:auto}
.model-error {grid-column:1 / -1;color:var(--jet-theme-error-color,#ff4d4f);font-size:12px}
@container thing-model (max-width:1100px) {.model-description,.model-identifier {display:none}.model-id {display:flex}.model-row {min-height:64px}}
@container thing-model (max-width:740px) {.model-access {display:none}.model-row {gap:12px}}
@container thing-model (max-width:480px) {.model-row {gap:4px 8px;padding:6px 12px}.model-type {grid-column:var(--model-content-start) / -1;grid-row:2}.model-actions {grid-column:-2 / -1;grid-row:1}}
</style>
