<template>
  <section class="product-alarm-records">
    <IotDeviceAlarmHandleModal v-model:open="handleOpen" :record="currentRecord" :readonly="handleMode === 'view'" @success="reload" />
    <IotDeviceAlarmLogDrawer v-model:open="logOpen" :record="currentRecord" @handle="openHandle" />
    <ConditionFilter v-model="filterTerms" :fields="filterFields" :common-fields="commonFields" :placeholder="$t('DeviceAlarm.record.searchPlaceholder')" @change="submitSearch" />
    <JProTable
      ref="tableRef"
      row-key="id"
      mode="TABLE"
      :columns="columns"
      :request="queryRecords"
      :params="tableParams"
      :defaultParams="{ sorts: [{ name: 'alarmTime', order: 'desc' }] }"
      :alertShow="false"
      :bodyStyle="{ padding: 0 }"
    >
      <template #alarmTime="record">{{ formatTime(record.alarmTime) }}</template>
      <template #duration="record">{{ formatDuration(record) }}</template>
      <template #alarmName="record"><j-ellipsis>{{ text(record.alarmName) }}</j-ellipsis></template>
      <template #level="record">{{ text(record.level?.text || record.level) }}</template>
      <template #triggerDesc="record"><j-ellipsis>{{ text(record.triggerDesc) }}</j-ellipsis></template>
      <template #actualDesc="record"><j-ellipsis>{{ text(record.actualDesc, $t('comm.table.empty-2')) }}</j-ellipsis></template>
      <template #handleTime="record">{{ record.handleTime ? formatTime(record.handleTime) : $t('comm.table.empty-2') }}</template>
      <template #handleType="record">{{ text(record.handleType?.text || record.handleType, $t('comm.table.empty-2')) }}</template>
      <template #state="record"><a-tag :color="stateValue(record) === 'normal' ? 'success' : 'error'">{{ stateValue(record) === 'normal' ? $t('DeviceAlarm.record.handled') : $t('DeviceAlarm.record.alarming') }}</a-tag></template>
      <template #actions="record">
        <a-space>
          <j-permission-button
            v-if="stateValue(record) === 'normal'"
            type="link"
            hasPermission="rule-engine/Alarm/Log:view"
            @click="openView(record)"
          >
            {{ $t('DeviceAlarm.record.detail') }}
          </j-permission-button>
          <j-permission-button
            v-else
            type="link"
            hasPermission="rule-engine/Alarm/Log:action"
            @click="openHandle(record)"
          >
            {{ $t('DeviceAlarm.record.handle') }}
          </j-permission-button>
          <j-permission-button type="link" hasPermission="rule-engine/Alarm/Log:view" @click="openLog(record)">{{ $t('DeviceAlarm.record.log') }}</j-permission-button>
        </a-space>
      </template>
      <template #emptyText><CloudEmpty :description="$t('Product.detail.alarmEmpty')" /></template>
    </JProTable>
  </section>
</template>

<script setup lang="ts">
import ConditionFilter, { buildQueryFilter, type ConditionFilterField, type ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import IotDeviceAlarmHandleModal from '@device-manager-ui/views/device/list/components/device-detail/IotDeviceAlarmHandleModal.vue'
import IotDeviceAlarmLogDrawer from '@device-manager-ui/views/device/list/components/device-detail/IotDeviceAlarmLogDrawer.vue'
import { useProductAlarmRecords } from '../hooks/useProductAlarmRecords'
const { productStore, tableRef, filterTerms, submittedTerms, currentRecord, handleOpen, logOpen, handleMode, commonFields, filterFields, columns, tableParams, buildTerms, queryRecords, submitSearch, reload, openHandle, openView, openLog, stateValue, text, formatTime, formatDuration, emptyResponse, $t } = useProductAlarmRecords()
</script>

<style scoped>
.product-alarm-records { display: grid; gap: 16px; }
</style>
