<template>
  <div class="device-results-skeleton" role="status" aria-busy="true" :aria-label="t('IotDeviceDetail.common.loading')">
    <div v-if="compact" class="device-results-skeleton__cards" aria-hidden="true">
      <article
        v-for="row in cardCount"
        :key="row"
        class="device-results-skeleton__card"
        :style="{ minHeight: `${cardHeight}px` }"
      >
        <div class="device-results-skeleton__card-head">
          <span class="device-results-skeleton__block device-results-skeleton__checkbox" />
          <div class="device-results-skeleton__stack">
            <span class="device-results-skeleton__block device-results-skeleton__line-lg" :style="{ width: widthFor(row, [72, 60, 80, 66]) }" />
            <span class="device-results-skeleton__block device-results-skeleton__line-sm" :style="{ width: widthFor(row, [52, 46, 58, 48]) }" />
          </div>
          <div class="device-results-skeleton__stack device-results-skeleton__stack--end">
            <span class="device-results-skeleton__block device-results-skeleton__pill" />
            <span class="device-results-skeleton__block device-results-skeleton__line-sm" style="width: 78px" />
          </div>
        </div>
        <div class="device-results-skeleton__card-offset device-results-skeleton__stack">
          <span class="device-results-skeleton__block device-results-skeleton__line-md" :style="{ width: widthFor(row, [64, 54, 70, 58]) }" />
          <span class="device-results-skeleton__block device-results-skeleton__line-sm" :style="{ width: widthFor(row, [48, 42, 52, 44]) }" />
        </div>
        <div v-if="showMonitor" class="device-results-skeleton__card-offset device-results-skeleton__monitor">
          <div v-for="metric in 3" :key="metric" class="device-results-skeleton__monitor-row">
            <span class="device-results-skeleton__block device-results-skeleton__monitor-label" />
            <span class="device-results-skeleton__block device-results-skeleton__monitor-bar" />
            <span class="device-results-skeleton__block device-results-skeleton__monitor-val" />
          </div>
        </div>
        <div class="device-results-skeleton__card-offset device-results-skeleton__card-scope">
          <span v-if="showArea" class="device-results-skeleton__block device-results-skeleton__line-sm" style="width: 70%" />
          <span class="device-results-skeleton__block device-results-skeleton__line-sm" style="width: 64%" />
        </div>
        <div class="device-results-skeleton__card-actions">
          <span class="device-results-skeleton__block device-results-skeleton__circle" />
          <span class="device-results-skeleton__block device-results-skeleton__circle" />
        </div>
      </article>
    </div>

    <table v-else class="device-results-skeleton__table" aria-hidden="true">
      <colgroup>
        <col :style="{ width: `${selectionWidth}px` }" />
        <col v-for="column in columns" :key="String(column.key)" :style="columnStyle(column)" />
      </colgroup>
      <thead>
        <tr :style="{ height: `${headerHeight}px` }">
          <th class="device-results-skeleton__selection">
            <span class="device-results-skeleton__block device-results-skeleton__checkbox" />
          </th>
          <th v-for="column in columns" :key="String(column.key)">
            <span class="device-results-skeleton__block device-results-skeleton__head-bar" :style="{ width: headWidth(String(column.key)) }" />
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rowCount" :key="row" :style="{ height: `${rowHeight}px` }">
          <td class="device-results-skeleton__selection">
            <span class="device-results-skeleton__block device-results-skeleton__checkbox" />
          </td>
          <td v-for="column in columns" :key="String(column.key)">
            <div v-if="column.key === 'name'" class="device-results-skeleton__stack">
              <span class="device-results-skeleton__block device-results-skeleton__line-lg" :style="{ width: widthFor(row, [76, 62, 84, 68, 72, 58]) }" />
              <span class="device-results-skeleton__block device-results-skeleton__line-sm" :style="{ width: widthFor(row, [54, 48, 60, 50, 56, 44]) }" />
            </div>
            <div v-else-if="column.key === 'status'" class="device-results-skeleton__stack">
              <div class="device-results-skeleton__inline">
                <span class="device-results-skeleton__block device-results-skeleton__pill" />
                <span class="device-results-skeleton__block device-results-skeleton__line-sm" style="width: 48px" />
              </div>
              <span class="device-results-skeleton__block device-results-skeleton__line-sm" style="width: 108px" />
            </div>
            <div v-else-if="column.key === 'monitor'" class="device-results-skeleton__monitor">
              <div v-for="metric in 3" :key="metric" class="device-results-skeleton__monitor-row">
                <span class="device-results-skeleton__block device-results-skeleton__monitor-label" />
                <span class="device-results-skeleton__block device-results-skeleton__monitor-bar" />
                <span class="device-results-skeleton__block device-results-skeleton__monitor-val" />
              </div>
            </div>
            <div v-else-if="column.key === 'product'" class="device-results-skeleton__stack">
              <span class="device-results-skeleton__block device-results-skeleton__line-md" :style="{ width: widthFor(row, [68, 56, 74, 62, 66, 52]) }" />
              <span class="device-results-skeleton__block device-results-skeleton__line-sm" :style="{ width: widthFor(row, [52, 46, 58, 48, 50, 42]) }" />
            </div>
            <div v-else-if="column.key === 'scope'" class="device-results-skeleton__stack">
              <span v-if="showArea" class="device-results-skeleton__block device-results-skeleton__line-sm" :style="{ width: widthFor(row, [66, 58, 74, 60, 68, 54]) }" />
              <span class="device-results-skeleton__block device-results-skeleton__line-sm" :style="{ width: widthFor(row, [58, 52, 64, 54, 60, 48]) }" />
            </div>
            <span v-else-if="column.key === 'channel'" class="device-results-skeleton__block device-results-skeleton__line-md" style="width: 36px" />
            <div v-else-if="column.key === 'action'" class="device-results-skeleton__actions">
              <span class="device-results-skeleton__block device-results-skeleton__circle" />
              <span class="device-results-skeleton__block device-results-skeleton__circle" />
            </div>
            <span v-else class="device-results-skeleton__block device-results-skeleton__line-md" :style="{ width: widthFor(row, [70, 58, 76, 62, 68, 54]) }" />
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { TableColumnsType } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { UnifiedDevice } from '../../../../deviceListProvider'

