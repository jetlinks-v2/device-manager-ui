<template>
  <section
    class="catalog"
    :aria-label="title"
    :aria-busy="loading"
  >
    <header class="catalog-heading">
      <h4>{{ title }}</h4>
      <span
        v-if="!loading && !failed"
        role="status"
      >
        {{ t('AgentMapping.results', { n: total }) }}
      </span>
    </header>
    <div class="catalog-search">
      <ConditionFilter
        v-model="editorTerms"
        :fields="fields"
        :placeholder="placeholder"
        @change="search"
      />
    </div>
    <a-spin
      :spinning="loading"
      wrapper-class-name="catalog-results"
    >
      <a-alert
        v-if="failed"
        type="error"
        show-icon
        :message="failed"
      >
        <template #action>
          <a-button
            size="small"
            @click="revision++"
          >
            {{ t('AgentMapping.retry') }}
          </a-button>
        </template>
      </a-alert>
      <div
        v-else-if="items.length"
        class="catalog-list"
        :class="{ scopes: kind === 'collector' }"
      >
        <SelectableListCard
          v-for="item in items"
          :key="item.id"
          :active="selected === item.id"
          :disabled="loading"
          class="catalog-row"
          @click="emit('pick', item)"
        >
          <span class="object-icon"><AIcon :type="icon" /></span>
          <span class="object-name">
            <strong :title="item.name">{{ item.name || item.id }}</strong>
            <span
              v-if="kind === 'collector' && (item.channelName || item.channelId || item.provider)"
              class="collector-context"
            >
              <small v-if="item.channelName || item.channelId">
                {{ t('AgentMapping.channel') }}: {{ item.channelName || item.channelId }}
              </small>
              <small v-if="item.provider">{{ t('AgentMapping.protocol') }}: {{ item.provider }}</small>
            </span>
            <small :title="item.id">
              <template v-if="item.pointKey && item.pointKey !== item.id">{{ t('AgentMapping.pointKey') }}: {{ item.pointKey }} · </template>
              ID: {{ item.id }}
            </small>
          </span>
          <small
            v-if="kind === 'collector' && item.pointNumber != null"
            class="count"
          >
            {{ t('AgentMapping.points', { n: item.pointNumber }) }}
          </small>
          <a-tag
            v-if="current === item.id"
            color="green"
          >
            {{ t('AgentMapping.current') }}
          </a-tag>
          <a-tag
            v-if="kind === 'point' && item.name === targetName"
            color="blue"
          >
            {{ t('AgentMapping.same') }}
          </a-tag>
          <AIcon
            v-if="kind !== 'point' || selected === item.id"
            :type="kind === 'point' ? 'CheckCircleFilled' : 'RightOutlined'"
            class="choice-icon"
          />
          <span
            v-else
            class="radio-mark"
            aria-hidden="true"
          />
        </SelectableListCard>
      </div>
      <CloudEmpty
        v-else-if="!loading"
        :description="t(gateway === null && kind === 'collector' ? 'AgentMapping.empty.localCollector' : `AgentMapping.empty.${kind}`)"
        :search="Boolean(terms.length)"
      />
      <div
        v-else
        class="catalog-placeholder"
      />
    </a-spin>
    <CorePagination
      v-if="!failed && (total > DEFAULT_PAGE_SIZE || page > 1)"
      v-model:current="page"
      v-model:page-size="pageSize"
      :total="total"
      :disabled="loading"
      size="small"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CorePagination, SelectableListCard } from '@jetlinks-web-core/components'
import ConditionFilter, {
  type ConditionFilterChangePayload,
  type ConditionFilterTerm
} from '@jetlinks-web-core/components/ConditionFilter'
import { DEFAULT_PAGE_SIZE } from '@jetlinks-web-core/components/CorePagination/defaults'
import { searchFields } from './search'
import { catalog, rankedPointPages, type CatalogItem } from './mapping'

