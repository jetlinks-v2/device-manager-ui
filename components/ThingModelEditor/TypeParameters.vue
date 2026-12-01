<template>
  <a-form ref="form" layout="horizontal" :label-col="{flex:'none'}" :wrapper-col="{flex:'auto'}" :colon="false" label-align="left" :model="formModel" class="model-type-parameters" :class="{'is-complex':['enum','object','array'].includes(value.type)}">
    <template v-if="['int','long','float','double'].includes(value.type)">
      <a-form-item class="model-parameter-unit" :label="t('Double.index.192428-0')" :tooltip="t('ThingModelEditor.help.unit')" name="unit" :rules="[{max:64}]"><UnitSelect v-model:value="value.unit" inline /></a-form-item>
      <ScaleItem v-if="['float','double'].includes(value.type)" v-model:value="value.scale" :tooltip="t('ThingModelEditor.help.scale')" class="model-parameter-number" inline />
    </template>
    <StringItem v-else-if="['string','password'].includes(value.type)" :value="value.maxLength ?? value.expands?.maxLength" :tooltip="t('ThingModelEditor.help.maxLength')" class="model-parameter-number" inline @update:value="setMaxLength" />
    <DateItem v-else-if="value.type==='date'" v-model:value="value.format" :tooltip="t('ThingModelEditor.help.date')" class="model-parameter-date" inline />
    <FileType v-else-if="value.type==='file'" v-model:value="value.bodyType" />
    <BooleanItem v-else-if="value.type==='boolean'" :value="booleanValue" class="model-parameter-wide" name="boolean" inline @update:value="setBoolean" />
    <EnumItem v-else-if="value.type==='enum'" ref="nested" v-model:value="value.elements" />
    <div v-else-if="value.type==='object'" class="model-complex"><ObjectItem ref="nested" v-model:value="value.properties" :type="kind" :level="level" /></div>
    <template v-else-if="value.type==='array'">
      <a-form-item :label="t('Array.index.399995-0')" required><TypeSelect v-model:value="value.elementType" class="inline-edit-surface" :bordered="false" :filter="level>=3?['object','array']:[]" /></a-form-item>
      <TypeParameters v-if="value.elementType?.type && level<=3" ref="nested" :value="value.elementType" :kind="kind" :level="level+1" />
    </template>
    <p v-else class="model-type-placeholder">{{ t('ThingModelEditor.selectType') }}</p>
  </a-form>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { FormInstance } from 'ant-design-vue'
import { TypeSelect, UnitSelect } from '../Metadata'
import ScaleItem from '../Metadata/components/Double/ScaleItem.vue'
import StringItem from '../Metadata/components/String/Item.vue'
import DateItem from '../Metadata/components/Date/Item.vue'
import FileType from '../Metadata/components/File/Type.vue'
import BooleanItem from '../Metadata/components/Boolean/Item.vue'
import EnumItem from '../Metadata/components/Enum/Item.vue'
import ObjectItem from '../Metadata/components/Object/Item.vue'
import type { MetadataType } from '../../views/device/Product/typings'
const props = withDefaults(defineProps<{ value: Record<string, any>; kind: MetadataType; level?: number }>(), {
  level: 2,
})
const { t } = useI18n(),
  form = ref<FormInstance>(),
  nested = ref<{ validate: () => Promise<unknown> }>()
const booleanKeys = ['trueText', 'trueValue', 'falseText', 'falseValue'] as const
const booleanValue = computed(() => Object.fromEntries(booleanKeys.map((key) => [key, props.value[key]])))
const formModel = computed(() => ({ ...props.value, boolean: booleanValue.value }))
function setBoolean(value: Record<string, unknown>) {
  for (const key of booleanKeys) props.value[key] = value[key]
}
function setMaxLength(value: number) {
  props.value.expands = { ...props.value.expands, maxLength: value }
  if ('maxLength' in props.value) props.value.maxLength = value
}
async function validate() {
  await form.value?.validate()
  if (nested.value) {
    const result = await nested.value.validate()
    if (result === false) throw new Error(t('ThingModelEditor.invalidParameters'))
  }
  return true
}
defineExpose({ validate })
</script>
<style scoped>
.model-type-parameters {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));align-items:start;gap:12px 20px;min-width:0;max-width:640px}
.model-type-parameters.is-complex {display:block;max-width:none}
.model-type-parameters :deep(.ant-form-item) {margin-bottom:0;min-width:0;max-width:100%}
.model-type-parameters > :deep(.ant-form-item > .ant-form-item-row) {display:grid;grid-template-columns:minmax(64px,88px) minmax(100px,1fr);column-gap:12px;align-items:start}
.model-type-parameters :deep(.ant-form-item-label) {padding:0;max-width:128px;white-space:normal;text-align:start}
.model-type-parameters :deep(.ant-form-item-label > label) {font-size:12px;color:var(--ink-3,#8c8c8c)}
.model-type-parameters :deep(.ant-form-item-control) {min-width:0}
.model-parameter-wide {grid-column:1 / -1}
.model-type-parameters :deep(.ant-input-number),.model-type-parameters :deep(.ant-select) {width:100%;min-width:100px}
.model-type-parameters > :deep(*) { min-width:0; }
.model-complex {overflow:auto}
.model-type-placeholder { color:var(--ink-3,#8c8c8c); }
</style>
