<template>
  <CoreEditor ref="editor" v-bind="$attrs" :data-source="dataSource" :columns="columns" :context="coreContext" :saving="saving" :save-status="saveStatus" @update:data-source="emit('update:dataSource',$event)" @change="emit('change')" @save="emit('save')">
    <template v-for="(_,name) in $slots" #[name]="slotProps"><slot :name="name" v-bind="slotProps || {}" /></template>
  </CoreEditor>
</template>
<script setup lang="ts">
import {computed,provide,ref} from 'vue'
import {useI18n} from 'vue-i18n'
import CoreEditor from '@jetlinks-web-core/components/Metadata/SectionEditor/index.vue'
import {METADATA_HELP_CODE} from '@jetlinks-web-core/components/Metadata/consts'
import {deviceMetadataContext} from './context'
import type {ThingModelColumn,ThingModelContext,ThingModelItem,ThingModelSaveStatus} from './types'
defineOptions({inheritAttrs:false})
const props=defineProps<{dataSource:ThingModelItem[];columns?:ThingModelColumn[];context:ThingModelContext;saving?:boolean;saveStatus?:ThingModelSaveStatus}>()
const emit=defineEmits<{'update:dataSource':[value:ThingModelItem[]];change:[];save:[]}>()
const {t}=useI18n(),editor=ref<InstanceType<typeof CoreEditor>>()
const coreContext=computed(()=>deviceMetadataContext(props.context,t))
provide(METADATA_HELP_CODE,'device/Product')
defineExpose({
  validate:()=>editor.value?.validate(),
  accept:(value?:ThingModelItem[])=>editor.value?.accept(value),
  discard:()=>editor.value?.discard(),
  close:()=>editor.value?.close(),
  replace:(value:ThingModelItem[])=>editor.value?.replace(value),
  restoreItem:(item:ThingModelItem)=>editor.value?.restoreItem(item),
  jumpToError:(target:number|string)=>editor.value?.jumpToError(target),
  jumpNextError:()=>editor.value?.jumpNextError(),
  dirty:computed(()=>editor.value?.dirty||false),
  dirtyCount:computed(()=>editor.value?.dirtyCount||0),
  validationSummary:computed(()=>editor.value?.validationSummary),
})
</script>
