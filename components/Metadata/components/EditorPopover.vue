<template>
  <InlineEditSurface ref="surface" style="display:grid;width:100%" :open="!!navigation.current.value" :label="navigation.current.value?.label()" :options="{placement:'popover',anchor:()=>navigation.anchor.value,autofocus:false}">
    <template #display><span ref="display" class="metadata-editor-display"><slot /></span></template>
    <div class="metadata-editor-popover" :class="{'has-parent':parents.length}" role="dialog" :aria-label="navigation.current.value?.label()" @keydown="emit('keydown',$event)">
      <header class="metadata-editor-heading"><strong :title="context">{{ context }}<small v-if="context"> / </small><small>{{ navigation.path.value[0]?.label() }}</small></strong><button type="button" class="metadata-editor-icon" :aria-label="t('Metadata.editor.close')" @click="navigation.close()"><AIcon type="CloseOutlined" /></button></header>
      <EditorPath :entries="navigation.layers.value" @navigate="navigation.returnTo($event)" />
      <div class="metadata-editor-pages" :class="{'has-stack':parents.length>1}"><section :ref="navigation.target" class="metadata-editor-stage" :class="{'is-back':navigation.direction.value==='back'}" /></div>
      <footer class="metadata-editor-footer"><a-tooltip :title="t('Metadata.editor.draft')"><button type="button" class="metadata-editor-icon" :aria-label="t('Metadata.editor.draft')"><AIcon type="InfoCircleOutlined" /></button></a-tooltip><a-button type="text" :loading="navigation.busy.value" @click="navigation.finish">{{ t(parents.length?'Metadata.editor.doneBack':'Metadata.editor.doneRoot') }}</a-button></footer>
    </div>
  </InlineEditSurface>
</template>
<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import InlineEditSurface, { useEditorDismiss } from '@jetlinks-web-core/components/InlineEditSurface'
import { METADATA_EDITOR_NAVIGATION } from './editorNavigation'
import EditorPath from './EditorPath.vue'
defineProps<{context?:string}>()
const emit=defineEmits<{keydown:[event:KeyboardEvent]}>()
const navigation=inject(METADATA_EDITOR_NAVIGATION)!
const {t}=useI18n(),surface=ref<InstanceType<typeof InlineEditSurface>>(),display=ref<HTMLElement>()
const parents=computed(()=>navigation.layers.value.slice(0,-1)),panel=computed(()=>surface.value?.element)
watch(()=>surface.value?.ready,ready=>{if(ready)navigation.focus()},{flush:'post'})
useEditorDismiss({active:computed(()=>!!navigation.current.value),panel,anchor:()=>navigation.anchor.value||display.value,trigger:()=>navigation.anchor.value,dismiss:restoreFocus=>{if(restoreFocus&&navigation.path.value.length>1)navigation.back();else navigation.close(restoreFocus)}})
</script>
<style scoped>
.metadata-editor-display {display:block;min-width:0;width:100%}
.metadata-editor-popover {display:flex;flex-direction:column;width:min(560px,calc(100vw - 32px));max-height:inherit;min-height:0;color:var(--ink-1,#262626);font-size:14px;line-height:22px}
.metadata-editor-heading {display:flex;align-items:center;gap:4px;flex:none;min-height:40px;padding:4px 8px;border-bottom:1px solid var(--line,#e8e8e8)}
.metadata-editor-heading strong {flex:1;min-width:0;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.metadata-editor-heading small {font-size:12px;font-weight:400;color:var(--ink-2,#595959)}
.metadata-editor-icon {display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;padding:0;border:0;background:none;color:var(--ink-2,#595959);font-size:14px;cursor:pointer}
.metadata-editor-icon:hover {background:var(--jet-theme-primary-1,#e6f4ff)}
.metadata-editor-pages {position:relative;display:flex;flex:1;min-width:0;min-height:0;overflow:hidden}
.has-parent .metadata-editor-pages {padding-inline-start:8px;background:var(--jet-theme-bg-layout,#fafafa)}
.has-parent .metadata-editor-pages::after,.has-parent .metadata-editor-pages.has-stack::before {content:'';position:absolute;inset-block:0;inset-inline-start:4px;width:4px;background:var(--jet-theme-bg-container,#fff);border-inline-start:1px solid var(--line,#e8e8e8);pointer-events:none}
.has-parent .metadata-editor-pages.has-stack::before {inset-inline-start:0}
.metadata-editor-stage {position:relative;flex:1;min-height:0;padding:8px 12px;overflow:auto;overscroll-behavior:contain;--metadata-layer-shift:8px}
.metadata-editor-stage.is-back {--metadata-layer-shift:-8px}
.has-parent .metadata-editor-stage {background:var(--jet-theme-bg-container,#fff);border-inline-start:1px solid var(--line,#e8e8e8);box-shadow:-3px 0 6px -5px rgb(0 0 0 / 22%)}
.metadata-editor-footer {display:flex;align-items:center;justify-content:flex-end;gap:8px;flex:none;padding:4px 8px;border-top:1px solid var(--line,#e8e8e8)}
.metadata-editor-footer>span {flex:1;color:var(--ink-2,#595959);font-size:12px}
.metadata-editor-footer :deep(.ant-btn) {height:28px;padding:0 8px;font-size:14px}
.metadata-editor-footer>.ant-tooltip-open,.metadata-editor-footer>.metadata-editor-icon {margin-inline-end:auto}
</style>
