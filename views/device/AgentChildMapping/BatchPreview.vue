<template>
  <section
    class="preview"
    :aria-busy="loading"
  >
    <header>
      <h4>{{ t('AgentMapping.preview') }}</h4>
      <span>{{ t('AgentMapping.previewHint') }}</span>
    </header>
    <a-spin :spinning="loading">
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
      <template v-else-if="!loading">
        <ChipGroup
          v-model="filter"
          :options="groupOptions"
          style-variant="inline"
          class="groups"
          role="group"
          :aria-label="t('AgentMapping.result')"
        />
        <a-table
          :data-source="rows"
          :columns="columns"
          :pagination="false"
          row-key="id"
          size="small"
          :scroll="{ x: 565 }"
        >
          <template #emptyText><CloudEmpty :description="t('AgentMapping.emptyPreview')" /></template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'use'">
              <a-checkbox
                v-if="record.kind === 'one'"
                :checked="!!selected.get(record.id)"
                :disabled="disabled"
                :aria-label="t('AgentMapping.include', { name: record.name })"
                @change="choose(record.id, $event.target.checked ? record.hits[0].id : undefined)"
              />
              <AIcon
                v-else-if="selected.get(record.id)"
                type="CheckOutlined"
              />
              <span
                v-else
                class="muted"
              >
                —
              </span>
            </template>
            <div
              v-else-if="column.key === 'attribute'"
              class="name-block"
            >
              <strong>{{ record.name || record.id }}</strong>
              <code>{{ record.id }}</code>
            </div>
            <template v-else-if="column.key === 'source'">
              <a-select
                v-if="record.kind === 'many'"
                :value="selected.get(record.id)"
                :disabled="disabled"
                allow-clear
                show-search
                option-filter-prop="label"
                :aria-label="t('AgentMapping.chooseDuplicate', { name: record.name })"
                :placeholder="t('AgentMapping.duplicatePlaceholder', { n: record.hits.length })"
                :options="record.hits.map((p: CatalogItem) => ({ value: p.id, label: `${p.name} · ${p.pointKey && p.pointKey !== p.id ? p.pointKey + ' · ' : ''}${p.id}` }))"
                @change="choose(record.id, $event)"
              />
              <div
                v-else-if="record.kind === 'one'"
                class="name-block"
              >
                <strong>{{ record.hits[0].name }}</strong>
                <code v-if="record.hits[0].pointKey && record.hits[0].pointKey !== record.hits[0].id">{{ record.hits[0].pointKey }}</code>
                <code>ID: {{ record.hits[0].id }}</code>
              </div>
              <span
                v-else
                class="muted"
              >
                —
              </span>
            </template>
            <a-tag
              v-else
              :color="
                record.kind === 'one'
                  ? 'blue'
                  : record.kind === 'many'
                  ? selected.get(record.id)
                    ? 'green'
                    : 'orange'
                  : undefined
              "
            >
              {{
                t(
                  record.kind === 'one'
                    ? 'AgentMapping.one'
                    : record.kind === 'none'
                    ? 'AgentMapping.none'
                    : selected.get(record.id)
                    ? 'AgentMapping.chosen'
                    : 'AgentMapping.pending'
                )
              }}
            </a-tag>
          </template>
        </a-table>
        <CorePagination
          v-if="total > DEFAULT_PAGE_SIZE"
          v-model:current="current"
          v-model:page-size="pageSize"
          :total="total"
          size="small"
        />
      </template>
      <div
        v-else
        class="placeholder"
      />
    </a-spin>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CorePagination from '@jetlinks-web-core/components/CorePagination'
import { useLocalPagination } from '@jetlinks-web-core/components/CorePagination/useLocalPagination'
import { DEFAULT_PAGE_SIZE } from '@jetlinks-web-core/components/CorePagination/defaults'
import { binding, matchingPoints, type Binding, type CatalogItem, type PropertyRule } from './mapping'

const props = defineProps<{ gateway: string | null; collector: string; properties: PropertyRule[]; disabled: boolean }>()
const emit = defineEmits<{ select: [changes: Binding[]] }>()
const { t } = useI18n()
const groups = ['all', 'one', 'many', 'none'] as const
const filter = ref('all'),
  revision = ref(0),
  loading = ref(true),
  failed = ref('')
const matches = shallowRef(new Map<string, CatalogItem[]>())
// 用 Map 保存选择，属性标识由用户定义，不把它当作对象原型上的字段。
const selected = ref(new Map<string, string>())
const results = computed(() =>
  props.properties.map((p) => {
    const hits = matches.value.get(p.metadataName || '') || []
    return {
      id: p.metadataId,
      name: p.metadataName,
      hits,
      kind: hits.length === 1 ? 'one' : hits.length ? 'many' : 'none'
    }
  })
)
const counts = computed(() => ({
  all: results.value.length,
  one: results.value.filter((r) => r.kind === 'one').length,
  many: results.value.filter((r) => r.kind === 'many').length,
  none: results.value.filter((r) => r.kind === 'none').length
}))
const groupOptions = computed(() =>
  groups.map((key) => ({ key, label: t(`AgentMapping.${key}`), count: counts.value[key] }))
)
const filtered = computed(() =>
  filter.value === 'all' ? results.value : results.value.filter((r) => r.kind === filter.value)
)
const { rows, current, pageSize, total, reset } = useLocalPagination(filtered)
watch(filter, reset)
const columns = computed(() => [
  { key: 'use', title: '', width: 40 },
  { key: 'attribute', title: t('AgentMapping.attributes'), width: '27%' },
  { key: 'source', title: t('AgentMapping.point') },
  { key: 'result', title: t('AgentMapping.result'), width: 100 }
])
function choose(id: string, point?: string) {
  if (point) selected.value.set(id, point)
  else selected.value.delete(id)
}
watch(
  () => [...selected.value],
  (pairs) =>
    emit(
      'select',
      pairs.map(([id, point]) => binding(id, props.gateway, point, props.collector))
    )
)
watch(
  [() => props.properties, () => props.gateway, () => props.collector, revision],
  async (_, __, onCleanup) => {
    let active = true
    onCleanup(() => {
      active = false
    })
    loading.value = true
    failed.value = ''
    matches.value = new Map()
    selected.value = new Map()
    filter.value = 'all'
    reset()
    try {
      const items = await matchingPoints(props.gateway, props.collector, props.properties, () => active)
      if (!active) return
      matches.value = items
      for (const row of results.value) if (row.kind === 'one') selected.value.set(row.id, row.hits[0].id)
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
.preview {
  flex: 1;
  min-height: 0;
  overflow: auto;
  align-content: start;
  display: grid;
  gap: 12px;
  min-width: 0;
}
header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
h4 {
  margin: 0;
  font-size: 15px;
}
header span,
.muted,
code {
  color: var(--text-color-secondary);
}
.groups {
  margin-bottom: 12px;
}
.name-block {
  display: grid;
  overflow-wrap: anywhere;
}
.name-block code {
  font-size: 12px;
}
.preview :deep(.ant-select) {
  width: 100%;
  min-width: 0;
}
.placeholder {
  min-height: 120px;
}
</style>
