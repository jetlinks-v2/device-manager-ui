<template>
  <button v-if="object" type="button" class="metadata-structure-link" data-field-focus="structure" :aria-label="label" @click="emit('configure',$event)"><AIcon type="PartitionOutlined" aria-hidden="true" /><span>{{ label }}</span><AIcon type="RightOutlined" aria-hidden="true" /></button>
</template>
<script setup lang="ts">
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {fieldObjectType} from './useFieldTree'
import type {MetadataItem} from '../../../../views/device/Product/typings'
const props=defineProps<{value?:MetadataItem['valueType']}>()
const emit=defineEmits<{configure:[event:MouseEvent]}>()
const {t}=useI18n(),object=computed(()=>fieldObjectType({valueType:props.value}))
const label=computed(()=>t(props.value?.type==='array'?'Metadata.field.configureItems':'Metadata.field.configureChildren',{count:object.value?.properties?.length||0}))
</script>
<style scoped>
.metadata-structure-link {display:inline-flex;align-items:center;gap:6px;max-width:100%;min-height:28px;padding:0 4px;border:0;border-radius:2px;background:none;color:var(--ink-2,#595959);font:inherit;font-size:12px;line-height:20px;text-align:start;cursor:pointer}
.metadata-structure-link>span {min-width:0;overflow-wrap:anywhere}
.metadata-structure-link>.anticon {flex:none;font-size:12px;color:var(--ink-3,#8c8c8c)}
.metadata-structure-link:hover {background:var(--jet-theme-primary-1,#e6f4ff);color:var(--jet-theme-primary,#1677ff)}
.metadata-structure-link:focus-visible {outline:2px solid var(--jet-theme-primary,#1677ff);outline-offset:2px}
</style>
