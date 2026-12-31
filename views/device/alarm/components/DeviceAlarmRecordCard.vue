<template>
  <CardBox
    class="alarm-record-card"
    :value="row"
    :status="stateKey"
    :status-text="stateText"
    :status-names="STATUS_NAMES"
    :background-opacity="100"
  >
    <template #content>
      <div class="alarm-record-head">
        <j-ellipsis class="alarm-record-name"><strong>{{ row.alarmName || row.alarmConfigName || '—' }}</strong></j-ellipsis>
        <StatusTag class="alarm-record-level" :text="levelLabel" :status="levelStatus" />
      </div>
      <dl class="alarm-record-fields">
        <div v-for="field in fields" :key="field.label">
          <dt>{{ field.label }}</dt>
          <dd :class="{ 'alarm-record-tabular': field.tabular }">
            <a-button
              v-if="field.deviceId && deviceLink !== false"
              type="link"
              class="alarm-record-device-link"
              @click="emit('device-alarm', row)"
            >
              <j-ellipsis>{{ field.value }}</j-ellipsis>
            </a-button>
            <j-ellipsis v-else>{{ field.value }}</j-ellipsis>
          </dd>
        </div>
      </dl>
    </template>
    <template #bottom-tool>
      <div class="alarm-record-actions">
        <div class="alarm-record-actions__links">
          <span class="alarm-record-action">
            <a-button type="default" size="small" class="shell-compact-action" @click="emit('history', row, 'logs')">
              <template #icon><AIcon type="FileTextOutlined" /></template>
              {{ $t('DeviceAlarm.workspace.logs') }}
            </a-button>
            <DocumentHelp code="iot-user/device/alarm" help-key="history.logs" />
          </span>
          <span class="alarm-record-action">
            <a-button type="default" size="small" class="shell-compact-action" @click="emit('history', row, 'handles')">
              <template #icon><AIcon type="HistoryOutlined" /></template>
              {{ $t('DeviceAlarm.workspace.handles') }}
            </a-button>
            <DocumentHelp code="iot-user/device/alarm" help-key="history.handles" />
          </span>
          <DiagnosticsAction :snapshot="diagnostics" />
        </div>
        <j-permission-button
          type="default"
          class="alarm-record-handle"
          has-permission="iot-user/device/alarm:handle"
          :disabled="!canHandleRecord(row)"
          @click="emit('handle', row)"
        >
          {{ $t('DeviceAlarm.workspace.handle') }}
        </j-permission-button>
      </div>
    </template>
  </CardBox>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CardBox from '@jetlinks-web-core/components/CardBox/index.vue'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import { formatApiTime } from '../../list/services/iotDeviceDetailReal.service'
import DiagnosticsAction from '../../Instance/Detail/DeviceDocument/DiagnosticsAction.vue'
import type { DiagnosticSnapshot } from '../../Instance/Detail/DeviceDocument/deviceDiagnostics'
import { enumText, enumValue } from '../utils'
import { alarmDeviceId, alarmDuration, canHandleRecord } from '../workspaceUtils'
import type { AlarmLevelOption } from '../types'
import type { DeviceAlarmEvent, HistoryTab } from '../workspaceTypes'

const props = defineProps<{
  row: DeviceAlarmEvent
  levels: AlarmLevelOption[]
  now: number
  canHandle?: boolean
  deviceLink?: boolean
  device?: { id: string; name?: string; productId?: string; productKey?: string }
}>()
const emit = defineEmits<{
  (event: 'handle', record: DeviceAlarmEvent): void
  (event: 'history', record: DeviceAlarmEvent, tab: HistoryTab): void
  (event: 'device-alarm', record: DeviceAlarmEvent): void
}>()
const { t: $t } = useI18n()

// 只有 warning 需要红色状态位，其余状态由 BadgeStatus / getHexColor 回退为灰色。
const STATUS_NAMES: Record<string, string> = { warning: 'error' }
// 服务端未返回枚举字典时，裸状态值回退到本地文案；来自字典的 text 优先。
const STATE_LABELS: Record<string, string> = {
  warning: 'DeviceAlarm.workspace.warning',
  normal: 'DeviceAlarm.workspace.normal',
}

