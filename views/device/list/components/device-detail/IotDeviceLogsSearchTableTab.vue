<template>
  <section class="logs-pro-tab">
    <IotDeviceLogDetailDrawer
      :open="detailOpen"
      :device="device"
      :row="selectedLog"
      @update:open="detailOpen = $event"
    />

    <ConditionFilter
      v-model="filterTerms"
      class="logs-pro-tab__filter"
      :fields="filterFields"
      :common-fields="filterCommonFields"
      :placeholder="$t('IotDeviceDetail.logsSearch.searchPlaceholder')"
      @change="handleSearch"
    />

    <JProTable
      ref="tableRef"
      mode="TABLE"
      row-key="id"
      class="logs-pro-tab__table"
      :columns="columns"
      :request="queryLogs"
      :params="tableParams"
      :defaultParams="{ sorts: [{ name: 'timestamp', order: 'desc' }] }"
      :alertShow="false"
      :bodyStyle="{ padding: 0 }"
    >
      <template #type="record">
        <a-tooltip :title="record.typeText">
          <span class="log-chip">{{ record.typeText }}</span>
        </a-tooltip>
      </template>
      <template #direction="record">
        <span class="log-direction" :data-direction="record.direction">
          {{ record.direction === 'down' ? $t('IotDeviceDetail.logs.direction.down') : $t('IotDeviceDetail.logs.direction.up') }}
        </span>
      </template>
      <template #time="record">
        <time>{{ record.happenedAt }}</time>
      </template>
      <template #content="record">
        <j-ellipsis>{{ record.message }}</j-ellipsis>
      </template>
      <template #action="record">
        <a-tooltip :title="$t('IotDeviceDetail.logsSearch.viewDetail')">
          <a-button type="default" size="small" class="shell-compact-action" :aria-label="$t('IotDeviceDetail.logsSearch.viewDetail')" @click="openDetail(record)">
            <template #icon><AIcon type="SearchOutlined" /></template>
          </a-button>
        </a-tooltip>
      </template>
      <template #emptyText>
        <CloudEmpty :description="$t('IotDeviceDetail.logsSearch.empty')" />
      </template>
    </JProTable>
  </section>
</template>

<script setup lang="ts">
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import IotDeviceLogDetailDrawer from './IotDeviceLogDetailDrawer.vue'
import { useIotDeviceLogsSearchTableTab, IotDeviceLogsSearchTableTabProps } from './useIotDeviceLogsSearchTableTab'
const props = defineProps<IotDeviceLogsSearchTableTabProps>()

const { $t, tableRef, filterTerms, detailOpen, selectedLog, filterCommonFields, filterFields, columns, tableParams, queryLogs, handleSearch, openDetail } = useIotDeviceLogsSearchTableTab(props)
</script>

<style scoped src="./IotDeviceLogsSearchTableTab.css"></style>
