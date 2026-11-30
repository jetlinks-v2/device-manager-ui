<template>
  <div class="model-definition">
    <p>{{ typeNames[value?.type] || value?.type || '—' }}<span v-if="summary"> · {{ summary }}</span></p>
    <dl v-if="value?.type==='boolean'"><dt>{{ value.trueText }}</dt><dd>{{ String(value.trueValue ?? '—') }}</dd><dt>{{ value.falseText }}</dt><dd>{{ String(value.falseValue ?? '—') }}</dd></dl>
    <dl v-else-if="value?.type==='enum'"><template v-for="(element,index) in value.elements" :key="index"><dt>{{ element.text || '—' }}</dt><dd>{{ String(element.value ?? '—') }}</dd></template></dl>
    <div v-else-if="value?.type==='object'" class="model-object"><article v-for="(field,index) in value.properties" :key="index"><strong>{{ i18nText(field.name,field.expands?.i18nMessages?.name,locale) }}</strong><code>{{ field.id }}</code><ModelDefinition v-if="level<4" :value="field.valueType" :level="level+1" :unit-options="unitOptions" /></article><span v-if="!value.properties?.length">{{ t('ThingModelEditor.noParameters') }}</span></div>
    <ModelDefinition v-else-if="value?.type==='array' && level<4" :value="value.elementType" :level="level+1" :unit-options="unitOptions" />
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { i18nText } from '@jetlinks-web-core/components/I18n'
import { getTypeMap } from '../Metadata/components/Type/data'
import { modelTypeSummary } from './model'
import type { ThingModelContext } from './types'
const props = withDefaults(defineProps<{ value?: Record<string, any>; level?: number; unitOptions?: ThingModelContext['unitOptions'] }>(), { level: 1 })
const { t, locale } = useI18n(),
  typeNames = getTypeMap() as Record<string, string>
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
.model-object { padding-inline-start:16px; border-inline-start:2px solid var(--line,#e8e8e8); }
.model-object article + article { margin-top:12px; }
.model-object code { margin-inline-start:8px; color:var(--ink-3,#8c8c8c); }
</style>
