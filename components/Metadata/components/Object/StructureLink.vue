<template>
  <button v-if="object" type="button" class="metadata-structure-link" data-field-focus="structure" :aria-label="label" :aria-description="preview || t('Metadata.field.empty')" @click="emit('configure',$event)"><code aria-hidden="true">{{ value?.type==='array'?'[{}]':'{}' }}</code><span class="metadata-structure-preview" :title="preview || t('Metadata.field.empty')">{{ preview || t('Metadata.field.empty') }}</span><span v-if="count" class="metadata-structure-count">{{ t('ThingModelEditor.objectFields',{count}) }}</span><span class="metadata-structure-action">{{ t('ThingModelEditor.edit') }}</span><AIcon type="RightOutlined" aria-hidden="true" /></button>
</template>
<script setup lang="ts">
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {i18nText} from '@jetlinks-web-core/components/I18n'
import {fieldObjectType} from './useFieldTree'
import type {MetadataItem} from '../../../../views/device/Product/typings'
const props=defineProps<{value?:MetadataItem['valueType']}>()
const emit=defineEmits<{configure:[event:MouseEvent]}>()
const {t,locale}=useI18n(),object=computed(()=>fieldObjectType({valueType:props.value}))
const count=computed(()=>object.value?.properties?.length||0)
const preview=computed(()=>{
  const fields:MetadataItem[]=object.value?.properties||[]
  const names=fields.slice(0,3).map(field=>i18nText(field.name,field.expands?.i18nMessages?.name,locale.value)||field.id||t('ThingModelEditor.newItem'))
  return [...names,...(fields.length>3?['…']:[])].join(', ')
})
const label=computed(()=>t('Metadata.field.editNamed',{name:props.value?.type==='array'?t('Metadata.editor.arrayItem',{name:t('Metadata.field.children')}):t('Metadata.field.children')}))
</script>
<style scoped>
.metadata-structure-link {display:flex;align-items:center;gap:6px;width:100%;min-width:0;max-width:100%;min-height:28px;padding:0 4px;border:0;border-radius:2px;background:none;color:var(--ink-2,#595959);font:inherit;font-size:12px;line-height:20px;text-align:start;cursor:pointer}
.metadata-structure-link>code {flex:none;font-size:12px;color:var(--ink-3,#8c8c8c)}
.metadata-structure-preview {flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.metadata-structure-count {flex:none;color:var(--ink-2,#595959)}
.metadata-structure-action {flex:none;color:var(--ink-2,#595959)}
.metadata-structure-link>.anticon {flex:none;font-size:12px;color:var(--ink-3,#8c8c8c)}
.metadata-structure-link:hover {background:var(--jet-theme-primary-1,#e6f4ff);color:var(--jet-theme-primary,#1677ff)}
.metadata-structure-link:focus-visible {outline:2px solid var(--jet-theme-primary,#1677ff);outline-offset:2px}
</style>
