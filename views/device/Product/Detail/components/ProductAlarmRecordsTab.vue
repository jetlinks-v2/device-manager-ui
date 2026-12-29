<template>
  <section class="product-alarm-records">
    <IotDeviceAlarmHandleModal v-model:open="handleOpen" :record="currentRecord" :readonly="handleMode === 'view'" @success="reload" />
    <IotDeviceAlarmLogDrawer v-model:open="logOpen" :record="currentRecord" @handle="openHandle" />
    <a-alert v-if="error" type="error" show-icon :message="$t('Product.directory.loadFailed')">
      <template #action>
        <a-button size="small" @click="reload">{{ $t('Product.directory.retry') }}</a-button>
      </template>
    </a-alert>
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
      :bodyStyle="{ padding: 0, background: 'transparent' }"
      @request-error="handleRequestError"
    >
      <template #alarmTime="record"><span class="tabular-nums">{{ formatTime(record.alarmTime) }}</span></template>
      <template #duration="record"><span class="tabular-nums">{{ formatDuration(record) }}</span></template>
      <template #alarmName="record"><j-ellipsis>{{ text(record.alarmName) }}</j-ellipsis></template>
      <template #triggerDesc="record"><j-ellipsis>{{ text(record.triggerDesc) }}</j-ellipsis></template>
      <template #actualDesc="record"><j-ellipsis>{{ text(record.actualDesc, $t('comm.table.empty-2')) }}</j-ellipsis></template>
      <template #handleTime="record"><span class="tabular-nums">{{ record.handleTime ? formatTime(record.handleTime) : $t('comm.table.empty-2') }}</span></template>
      <template #state="record">
        <StatusTag
          :bordered="false"
          :status="stateValue(record) === 'normal' ? 'success' : 'error'"
          :text="stateText(record)"
        />
      </template>
      <template #actions="record">
        <TableActions>
          <TableActionsItem v-if="stateValue(record) === 'normal'" common>
            <j-permission-button
              type="link"
              has-permission="rule-engine/Alarm/Log:view"
              @click="openView(record)"
            >
              {{ $t('DeviceAlarm.record.detail') }}
            </j-permission-button>
          </TableActionsItem>
          <TableActionsItem v-else common>
            <j-permission-button
              type="link"
              has-permission="rule-engine/Alarm/Log:action"
              @click="openHandle(record)"
            >
              {{ $t('DeviceAlarm.record.handle') }}
            </j-permission-button>
          </TableActionsItem>
          <TableActionsItem common>
            <j-permission-button
              type="link"
              has-permission="rule-engine/Alarm/Log:view"
              @click="openLog(record)"
            >
              {{ $t('DeviceAlarm.record.log') }}
            </j-permission-button>
          </TableActionsItem>
        </TableActions>
      </template>
      <template #emptyText>
        <div>
          <CloudEmpty
            v-if="loadedSuccessfully && !error"
            :search="submittedTerms"
            :search-name="$t('Product.detail.alarmRecords')"
            :description="$t('Product.detail.alarmEmpty')"
          />
        </div>
      </template>
    </JProTable>
  </section>
</template>

<script setup lang="ts">
import { StatusTag, TableActions, TableActionsItem } from '@jetlinks-web-core/components'
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import IotDeviceAlarmHandleModal from '@device-manager-ui/views/device/list/components/device-detail/IotDeviceAlarmHandleModal.vue'
import IotDeviceAlarmLogDrawer from '@device-manager-ui/views/device/list/components/device-detail/IotDeviceAlarmLogDrawer.vue'
import { useProductAlarmRecords } from '../hooks/useProductAlarmRecords'

const {
  tableRef, filterTerms, submittedTerms, currentRecord, handleOpen, logOpen, handleMode,
  loadedSuccessfully, error, commonFields, filterFields, columns, tableParams,
  queryRecords, handleRequestError, submitSearch, reload, openHandle, openView, openLog,
  stateValue, stateText, text, formatTime, formatDuration, $t,
} = useProductAlarmRecords()
</script>

<style scoped lang="less">
.product-alarm-records { display: grid; gap: 16px; }
.tabular-nums { font-variant-numeric: tabular-nums; }
</style>
