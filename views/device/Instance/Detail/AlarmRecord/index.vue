<template>
  <div style='margin-bottom: 16px' v-if="type === 'product'">
    <AIcon type="InfoCircleOutlined" style="margin-right: 3px" />
    {{ $t('Alarm.index.101383-17') }}
  </div>
  <pro-search
      :columns="columns"
      target="device-instance"
      type="simple"
      @search="handleSearch"
      style="padding: 0;"
  />
  <div v-if="current?.id">
    <JProTable
        ref="deviceAlarm"
        :columns="columns"
        mode="TABLE"
        :request="queryAlarmRecord"
        :defaultParams="defaultParams"
        :params="params"
        style="padding: 0"
    >
      <template #alarmTime="slotProps">
        {{ dayjs(slotProps.alarmTime).format('YYYY-MM-DD HH:mm:ss') }}
      </template>
      <template #duration="slotProps">
        <Duration :data="slotProps"/>
      </template>
      <template #handleTime="slotProps">
        {{
          slotProps.handleTime
              ? dayjs(slotProps.handleTime).format('YYYY-MM-DD HH:mm:ss')
              : $t('comm.table.empty-2')
        }}
      </template>
      <template #targetName="slotProps">
        <div class="sourceName">
          <div class="name">{{ $t('Alarm.index.101383-0') }}</div>
          <div class="deviceId" @click="() => gotoDevice(slotProps.targetId || slotProps.sourceId)">
            <j-ellipsis>
              {{ slotProps.targetName || slotProps.sourceName }}
            </j-ellipsis>
          </div>
        </div>
      </template>
      <template #handleType="slotProps">
        {{ slotProps?.handleType?.text || $t('comm.table.empty-2') }}
      </template>
      <template #level="slotProps">
        {{getLevelData(slotProps) }}
      </template>
      <template #state="slotProps">
        {{ slotProps?.state?.value === 'normal' ? $t('Alarm.index.101383-1') : $t('Alarm.index.101383-2') }}
      </template>
      <template #actions="slotProps">
        <a-space>
          <template v-for="i in getActions(slotProps)" :key="i.key">
            <j-permission-button
                :popConfirm="i.popConfirm"
                :tooltip="{
                            ...i.tooltip,
                        }"
                @click="i.onClick"
                type="link"
                style="padding: 0 5px"
                :hasPermission="
                            i.key === 'solve'
                                ? 'rule-engine/Alarm/Log:action'
                                : 'rule-engine/Alarm/Log:view'
                        "
            >
              {{ i.text }}
            </j-permission-button>
          </template>
        </a-space>
      </template>
    </JProTable>
  </div>
  <SolveComponent
      v-if="solveVisible"
      :data="currentAlarm"
      :solveType="solveType"
      :goal="type"
      :handleDes="handleDescription"
      @closeSolve="closeSolve"
      @refresh="solveRefresh"
  />
  <AlarmLog
      v-if="visibleDrawer"
      :data="currentAlarm"
      :goal="type"
      @closeDrawer="visibleDrawer = false"
      @refreshTable="refresh"
  />
</template>

<script setup lang="ts">
import AlarmLog from './components/AlarmLog.vue';
import SolveComponent from './components/SolveComponent.vue'
import Duration from './components/Duration.vue'
import { useDeviceAlarmRecords, DeviceAlarmRecordsProps } from './useDeviceAlarmRecords'
const props = defineProps(DeviceAlarmRecordsProps)

const { dayjs, $t, device, product, current, queryAlarmRecord, columns, params, handleDescription, deviceAlarm, solveVisible, solveType, currentAlarm, visibleDrawer, defaultParams, handleSearch, getLevelData, getActions, closeSolve, gotoDevice, refresh, solveRefresh } = useDeviceAlarmRecords(props)
</script>
<style lang="less" scoped src="./DeviceAlarmRecords.less"></style>
