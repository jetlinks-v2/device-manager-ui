<template>
  <a-drawer
    :open="open"
    width="min(900px, calc(100vw - 48px))"
    :title="$t('DeviceAlarm.record.log')"
    destroy-on-close
    @close="emit('update:open', false)"
  >
    <template #extra>
      <a-space>
        <a-tag :color="stateValue === 'warning' ? 'error' : 'default'">
          {{ enumText(record?.state, '--') }}
        </a-tag>
        <j-permission-button
          v-if="stateValue === 'warning'"
          type="default"
          size="small"
          class="shell-compact-action"
          has-permission="rule-engine/Alarm/Log:action"
          @click="emit('handle', record)"
        >
          {{ $t('DeviceAlarm.record.handle') }}
        </j-permission-button>
      </a-space>
    </template>

    <a-alert v-if="error" type="error" show-icon :message="error" />
    <a-table
      row-key="id"
      size="small"
      :loading="loading"
      :columns="columns"
      :data-source="rows"
      :pagination="false"
    >
      <template #bodyCell="{ column, record: row }">
        <template v-if="column.key === 'alarmTime'">
          {{ formatApiTime(row.alarmTime) }}
        </template>
        <template v-else-if="column.key === 'sourceName'">
          <div class="alarm-log-source">
            <span>{{ $t('DeviceAlarm.record.sourceDevice') }}</span>
            <j-ellipsis>{{ displayText(row.sourceName) }}</j-ellipsis>
          </div>
        </template>
        <template v-else-if="column.key === 'triggerDesc' || column.key === 'actualDesc'">
          <j-ellipsis>{{ displayText(row[String(column.dataIndex)]) }}</j-ellipsis>
        </template>
        <template v-else-if="column.key === 'actions'">
          <a-tooltip :title="$t('DeviceAlarm.record.logDetail')">
            <a-button type="default" size="small" class="shell-compact-action" :aria-label="$t('DeviceAlarm.record.logDetail')" @click="openDetail(row)">
              <template #icon>
                <AIcon type="EyeOutlined" />
              </template>
            </a-button>
          </a-tooltip>
        </template>
      </template>
      <template #emptyText>
        <CloudEmpty :description="$t('DeviceAlarm.record.emptyLog')" />
      </template>
    </a-table>
  </a-drawer>

  <a-modal
    :open="detailOpen"
    :title="$t('DeviceAlarm.record.logDetail')"
    :footer="null"
    width="min(920px, calc(100vw - 48px))"
    destroy-on-close
    @cancel="detailOpen = false"
  >
    <div v-if="currentLog" class="alarm-log-detail">
      <header class="alarm-log-detail__head">
        <strong>{{ displayText(currentLog.alarmConfigName || currentLog.alarmName) }}</strong>
        <time>{{ formatApiTime(currentLog.alarmTime) }}</time>
      </header>
      <a-descriptions bordered :column="1" size="small">
        <a-descriptions-item :label="$t('DeviceAlarm.record.condition')">
          {{ displayText(currentLog.triggerDesc) }}
        </a-descriptions-item>
        <a-descriptions-item :label="$t('DeviceAlarm.record.reason')">
          {{ displayText(currentLog.actualDesc) }}
        </a-descriptions-item>
        <a-descriptions-item :label="$t('DeviceAlarm.record.sourceDevice')">
          {{ displayText(currentLog.sourceName) }}
        </a-descriptions-item>
        <a-descriptions-item :label="$t('DeviceAlarm.record.alarmInfo')">
          <div class="alarm-log-detail__payload">
            <JsonViewer
              v-if="parsedAlarmInfo.isJson"
              :value="parsedAlarmInfo.value"
              :expanded="true"
              :expand-depth="4"
            />
            <pre v-else>{{ parsedAlarmInfo.value }}</pre>
          </div>
        </a-descriptions-item>
      </a-descriptions>
    </div>
  </a-modal>
</template>

<script setup lang="ts">
import { JsonViewer } from 'vue3-json-viewer'

import { useIotDeviceAlarmLogDrawer, IotDeviceAlarmLogDrawerProps, type IotDeviceAlarmLogDrawerEvents } from './useIotDeviceAlarmLogDrawer'
const props = defineProps<IotDeviceAlarmLogDrawerProps>()
const emit = defineEmits<IotDeviceAlarmLogDrawerEvents>()
const { error, formatApiTime, $t, loading, rows, detailOpen, currentLog, stateValue, columns, parsedAlarmInfo, openDetail, enumText, displayText } = useIotDeviceAlarmLogDrawer(props, emit)
</script>

<style scoped src="./IotDeviceAlarmLogDrawer.css"></style>
