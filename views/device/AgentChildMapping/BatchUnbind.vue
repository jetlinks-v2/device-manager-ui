<template>
  <section
    class="unbind pane"
    :aria-label="t('AgentMapping.unbind')"
  >
    <div class="tools">
      <ConditionFilter
        v-model="editorTerms"
        :fields="fields"
        :placeholder="t('AgentMapping.propertySearch')"
        @change="search"
      />
      <span>{{ t('AgentMapping.boundCount', { n: properties.length }) }}</span>
    </div>
    <a-table
      :columns="columns"
      :data-source="rows"
      row-key="metadataId"
      :pagination="false"
      size="small"
      :row-selection="rowSelection"
      :scroll="{ x: 520 }"
    >
      <template #emptyText><CloudEmpty :description="t('AgentMapping.noResults')" /></template>
      <template #bodyCell="{ column, record }">
        <div
          v-if="column.key === 'attribute'"
          class="name-block"
        >
          <strong>{{ record.metadataName || record.metadataId }}</strong>
          <code>{{ record.metadataId }}</code>
        </div>
        <template v-else-if="column.key === 'source'">{{ record.originalId || '—' }}</template>
        <template v-else-if="local">{{ record.others?.sourceCollectorId || '—' }}</template>
        <template v-else>
          {{
            record.others?.sourceDeviceId === device.parentId && device.parentName
              ? device.parentName
              : record.others?.sourceDeviceId || '—'
          }}
        </template>
      </template>
    </a-table>
    <CorePagination
      v-if="total > DEFAULT_PAGE_SIZE"
      :current="current"
      :page-size="pageSize"
      :total="total"
      :disabled="busy"
      size="small"
      @change="changePage"
    />
    <footer>
      <div role="status">
        {{ t('AgentMapping.unbindCount', { n: chosen.length }) }}
        <a-button
          v-if="chosen.length"
          type="link"
          size="small"
          :disabled="busy"
          @click="keys = []"
        >
          {{ t('AgentMapping.clearSelection') }}
        </a-button>
      </div>
      <a-button
        danger
        :disabled="!chosen.length || busy"
        :loading="busy"
        @click="confirming = true"
      >
        {{ t('AgentMapping.unbindSelected') }}
      </a-button>
    </footer>
    <a-modal
      v-model:open="confirming"
      :title="t('AgentMapping.unbindTitle', { name: device.name || device.id, n: chosen.length })"
      :ok-text="t('AgentMapping.confirmUnbind')"
      :ok-button-props="{ danger: true, disabled: !chosen.length || busy }"
      :cancel-text="t('AgentMapping.cancel')"
      @ok="confirm"
    >
      <p>{{ t('AgentMapping.unbindEffect') }}</p>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CorePagination } from '@jetlinks-web-core/components'
import ConditionFilter, {
  type ConditionFilterChangePayload,
  type ConditionFilterTerm
} from '@jetlinks-web-core/components/ConditionFilter'
import { useLocalPagination } from '@jetlinks-web-core/components/CorePagination/useLocalPagination'
import { DEFAULT_PAGE_SIZE } from '@jetlinks-web-core/components/CorePagination/defaults'
import type { IotDevice } from '../list/types'
import type { PropertyRule } from './mapping'
import { propertyPredicate, searchFields } from './search'

const props = defineProps<{ properties: PropertyRule[]; device: IotDevice; local?: boolean; busy: boolean }>()
const emit = defineEmits<{ confirm: [rules: PropertyRule[]] }>()
const { t } = useI18n()
const editorTerms = ref<ConditionFilterTerm[]>([]),
  terms = shallowRef<ConditionFilterTerm[]>([])
const fields = computed(() => searchFields('property', t))
const filtered = computed(() => props.properties.filter(propertyPredicate(terms.value)))
const { rows, current, pageSize, total, changePage, reset } = useLocalPagination(filtered)
const keys = ref<string[]>([]),
  confirming = ref(false)
const chosen = computed(() => {
  const ids = new Set(keys.value)
  return props.properties.filter((row) => ids.has(row.metadataId))
})
const rowSelection = computed(() => ({
  selectedRowKeys: keys.value,
  preserveSelectedRowKeys: true,
  getCheckboxProps: (row: PropertyRule) => ({
    disabled: props.busy,
    'aria-label': t('AgentMapping.selectUnbind', { name: row.metadataName || row.metadataId })
  }),
  onChange: (selection: (string | number)[]) => {
    keys.value = selection.map(String)
  }
}))
const columns = computed(() => [
  { key: 'attribute', title: t('AgentMapping.attributes') },
  { key: 'source', title: t('AgentMapping.sourceIdentifier') },
  { key: 'gateway', title: t(props.local ? 'AgentMapping.collector' : 'AgentMapping.gateway') }
])
function search(query: ConditionFilterChangePayload) {
  terms.value = query.terms
  reset()
}
function confirm() {
  if (props.busy || !chosen.value.length) return
  confirming.value = false
  emit('confirm', chosen.value)
}
watch(
  () => props.properties,
  () => {
    keys.value = []
    confirming.value = false
  }
)
</script>
<style scoped>
.unbind {
  display: grid;
  gap: var(--space-3);
  align-content: start;
  min-width: 0;
  padding: var(--space-4);
}
.tools,
footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-3);
}
.tools span,
footer,
code {
  color: var(--ink-2);
}
.name-block {
  display: grid;
  gap: 2px;
  overflow-wrap: anywhere;
}
.name-block code {
  font-size: var(--fs-12);
}
footer {
  padding-top: var(--space-3);
  border-top: 1px solid var(--line);
}
</style>
