<template>
  <div class="model-definition">
    <p v-if="!detailsOnly || summary"><template v-if="!detailsOnly">{{ typeNames[value?.type] || value?.type || t('ThingModelEditor.typeUnset') }}</template><span v-if="summary">{{ detailsOnly?'':' · ' }}{{ summary }}</span></p>
    <dl v-if="value?.type==='boolean'"><dt>{{ value.trueText }}</dt><dd>{{ String(value.trueValue ?? '—') }}</dd><dt>{{ value.falseText }}</dt><dd>{{ String(value.falseValue ?? '—') }}</dd></dl>
    <dl v-else-if="value?.type==='enum'"><template v-for="(element,index) in value.elements" :key="index"><dt>{{ element.text || '—' }}</dt><dd>{{ String(element.value ?? '—') }}</dd></template></dl>
    <FieldTree v-else-if="value?.type==='object'" :value="value.properties||[]" kind="properties" readonly><template #details="{record}"><ModelDefinition v-if="!fieldObjectType(record)" :value="record.valueType" :unit-options="unitOptions" details-only /></template></FieldTree>
    <ModelDefinition v-else-if="value?.type==='array'" :value="value.elementType" :unit-options="unitOptions" />
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import FieldTree from '../Metadata/components/Object/FieldTree.vue'
import { fieldObjectType } from '../Metadata/components/Object/useFieldTree'
import { getTypeMap } from '../Metadata/components/Type/data'
import { modelTypeSummary } from './model'
import type { ThingModelContext } from './types'
const props = defineProps<{ value?: Record<string, any>; unitOptions?: ThingModelContext['unitOptions']; detailsOnly?:boolean }>()
const { t } = useI18n(),
  typeNames = computed(()=>getTypeMap(t))
const summary = computed(() =>
  [...modelTypeSummary(props.value, t, props.unitOptions), props.value?.format, props.value?.bodyType]
    .filter((value) => value !== undefined && value !== '')
    .join(' · ')
)
</script>
<style scoped>
.model-definition { min-width:0; overflow-wrap:anywhere; }
.model-definition p { color:var(--ink-2,#595959); margin:4px 0 8px; }
.model-definition dl { display:grid; grid-template-columns:minmax(80px,1fr) 2fr; gap:8px 16px; max-width:600px; }
.model-definition dd { margin:0; }
</style>
