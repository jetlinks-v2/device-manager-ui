<template>
  <div v-if="editing || description" class="metadata-field-description">
    <span class="metadata-field-description-label">{{ t('Base.columns.448718-29') }}</span>
    <I18nTextEditable v-if="editing" mode="form" style="width:100%" v-model:value="record.description" v-model:i18n-messages="record.expands.i18nMessages" field="description" :label="t('Base.columns.448718-29')" :placeholder="t('ThingModelEditor.addDescription')" textarea :text-style="{width:'100%','--input-editable-height':'28px'}" :i18n-max-length="200" />
    <p v-else>{{ description }}</p>
  </div>
</template>
<script setup lang="ts">
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {I18nTextEditable,i18nText} from '@jetlinks-web-core/components/I18n'
import type {MetadataItem} from '../../../../views/device/Product/typings'
const props=defineProps<{record:MetadataItem;editing?:boolean}>()
const {t,locale}=useI18n()
const description=computed(()=>i18nText(props.record.description,props.record.expands?.i18nMessages?.description,locale.value))
</script>
<style scoped>
.metadata-field-description {display:grid;grid-template-columns:minmax(40px,max-content) minmax(0,1fr);gap:8px;min-width:0;color:var(--ink-2,#595959);font-size:12px;line-height:20px}
.metadata-field-description-label {min-width:0;max-width:88px;line-height:20px;overflow-wrap:anywhere}
.metadata-field-description > p {min-width:0;min-height:28px;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
</style>
