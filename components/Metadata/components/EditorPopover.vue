<template>
  <InlineEditSurface ref="surface" style="display:grid;width:100%" :open="!!navigation.current.value" :label="navigation.current.value?.label()" :options="{placement:'popover',anchor:()=>navigation.anchor.value,autofocus:false}">
    <template #display><span ref="display" class="metadata-editor-display"><slot /></span></template>
    <div ref="frame" class="metadata-editor-popover" :style="{height:frameHeight?`${frameHeight}px`:undefined}" :class="{'has-parent':parents.length}" role="dialog" :aria-label="navigation.current.value?.label()" @keydown="emit('keydown',$event)">
      <nav v-if="parent" class="metadata-editor-parents" :aria-label="t('Metadata.editor.path')"><button v-for="entry in parents.slice(-2)" :key="entry.id" type="button" class="metadata-editor-parent" :aria-label="t('Metadata.editor.backTo',{name:entry.label()})" :title="t('Metadata.editor.backTo',{name:entry.label()})" @click="navigation.returnTo(entry)"><AIcon type="LeftOutlined" /><span>{{ entry.label() }}</span></button></nav>
      <div class="metadata-editor-page">
      <header class="metadata-editor-heading">
        <button v-if="parent" type="button" class="metadata-editor-back" :aria-label="t('Metadata.editor.backTo',{name:parent.label()})" :title="t('Metadata.editor.backTo',{name:parent.label()})" @click="navigation.returnTo(parent)"><AIcon type="LeftOutlined" /><span>{{ parent.label() }}</span></button>
        <strong :title="context"><template v-if="!parent">{{ context }}<small v-if="context"> / </small></template>{{ navigation.layer.value?.label() }}</strong>
        <button type="button" class="metadata-editor-icon" :aria-label="t('Metadata.editor.close')" @click="navigation.close()"><AIcon type="CloseOutlined" /></button>
      </header>
      <EditorPath :entries="navigation.layers.value" @navigate="navigation.returnTo($event)" />
      <div class="metadata-editor-pages"><section :ref="navigation.target" class="metadata-editor-stage" :class="{'is-back':navigation.direction.value==='back'}" /></div>
      <footer class="metadata-editor-footer"><a-tooltip :title="t('Metadata.editor.draft')"><button type="button" class="metadata-editor-icon" :aria-label="t('Metadata.editor.draft')"><AIcon type="InfoCircleOutlined" /></button></a-tooltip><a-button type="text" :loading="navigation.busy.value" @click="navigation.finish">{{ t(parents.length?'Metadata.editor.doneBack':'Metadata.editor.doneRoot') }}</a-button></footer>
      </div>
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
const frame=ref<HTMLElement>(),frameHeight=ref<number>()
const parents=computed(()=>navigation.layers.value.slice(0,-1)),parent=computed(()=>parents.value.at(-1)),panel=computed(()=>surface.value?.element)
watch(navigation.layer,(next,previous)=>{if(!next)frameHeight.value=undefined;else if(previous&&!frameHeight.value){const height=frame.value?.getBoundingClientRect().height;if(height)frameHeight.value=height}},{flush:'sync'})
watch(()=>surface.value?.ready,ready=>{if(ready)navigation.focus()},{flush:'post'})
useEditorDismiss({active:computed(()=>!!navigation.current.value),panel,anchor:()=>navigation.anchor.value||display.value,trigger:()=>navigation.anchor.value,dismiss:restoreFocus=>{if(restoreFocus&&navigation.path.value.length>1)navigation.back();else navigation.close(restoreFocus)}})
</script>
<style scoped>
.metadata-editor-display {display:block;min-width:0;width:100%}
.metadata-editor-popover {container:metadata-stack / inline-size;display:flex;width:min(560px,calc(100vw - 32px));max-height:inherit;min-height:0;color:var(--ink-1,#262626);font-size:14px;line-height:22px}
.metadata-editor-page {position:relative;display:flex;flex-direction:column;flex:1;min-width:0;min-height:0;background:var(--jet-theme-bg-container,#fff)}
.has-parent .metadata-editor-page {box-shadow:-4px 0 8px -4px rgb(0 0 0 / 20%)}
.metadata-editor-parents {display:flex;flex:none;align-self:stretch;background:var(--jet-theme-bg-layout,#fafafa)}
.metadata-editor-parent {display:flex;flex-direction:column;align-items:center;gap:12px;width:28px;min-height:0;padding:12px 0;border:0;background:none;color:var(--ink-2,#595959);font:inherit;font-size:12px;line-height:20px;cursor:pointer}
.metadata-editor-parent:not(:last-child) {color:var(--ink-3,#8c8c8c);background:var(--line,#e8e8e8)}
.metadata-editor-parent>.anticon {flex:none;font-size:12px}
.metadata-editor-parent>span {min-height:0;overflow:hidden;writing-mode:vertical-rl;text-overflow:ellipsis;white-space:nowrap}
.metadata-editor-parent:hover {background:var(--jet-theme-primary-1,#e6f4ff);color:var(--jet-theme-primary,#1677ff)}
.metadata-editor-parent:focus-visible {outline:2px solid var(--jet-theme-primary,#1677ff);outline-offset:-2px}
@container metadata-stack (max-width:400px){.metadata-editor-parent:not(:last-child) {display:none}}
.metadata-editor-heading {display:flex;align-items:center;gap:4px;flex:none;min-height:40px;padding:4px 8px;border-bottom:1px solid var(--line,#e8e8e8)}
.metadata-editor-heading strong {flex:1;min-width:0;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.metadata-editor-heading small {font-size:12px;font-weight:400;color:var(--ink-2,#595959)}
.metadata-editor-back {display:inline-flex;align-items:center;gap:4px;flex:0 1 auto;max-width:45%;min-width:28px;min-height:28px;margin-inline-end:8px;padding:0 4px;border:0;border-radius:2px;background:none;color:var(--ink-2,#595959);font:inherit;font-size:12px;line-height:20px;cursor:pointer}
.metadata-editor-back>span {min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.metadata-editor-back>.anticon {flex:none;font-size:12px}
.metadata-editor-back:hover {color:var(--jet-theme-primary,#1677ff);background:var(--jet-theme-primary-1,#e6f4ff)}
.metadata-editor-back:focus-visible {outline:2px solid var(--jet-theme-primary,#1677ff);outline-offset:1px}
.metadata-editor-icon {display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;padding:0;border:0;background:none;color:var(--ink-2,#595959);font-size:14px;cursor:pointer}
.metadata-editor-icon:hover {background:var(--jet-theme-primary-1,#e6f4ff)}
.metadata-editor-pages {position:relative;display:flex;flex:1;min-width:0;min-height:0;overflow:hidden}
.metadata-editor-stage {position:relative;flex:1;min-height:0;padding:8px 12px;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;--metadata-layer-enter:100%;--metadata-layer-leave:-24%;--metadata-layer-enter-z:2;--metadata-layer-leave-z:1}
.metadata-editor-stage.is-back {--metadata-layer-enter:-24%;--metadata-layer-leave:100%;--metadata-layer-enter-z:1;--metadata-layer-leave-z:2}
.metadata-editor-footer {display:flex;align-items:center;justify-content:flex-end;gap:8px;flex:none;padding:4px 8px;border-top:1px solid var(--line,#e8e8e8)}
.metadata-editor-footer>span {flex:1;color:var(--ink-2,#595959);font-size:12px}
.metadata-editor-footer :deep(.ant-btn) {height:28px;padding:0 8px;font-size:14px}
.metadata-editor-footer>.ant-tooltip-open,.metadata-editor-footer>.metadata-editor-icon {margin-inline-end:auto}
</style>
