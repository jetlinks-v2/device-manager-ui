<template>
  <div class="metadata-field-preview" :class="{'is-readonly':readonly}"><FieldIdentity :record="record" :fallback-name="fallbackName" :editable="!readonly" :inputs="inputs" @edit="(event,focus)=>emit('edit',event,focus)" /></div>
</template>
<script setup lang="ts">
import FieldIdentity from './FieldIdentity.vue'
import type {MetadataItem,MetadataType} from '../../../../views/device/Product/typings'
import type {MetadataFieldFocus} from '../editorNavigation'
defineProps<{record:MetadataItem;kind:MetadataType;readonly?:boolean;inputs?:boolean;fallbackName?:string}>()
const emit=defineEmits<{edit:[event:MouseEvent,focus:MetadataFieldFocus]}>()
</script>
<style scoped>
.metadata-field-preview {display:block;flex:1;min-width:0;width:100%}
</style>
