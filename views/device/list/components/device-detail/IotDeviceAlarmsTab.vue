<template>
  <section class="alarm-record-tab" :aria-label="$t('IotDeviceDetail.alarms.aria')">
    <IotDeviceAlarmHandleModal
      v-model:open="handleOpen"
      :record="currentRecord"
      :readonly="handleMode === 'view'"
      @success="reloadTable"
    />
    <IotDeviceAlarmLogDrawer
      v-model:open="logOpen"
      :record="currentRecord"
      @handle="openHandle"
    />

    <ConditionFilter
      v-model="filterTerms"
      class="alarm-record-tab__filter"
      :fields="filterFields"
      :common-fields="commonFilterFields"
      :placeholder="$t('DeviceAlarm.record.searchPlaceholder')"
      @change="handleSearch"
    />

    <JProTable
      ref="tableRef"
      row-key="id"
      mode="TABLE"
      class="alarm-record-tab__table"
      :columns="columns"
      :request="queryRecords"
      :params="tableParams"
      :defaultParams="{ sorts: [{ name: 'alarmTime', order: 'desc' }] }"
      :alertShow="false"
      :bodyStyle="{ padding: 0 }"
    >
      <template #alarmTime="record">
        {{ formatApiTime(record.alarmTime) }}
      </template>
      <template #duration="record">
        {{ formatDuration(record) }}
      </template>
      <template #alarmName="record">
        <a-tooltip :title="displayText(record.alarmName)">
          <span class="alarm-record-tab__ellipsis-trigger">
            <span class="alarm-record-tab__ellipsis">{{ displayText(record.alarmName) }}</span>
          </span>
        </a-tooltip>
      </template>
      <template #level="record">
        <span>{{ levelLabel(record.level ?? record.alarmLevel) }}</span>
      </template>
      <template #triggerDesc="record">
        <a-tooltip :title="displayText(record.triggerDesc)">
          <span class="alarm-record-tab__ellipsis-trigger">
            <span class="threshold">
              <span class="alarm-record-tab__ellipsis">{{ displayText(record.triggerDesc) }}</span>
            </span>
          </span>
        </a-tooltip>
      </template>
      <template #actualDesc="record">
        <a-tooltip :title="displayText(record.actualDesc, $t('comm.table.empty-2'))">
          <span class="alarm-record-tab__ellipsis-trigger">
            <span class="alarm-record-tab__ellipsis">{{ displayText(record.actualDesc, $t('comm.table.empty-2')) }}</span>
          </span>
        </a-tooltip>
      </template>
      <template #handleTime="record">
        {{ record.handleTime ? formatApiTime(record.handleTime) : $t('comm.table.empty-2') }}
      </template>
      <template #handleType="record">
        {{ enumText(record.handleType) }}
      </template>
      <template #state="record">
        <a-tag :color="enumValue(record.state) === 'normal' ? 'success' : 'error'">
          {{ stateLabel(record.state) }}
        </a-tag>
      </template>
      <template #actions="record">
        <a-space>
          <a-button type="default" size="small" class="shell-compact-action" @click="enumValue(record.state) === 'normal' ? openView(record) : openHandle(record)">
            {{ enumValue(record.state) === 'normal' ? $t('DeviceAlarm.record.detail') : $t('DeviceAlarm.record.handle') }}
          </a-button>
          <a-button type="default" size="small" class="shell-compact-action" @click="openLog(record)">
            {{ $t('DeviceAlarm.record.log') }}
          </a-button>
        </a-space>
      </template>
      <template #emptyText>
        <CloudEmpty :description="$t('DeviceAlarm.record.empty')" />
      </template>
    </JProTable>
  </section>
</template>

<script setup lang="ts">
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import IotDeviceAlarmHandleModal from './IotDeviceAlarmHandleModal.vue'
import IotDeviceAlarmLogDrawer from './IotDeviceAlarmLogDrawer.vue'
import { useIotDeviceAlarmsTab, IotDeviceAlarmsTabProps } from './useIotDeviceAlarmsTab'
const props = defineProps<IotDeviceAlarmsTabProps>()

const { formatApiTime, resetSearch, $t, tableRef, filterTerms, currentRecord, handleOpen, logOpen, handleMode, commonFilterFields, filterFields, columns, tableParams, queryRecords, handleSearch, reloadTable, openHandle, openView, openLog, enumValue, enumText, stateLabel, levelLabel, displayText, formatDuration } = useIotDeviceAlarmsTab(props)
defineExpose({ resetSearch })
</script>

<style scoped src="./IotDeviceAlarmsTab.css"></style>
