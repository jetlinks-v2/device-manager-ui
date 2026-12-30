<template>
  <JProTable
    ref="tableRef"
    :key="tableKey"
    class="alarm-record-table"
    mode="TABLE"
    row-key="id"
    :columns="columns"
    :request="request"
    :scroll="{ x: 960 }"
    :alert-show="false"
    :body-style="{ padding: 0, background: 'transparent' }"
  >
    <template #emptyText>
      <div>
        <CloudEmpty
          v-if="loaded && !error"
          :search="submittedTerms"
          :search-name="$t('DeviceAlarm.workspace.records')"
        />
      </div>
    </template>

    <template #alarmName="record">
      <div class="alarm-record-table__identity">
        <div class="alarm-record-table__title-row">
          <a-tooltip :title="record.alarmName || record.alarmConfigName || '—'">
            <span class="alarm-record-table__title">{{ record.alarmName || record.alarmConfigName || '—' }}</span>
          </a-tooltip>
          <StatusTag
            class="alarm-record-table__level"
            :text="levelLabel(record.level)"
            :status="levelStatus(record.level)"
            :bordered="false"
          />
        </div>
        <a-tooltip v-if="record.actualDesc" :title="record.actualDesc">
          <span class="alarm-record-table__reason">{{ record.actualDesc }}</span>
        </a-tooltip>
        <span v-else class="alarm-record-table__reason">—</span>
      </div>
    </template>

    <template #sourceName="record">
      <a-button
        v-if="alarmDeviceId(record) && deviceLink !== false"
        type="link"
        class="alarm-record-table__device-link"
        @click="emit('device-alarm', record)"
      >
        <j-ellipsis>{{ alarmObjectName(record) || '—' }}</j-ellipsis>
      </a-button>
      <j-ellipsis v-else>{{ alarmObjectName(record) || '—' }}</j-ellipsis>
    </template>

    <template #state="record">
      <StatusTag
        class="alarm-record-table__state"
        appearance="text"
        :text="stateText(record)"
        :status="stateKey(record) === 'warning' ? 'error' : 'disabled'"
      />
    </template>

    <template #lastAlarmTime="record">
      <div class="alarm-record-table__time">
        <span class="alarm-record-table__time-main">{{ formatApiTime(record.lastAlarmTime || record.alarmTime) }}</span>
        <span class="alarm-record-table__time-sub">{{ alarmDuration(record, now) }}</span>
      </div>
    </template>

    <template #action="record">
      <TableActions>
        <TableActionsItem common>
          <j-permission-button
            type="default"
            size="small"
            class="alarm-record-table__handle-btn"
            has-permission="iot-user/device/alarm:handle"
            :disabled="!canHandleRecord(record)"
            @click="emit('handle', record)"
          >
            {{ $t('DeviceAlarm.record.handle') }}
          </j-permission-button>
        </TableActionsItem>
        <TableActionsItem>
          <a-button type="text" @click="emit('history', record, 'logs')">
            <template #icon><AIcon type="FileTextOutlined" /></template>
            {{ $t('DeviceAlarm.workspace.logs') }}
          </a-button>
        </TableActionsItem>
        <TableActionsItem>
          <a-button type="text" @click="emit('history', record, 'handles')">
            <template #icon><AIcon type="HistoryOutlined" /></template>
            {{ $t('DeviceAlarm.workspace.handles') }}
          </a-button>
        </TableActionsItem>
        <TableActionsItem v-if="knowledgePreviewEnabled && alarmDeviceId(record)">
          <a-button type="text" @click="openDiagnostics(record)">
            <template #icon><AIcon type="BulbOutlined" /></template>
            {{ $t('DeviceDiagnostics.action') }}
          </a-button>
        </TableActionsItem>
      </TableActions>
    </template>
  </JProTable>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { TableActions, TableActionsItem } from '@jetlinks-web-core/components'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import type { ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import { formatApiTime } from '../../list/services/iotDeviceDetailReal.service'
import { useDeviceDiagnosticsPanel } from '../../Instance/Detail/DeviceDocument/useDeviceDiagnosticsPanel'
import { knowledgePreviewEnabled } from '../../Instance/Detail/DeviceDocument/useDeviceDocuments'
import { enumText, enumValue } from '../utils'
import { alarmDeviceId, alarmDuration, alarmObjectName, canHandleRecord } from '../workspaceUtils'
import type { AlarmLevelOption } from '../types'
import type { DeviceAlarmEvent, HistoryTab } from '../workspaceTypes'

defineOptions({ name: 'DeviceAlarmRecordTable' })

const props = defineProps<{
  tableKey: number
  request: (params: any, context?: { signal?: AbortSignal }) => Promise<any>
  levels: AlarmLevelOption[]
  now: number
  loaded: boolean
  error: boolean
  submittedTerms: ConditionFilterTerm[]
  deviceLink?: boolean
  scoped?: boolean
}>()

const emit = defineEmits<{
  (event: 'handle', record: DeviceAlarmEvent): void
  (event: 'history', record: DeviceAlarmEvent, tab: HistoryTab): void
  (event: 'device-alarm', record: DeviceAlarmEvent): void
}>()

const { t: $t } = useI18n()
const { open: openDiagnosticsPanel } = useDeviceDiagnosticsPanel()
const tableRef = ref<{ reload?: () => void }>()

defineExpose({
  reload: () => tableRef.value?.reload?.(),
})

const STATE_LABELS: Record<string, string> = {
  warning: 'DeviceAlarm.workspace.warning',
  normal: 'DeviceAlarm.workspace.normal',
}

const columns = computed(() => [
  {
    title: `${$t('DeviceAlarm.record.alarmName')} / ${$t('DeviceAlarm.record.reason')}`,
    dataIndex: 'alarmName',
    key: 'alarmName',
    scopedSlots: true,
    width: 260,
    ellipsis: true,
  },
  {
    title: $t(props.scoped ? 'DeviceAlarm.column.target' : 'DeviceAlarm.workspace.alarmDevice'),
    dataIndex: 'sourceName',
    key: 'sourceName',
    scopedSlots: true,
    width: 168,
    ellipsis: true,
  },
  {
    title: $t('DeviceAlarm.record.status'),
    dataIndex: 'state',
    key: 'state',
    scopedSlots: true,
    width: 172,
  },
  {
    title: `${$t('DeviceAlarm.workspace.lastAlarmTime')} / ${$t('DeviceAlarm.workspace.duration')}`,
    dataIndex: 'lastAlarmTime',
    key: 'lastAlarmTime',
    scopedSlots: true,
    width: 190,
  },
  {
    title: $t('DeviceAlarm.column.action'),
    key: 'action',
    scopedSlots: true,
    fixed: 'right' as const,
    width: 156,
  },
])

const stateKey = (record: DeviceAlarmEvent) => enumValue(record.state)
const stateText = (record: DeviceAlarmEvent) => {
  const key = stateKey(record)
  const dictText = enumText(record.state)
  if (dictText && dictText !== key) return dictText
  return $t(STATE_LABELS[key] || 'DeviceAlarm.workspace.unknown')
}
const levelLabel = (level?: number) => props.levels.find(item => item.value === level)?.label || String(level ?? '—')
const levelStatus = (level?: number) => level === 1 ? 'error' : (level || 4) <= 3 ? 'warning' : 'info'

function openDiagnostics(record: DeviceAlarmEvent) {
  const deviceId = alarmDeviceId(record)
  if (!deviceId) return
  openDiagnosticsPanel({
    kind: 'alarm',
    deviceId,
    deviceName: alarmObjectName(record),
    title: record.alarmName || record.alarmConfigName || $t('DeviceAlarm.title.page'),
    detail: record.actualDesc || record.triggerDesc,
    time: record.lastAlarmTime || record.alarmTime,
  })
}
</script>

<style scoped lang="less">
.alarm-record-table {
  flex: 1 1 0;
  height: 0;
  min-height: 0;

  :deep(.ant-table-body) {
    overscroll-behavior: contain;
  }
}

.alarm-record-table__identity {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.alarm-record-table__title-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.alarm-record-table__title {
  color: var(--text-color);
  font-size: var(--fs-14);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.alarm-record-table__level {
  flex: none;
}

.alarm-record-table__reason {
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.alarm-record-table__device-link {
  display: block;
  max-width: 100%;
  height: auto;
  padding: 0;
  font-size: var(--fs-14);
  text-align: left;
}

.alarm-record-table__time {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  font-variant-numeric: tabular-nums;
}

.alarm-record-table__time-main {
  color: var(--text-color);
  font-size: var(--fs-13);
  white-space: nowrap;
}

.alarm-record-table__time-sub {
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  white-space: nowrap;
}

.alarm-record-table__state {
  font-size: var(--fs-13);
}

.alarm-record-table__handle-btn {
  padding-inline: var(--space-2);
}
</style>
