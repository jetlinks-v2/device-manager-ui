<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { i18nText, type I18nMessages } from '@jetlinks-web-core/components/I18n'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'
import type { ObjectCatalogEntry } from '@jetlinks-web-core/api/relation-objects'
import { useCatalogFieldSources } from '../hooks/useCatalogFieldSources'

const props = defineProps<{ column: string; entry: ObjectCatalogEntry; stateLabel?: string; metric?: boolean; stateful?: boolean }>()
const { t, locale } = useI18n()
const intent = computed(() => props.stateLabel === undefined
  ? t(props.metric ? 'LatestValue.intent.metric' : 'LatestValue.intent.currentValue', { field: i18nText(props.entry.i18nName || props.entry.name,
    (props.entry.metadata.expands as { i18nMessages?: I18nMessages } | undefined)?.i18nMessages?.name, String(locale.value)) })
  : t('LatestValue.help.durationIntent', { state: props.stateLabel }))
const { sources, loading, error, hasMore, loaded, loadMore } = useCatalogFieldSources(props.column, props.entry)
const grouped = computed(() => props.column.startsWith('semantic.group.'))
const expanded = ref(new Set<string>())
const toggle = (id: string, event: Event) => {
  if ((event.target as HTMLDetailsElement).open) expanded.value.add(id)
  else expanded.value.delete(id)
}
const revision = ref(0)
onScopeDispose(moduleRegistry.onChange(() => { revision.value++ }))
const presenters = computed(() => {
  void revision.value
  return Object.assign({}, ...[...moduleRegistry.getAllModules().values()].map(module => module.catalogFieldHelp))
})
const helpSources = computed(() => sources.value.filter(source => presenters.value[source.thingType]))
const multiple = computed(() => grouped.value && (helpSources.value.length > 1 || hasMore.value))
onMounted(() => { if (grouped.value) void loadMore() })
</script>

<template>
  <div class="catalog-field-help">
    <p class="catalog-field-help__intent">{{ intent }}</p>
    <template v-if="stateLabel !== undefined">
      <p class="catalog-field-help__hint">{{ t('LatestValue.help.durationMeaning') }}</p>
      <p class="catalog-field-help__hint">{{ t('LatestValue.help.durationExample', { state: stateLabel }) }}</p>
    </template>
    <template v-else>
      <p v-if="metric" class="catalog-field-help__hint">{{ t('LatestValue.help.metricPeriod') }}</p>
      <p v-if="stateful" class="catalog-field-help__hint">{{ t('LatestValue.help.stateTimes') }}</p>
      <p class="catalog-field-help__hint">{{ t('LatestValue.help.sameRecord') }}</p>
    </template>
    <component :is="multiple ? 'details' : 'section'" v-for="source in helpSources" :key="source.id" class="catalog-field-help__source" @toggle="(event: Event) => toggle(source.id, event)">
      <component :is="multiple ? 'summary' : 'h4'" class="catalog-field-help__title">{{ source.objectName || source.i18nName || source.name }}</component>
      <template v-if="!multiple || expanded.has(source.id)">
        <component :is="presenters[source.thingType]" :entry="source" />
      </template>
    </component>
    <p v-if="error" role="status" class="catalog-field-help__hint">{{ t('LatestValue.help.failed') }} <a-button type="link" size="small" @click="loadMore">{{ t('LatestValue.help.retry') }}</a-button></p>
    <p v-else-if="loaded && !sources.length" class="catalog-field-help__hint">{{ t('LatestValue.help.empty') }}</p>
    <span v-if="loading" role="status" class="catalog-field-help__hint">{{ t('LatestValue.help.loading') }}</span>
    <a-button v-else-if="hasMore && !error" type="link" size="small" @click="loadMore">{{ t('LatestValue.more') }}</a-button>
  </div>
</template>

<style scoped>
.catalog-field-help { display: grid; gap: 8px; }
.catalog-field-help__intent { margin: 0; }
.catalog-field-help__hint { margin: 0; color: var(--ant-color-text-secondary, #666); font-size: 12px; }
.catalog-field-help__title { margin: 0 0 8px; font-size: inherit; font-weight: 500; }
.catalog-field-help__source > summary { cursor: pointer; padding: 4px 0; }
.catalog-field-help__source[open] > summary { margin-bottom: 8px; }
</style>