const props = withDefaults(defineProps<{
  columns: TableColumnsType<UnifiedDevice>
  compact?: boolean
  rowHeight?: number
  cardHeight?: number
  headerHeight?: number
  rows?: number
  selectionWidth?: number
  showMonitor?: boolean
  showArea?: boolean
}>(), {
  compact: false,
  rowHeight: 72,
  cardHeight: 240,
  headerHeight: 44,
  rows: 6,
  selectionWidth: 40,
  showMonitor: false,
  showArea: true,
})

const { t } = useI18n()
const rowCount = computed(() => Math.max(1, Math.min(12, props.rows)))
const cardCount = computed(() => Math.max(1, Math.min(4, props.rows)))

function columnStyle(column: TableColumnsType<UnifiedDevice>[number]) {
  if (typeof column.width === 'number') return { width: `${column.width}px` }
  if (typeof column.width === 'string') return { width: column.width }
  return undefined
}

function widthFor(row: number, presets: number[]) {
  return `${presets[(row - 1) % presets.length]}%`
}

function headWidth(key: string) {
  if (key === 'action') return '36px'
  if (key === 'channel') return '40px'
  if (key === 'status') return '48px'
  if (key === 'monitor') return '72px'
  return '64px'
}
</script>

<style scoped lang="less">
.device-results-skeleton {
  width: 100%;
  height: 100%;
  min-width: 0;
  overflow: hidden;
}

.device-results-skeleton__block {
  display: block;
  flex: none;
  min-width: 0;
  border-radius: var(--r-2);
  background: linear-gradient(90deg, var(--shell-control-bg) 25%, var(--bg-sunken) 50%, var(--shell-control-bg) 75%);
  background-size: 200% 100%;
  animation: device-results-skeleton-shimmer 1.4s ease-in-out infinite;
}

.device-results-skeleton__table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;

  th,
  td {
    padding: 0 var(--space-3);
    vertical-align: middle;
    border-bottom: 1px solid var(--shell-control-bg);
  }

  th {
    border-bottom: 1px solid var(--line);
  }

  tbody tr:last-child td {
    border-bottom: 0;
  }
}

.device-results-skeleton__selection {
  padding-inline-start: var(--space-1) !important;
}

.device-results-skeleton__checkbox {
  width: 16px;
  height: 16px;
  border-radius: var(--r-1);
}

.device-results-skeleton__head-bar {
  height: 12px;
}

.device-results-skeleton__stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.device-results-skeleton__stack--end {
  align-items: flex-end;
}

.device-results-skeleton__inline {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.device-results-skeleton__line-lg {
  height: 14px;
}

.device-results-skeleton__line-md {
  height: 13px;
}

.device-results-skeleton__line-sm {
  height: 11px;
}

.device-results-skeleton__pill {
  width: 56px;
  height: 22px;
  border-radius: var(--r-pill);
}

.device-results-skeleton__monitor {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.device-results-skeleton__monitor-row {
  display: grid;
  grid-template-columns: 28px minmax(48px, 1fr) 30px;
  align-items: center;
  gap: var(--space-2);
}

.device-results-skeleton__monitor-label {
  width: 28px;
  height: 10px;
}

.device-results-skeleton__monitor-bar {
  width: 100%;
  height: 6px;
  border-radius: var(--r-pill);
}

.device-results-skeleton__monitor-val {
  width: 30px;
  height: 10px;
}

.device-results-skeleton__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
}

.device-results-skeleton__circle {
  width: 28px;
  height: 28px;
  border-radius: 50%;
}

.device-results-skeleton__cards {
  display: flex;
  flex-direction: column;
}

.device-results-skeleton__card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  box-sizing: border-box;
  padding: var(--space-3) var(--space-1);
  border-bottom: 1px solid var(--line);
}

.device-results-skeleton__card-head {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  gap: var(--space-2);
  align-items: start;

  > .device-results-skeleton__checkbox {
    margin: var(--space-3) auto 0;
  }
}

.device-results-skeleton__card-offset {
  margin-inline-start: 50px;
}

.device-results-skeleton__card-scope {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  margin-top: auto;
}

.device-results-skeleton__card-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}

@keyframes device-results-skeleton-shimmer {
  to {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .device-results-skeleton__block {
    animation: none;
  }
}
</style>
