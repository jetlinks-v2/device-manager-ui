<template>
  <div class="readings">
    <small class="identity">{{ point.name }} · ID: {{ point.id }} · {{ point.valueType }}</small>
    <div v-for="row in rows" :key="row.kind" class="reading">
      <span>{{ t(`AgentMapping.${row.kind}`) }}</span>
      <div class="value" role="status">
        <template v-if="row.sample">
          <strong>{{ JSON.stringify(row.sample.value) }}</strong>
          <time>{{ dayjs(row.sample.timestamp).format('YYYY-MM-DD HH:mm:ss') }}</time>
        </template>
        <span v-if="row.error" class="error">{{ row.error }}</span>
        <span v-else-if="row.kind === 'live' && point.pointRead !== 'driver'">{{ t('AgentMapping.noDriver') }}</span>
        <span v-else-if="!row.sample && !row.loading">{{ t(row.kind === 'live' ? 'AgentMapping.notRead' : 'AgentMapping.noReport') }}</span>
      </div>
      <a-button
        v-if="row.kind === 'reported' || point.pointRead === 'driver'"
        size="small"
        :loading="row.loading"
        @click="read(row)"
      >
        {{ t(row.kind === 'live' ? 'AgentMapping.readNow' : 'AgentMapping.refreshReport') }}
      </a-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { pointSample, type CatalogItem } from './mapping'

const props = defineProps<{ gateway: string; collector: string; point: CatalogItem }>()
const { t } = useI18n()
interface Reading {
  kind: 'reported' | 'live'
  sample?: Awaited<ReturnType<typeof pointSample>>
  loading: boolean
  error: string
}
const rows = reactive<Reading[]>([
  { kind: 'reported', loading: false, error: '' },
  { kind: 'live', loading: false, error: '' }
])
async function read(row: Reading) {
  row.loading = true
  row.error = ''
  row.sample = undefined
  try {
    row.sample = await pointSample(props.gateway, props.collector, props.point.id, row.kind === 'live')
  } catch (error) {
    row.error = (error instanceof Error && error.message) || t('AgentMapping.readFailed')
  } finally {
    row.loading = false
  }
}
read(rows[0])
</script>

<style scoped>
.readings {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}
.identity {
  color: var(--text-color-secondary);
  overflow-wrap: anywhere;
  user-select: text;
}
.reading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.value {
  flex: 1 1 12rem;
  min-width: 0;
  color: var(--text-color-secondary);
  overflow-wrap: anywhere;
}
.value strong {
  color: var(--text-color);
  margin-inline-end: var(--space-2);
}
time {
  font-size: 12px;
}
.error {
  color: var(--error-color, var(--ant-color-error));
}
</style>