const diagnostics = computed<DiagnosticSnapshot>(() => {
  const deviceId = alarmDeviceId(props.row) || props.device?.id || ''
  const device = props.device?.id === deviceId ? props.device : undefined
  return {
    kind: 'alarm',
    recordId: props.row.alarmRecordId || props.row.id,
    deviceId,
    deviceName: device?.name || props.row.sourceName || props.row.targetName,
    productId: device?.productId || device?.productKey,
    title: props.row.alarmName || props.row.alarmConfigName || $t('DeviceAlarm.title.page'),
    detail: props.row.actualDesc || props.row.triggerDesc,
    time: props.row.lastAlarmTime || props.row.alarmTime,
  }
})
const stateKey = computed(() => enumValue(props.row.state))
const stateText = computed(() => {
  const dictText = enumText(props.row.state)
  if (dictText && dictText !== stateKey.value) return dictText
  return $t(STATE_LABELS[stateKey.value] || 'DeviceAlarm.workspace.unknown')
})
const levelLabel = computed(() => props.levels.find(level => level.value === props.row.level)?.label || String(props.row.level ?? '—'))
const levelStatus = computed(() => props.row.level === 1 ? 'error' : (props.row.level || 4) <= 3 ? 'warning' : 'info')
const fields = computed(() => [
  {
    label: $t('DeviceAlarm.workspace.alarmDevice'),
    value: props.row.sourceName || props.row.targetName || '—',
    deviceId: alarmDeviceId(props.row),
    tabular: false,
  },
  { label: $t('DeviceAlarm.workspace.lastAlarmTime'), value: formatApiTime(props.row.lastAlarmTime || props.row.alarmTime), tabular: true },
  { label: $t('DeviceAlarm.record.reason'), value: props.row.actualDesc || '—', tabular: false },
  { label: $t('DeviceAlarm.workspace.duration'), value: alarmDuration(props.row, props.now), tabular: true },
])
</script>

<style scoped lang="less">
// 复用 CardBox 内置的顶部状态色条与右上斜角状态位，只调内容与底栏。
.alarm-record-card {
  --panel-padding: 1.25rem;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
}

.alarm-record-card :deep(.card-warp) {
  flex: 1;
  cursor: default;
}

.alarm-record-card :deep(.card-item-avatar) {
  display: none;
}

.alarm-record-card :deep(.card-content-main) {
  min-height: 0;
  align-items: flex-start;
}

.alarm-record-card :deep(.card-content) {
  padding-bottom: var(--space-4);
}

.alarm-record-card :deep(.card-state) {
  color: var(--card-status-color-solid);
}

.alarm-record-card :deep(.card-state .ant-badge-status-text) {
  font-size: var(--fs-14);
  font-weight: 600;
}

.alarm-record-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  margin-bottom: var(--space-4);
}

.alarm-record-name {
  min-width: 0;
  color: var(--text-color);
  font-size: var(--fs-16);
}

.alarm-record-level {
  flex-shrink: 0;
}

.alarm-record-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  margin: 0;

  > div {
    display: grid;
    min-width: 0;
    gap: var(--space-1);
  }

  dt {
    color: var(--text-color-secondary);
    font-size: var(--fs-12);
    font-weight: 400;
  }

  dd {
    min-width: 0;
    margin: 0;
    color: var(--text-color);
    font-size: var(--fs-14);
  }
}

.alarm-record-tabular {
  font-variant-numeric: tabular-nums;
}

.alarm-record-device-link {
  display: block;
  max-width: 100%;
  height: auto;
  padding: 0;
  font-size: inherit;
  text-align: left;
}

.alarm-record-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-3) var(--panel-padding);
  border-top: 1px solid var(--line);
}

.alarm-record-actions__links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
}

.alarm-record-action {
  display: inline-flex;
  align-items: center;
}

.alarm-record-handle {
  flex-shrink: 0;
  margin-left: auto;
}
</style>