const props = defineProps<{
  kind: 'collector' | 'point'
  gateway: string | null
  collector: string
  selected?: string
  current?: string
  targetName?: string
}>()
const emit = defineEmits<{ pick: [item: CatalogItem] }>()
const { t } = useI18n()
const title = computed(() => t(`AgentMapping.pick.${props.kind}`))
const contextSearch = ref(false)
const placeholder = computed(() => {
  if (props.kind === 'point') return t('AgentMapping.pointSearch')
  return t(contextSearch.value ? 'AgentMapping.collectorSearch' : 'AgentMapping.sourceSearch')
})
const icon = computed(() => (props.kind === 'point' ? 'AimOutlined' : 'ClusterOutlined'))
const fields = computed(() => searchFields(props.kind, t, contextSearch.value))
const editorTerms = ref<ConditionFilterTerm[]>([]),
  terms = shallowRef<ConditionFilterTerm[]>([])
const page = ref(1),
  pageSize = ref(DEFAULT_PAGE_SIZE),
  revision = ref(0)
const items = shallowRef<CatalogItem[]>([]),
  total = ref(0),
  loading = ref(true),
  failed = ref('')
function search(query: ConditionFilterChangePayload) {
  page.value = 1
  terms.value = query.terms
}
// 换搜索条件、来源或页容量时重新确定排序范围；普通翻页保留同名分区的边界。
const requestPage = computed(() => {
  const { kind, gateway, collector, targetName } = props
  const size = pageSize.value,
    filter = terms.value
  return kind === 'point' && targetName
    ? rankedPointPages(gateway, collector, targetName, size, filter)
    : (index: number) => catalog(kind, gateway, collector, index, size, filter)
})
watch(
  [requestPage, page, revision],
  async ([fetch, pageNumber], _, onCleanup) => {
    let active = true
    onCleanup(() => {
      active = false
    })
    loading.value = true
    failed.value = ''
    items.value = []
    try {
      const result = await fetch(pageNumber - 1)
      if (!active) return
      contextSearch.value = props.kind === 'collector' && props.gateway !== null && result.collectorContextSearch === true
      total.value = result.total
      const last = Math.max(1, Math.ceil(result.total / pageSize.value))
      if (page.value > last) {
        page.value = last
        return
      }
      items.value = result.data
    } catch (error) {
      if (active) failed.value = (error instanceof Error && error.message) || t(props.gateway === null ? 'AgentMapping.localLoadFailed' : 'AgentMapping.loadFailed')
    } finally {
      if (active) loading.value = false
    }
  },
  { immediate: true }
)
</script>

<style scoped>
.catalog {
  display: flex;
  flex-direction: column;
  flex: 1;
  gap: var(--space-2);
  min-width: 0;
  min-height: 0;
  container: source-catalog / inline-size;
}
.catalog-search {
  flex: none;
  min-width: 0;
}
.catalog-results {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
}
.catalog-list {
  display: grid;
  align-content: start;
  min-width: 0;
}
.radio-mark {
  width: 14px;
  height: 14px;
  flex: none;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
}
.catalog-heading,
.catalog-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.catalog-heading {
  justify-content: space-between;
  color: var(--ink-2);
}
h4 {
  color: var(--ink-1);
  margin: 0;
  font-size: 15px;
}
.catalog-list {
  gap: 2px;
}
.catalog-row:not([aria-pressed='true']) {
  border-bottom-color: var(--line);
}
.scopes {
  gap: 8px;
}
.scopes .catalog-row:not([aria-pressed='true']) {
  border-color: var(--line);
}
@container source-catalog (min-width: 38rem) {
  .scopes {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container mapping (max-width: 700px) {
  .catalog-results {
    max-height: 42dvh;
  }
}
.object-name {
  display: grid;
  min-width: 0;
  flex: 1;
}
.collector-context {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
}
.object-name strong,
.object-name small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.count,
.object-name small,
.choice-icon {
  color: var(--ink-2);
}
.object-icon {
  color: var(--accent);
  background: var(--accent-soft);
  padding: 8px;
  border-radius: var(--r-2);
  line-height: 1;
}
.catalog-row[aria-pressed='true'] .choice-icon {
  color: var(--accent);
}
.catalog-placeholder {
  min-height: 90px;
}
</style>
