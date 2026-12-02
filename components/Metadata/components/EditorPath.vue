<template>
  <nav class="metadata-editor-path" :aria-label="t('Metadata.editor.path')">
    <div v-for="compact in [false,true]" :key="String(compact)" class="metadata-editor-trail" :class="compact?'is-compact':'is-full'">
      <template v-if="compact&&entries.length>2"><a-dropdown :trigger="['click']"><button type="button" class="metadata-path-overflow" :aria-label="t('Metadata.editor.path')"><AIcon type="EllipsisOutlined" /></button><template #overlay><a-menu><a-menu-item v-for="entry in entries.slice(0,-2)" :key="entry.id" @click="emit('navigate',entry)">{{ entry.label() }}</a-menu-item></a-menu></template></a-dropdown><AIcon class="metadata-path-divider" type="RightOutlined" /></template>
      <template v-for="(entry,index) in compact?entries.slice(-2):entries" :key="entry.id"><AIcon v-if="index" class="metadata-path-divider" type="RightOutlined" /><span v-if="entry===entries[entries.length-1]" class="metadata-path-current" aria-current="location" :title="entry.label()">{{ entry.label() }}</span><button v-else type="button" class="metadata-path-parent" :title="t('Metadata.editor.backTo',{name:entry.label()})" @click="emit('navigate',entry)">{{ entry.label() }}</button></template>
    </div>
  </nav>
</template>
<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import type {MetadataEditorEntry} from './editorNavigation'
defineProps<{entries:MetadataEditorEntry[]}>()
const emit=defineEmits<{navigate:[entry:MetadataEditorEntry]}>()
const {t}=useI18n()
</script>
<style scoped>
.metadata-editor-path {container:metadata-path / inline-size;min-width:0;padding:4px 12px;border-bottom:1px solid var(--line,#e8e8e8);background:var(--jet-theme-bg-layout,#fafafa)}
.metadata-editor-trail {display:flex;align-items:center;gap:6px;min-width:0;min-height:28px;font-size:12px;line-height:20px}
.metadata-editor-trail.is-compact {display:none}
.metadata-path-parent,.metadata-path-current {flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.metadata-path-parent,.metadata-path-overflow {border:0;border-radius:2px;background:none;color:var(--ink-2,#595959);font:inherit;text-align:start;cursor:pointer}
.metadata-path-parent {padding:4px 2px}
.metadata-path-parent:hover,.metadata-path-overflow:hover {color:var(--jet-theme-primary,#1677ff);background:var(--jet-theme-primary-1,#e6f4ff)}
.metadata-path-current {color:var(--ink-1,#262626);font-weight:500}
.metadata-path-divider {flex:none;color:var(--ink-3,#8c8c8c);font-size:10px}
.metadata-path-overflow {flex:none;width:28px;height:28px;padding:0;text-align:center}
@container metadata-path (max-width:440px){.metadata-editor-trail.is-full {display:none}.metadata-editor-trail.is-compact {display:flex}}
</style>
