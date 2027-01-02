<template>
  <a-alert v-if="failed" type="warning" show-icon :message="t('failed')" />
  <a-spin v-else-if="!columns.length" />
  <section v-else class="device-import-preview">
    <a-alert type="info" show-icon :message="t('hint')" />
    <TablePreviewMapping :columns="columns" :scope-key="scopeKey" @change="change" />
    <a-spin v-if="checking" />
    <template v-if="preview">
      <span>{{ t('reviewCount', { rows: preview.rows.length, issues: preview.issueLines.length }) }}</span>
      <a-table
        row-key="line" size="small" :columns="fields" :data-source="reviewRows" :scroll="{ x: 680 }"
        :pagination="{ pageSize: 12, hideOnSinglePage: true, showQuickJumper: false, showSizeChanger: false }"
      />
      <span>{{ t('incomplete') }}</span>
      <div>
        <j-permission-button :has-permission="allowed()" :disabled="!preview.rows.length" @click="download">
          {{ t('download') }} (.xlsx)
        </j-permission-button>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import TablePreviewMapping from '@jetlinks-web-core/components/TablePreviewMapping/index.vue'
import { downloadTableFile } from '@jetlinks-web-core/utils/readTableFile'
import type { DeviceImportPreview } from './deviceImportPreview'
import { useDeviceImportPreview } from './hooks/useDeviceImportPreview'
import { messages } from './previewMessages'

defineOptions({ name: 'DeviceImportPreview' })
const props = defineProps<{ id: string; accessProvider?: string; accessId?: string }>()
const { t } = useI18n({ useScope: 'local', messages })
const { scopeKey, allowed, columns, preview, checking, failed, change } = useDeviceImportPreview(props)

const fields = computed(() => [
  { title: t('line'), dataIndex: 'line', width: 84 },
  ...columns.value.map(column => ({ title: column.label, dataIndex: column.key })),
  { title: t('note'), dataIndex: 'note', width: 220 },
])

function issueText(row: DeviceImportPreview['rows'][number]) {
  return [row.missing && t('missing'), row.wrongProduct && t('wrong'), row.duplicate && t('duplicate'),
    row.existing === null ? t('unchecked') : row.existing ? t('existing') : t('notSeen')].filter(Boolean).join(' · ')
}

const reviewRows = computed(() => preview.value?.rows.map(row => ({ ...row, note: issueText(row) })) ?? [])

function download() {
  if (!allowed() || !preview.value?.rows.length) return
  const rows = reviewRows.value.map(row => [String(row.line), row.identity, row.name, row.productId, row.note])
  return downloadTableFile([fields.value.map(field => field.title), ...rows], t('download'), t('note'), 4)
}
</script>

<style scoped>
.device-import-preview { display: grid; gap: var(--space-3); overflow-wrap: anywhere; }
.device-import-preview > * { min-width: 0; }
</style>
