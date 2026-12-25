<template>
  <section class="logs-pro-tab">
    <IotDeviceLogDetailDrawer
      :open="detailOpen"
      :device="device"
      :row="selectedLog"
      @update:open="detailOpen = $event"
    />

    <a-alert v-if="loadError" type="error" show-icon :message="loadError">
      <template #action>
        <a-button size="small" @click="retry">{{ $t('UnifiedDeviceList.retry') }}</a-button>
      </template>
    </a-alert>

    <ConditionFilter
      v-model="filterTerms"
      class="logs-pro-tab__filter"
      :fields="filterFields"
      :common-fields="filterCommonFields"
      :placeholder="$t('IotDeviceDetail.logsSearch.searchPlaceholder')"
      @change="handleSearch"
    />

    <ProTable
      ref="tableRef"
      mode="TABLE"
      row-key="id"
      class="logs-pro-tab__table"
      :columns="columns"
      :request="queryLogs"
      :params="tableParams"
      :default-params="{ sorts: [{ name: 'timestamp', order: 'desc' }] }"
      :pagination="{ isShowContent: false, showQuickJumper: false }"
      :alert-show="false"
      :body-style="{ padding: 0, background: 'transparent' }"
      @request-error="onRequestError"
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
        <div class="logs-pro-tab__empty">
          <template v-if="loading" />
          <CloudEmpty v-else-if="!loadError" :search="hasSearch" :description="$t('IotDeviceDetail.logsSearch.empty')" />
        </div>
      </template>
    </ProTable>
  </section>
</template>

<script setup lang="ts">
import { ProTable } from '@jetlinks-web-core/components'
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import IotDeviceLogDetailDrawer from './IotDeviceLogDetailDrawer.vue'
import { useIotDeviceLogsSearchTableTab, IotDeviceLogsSearchTableTabProps } from './useIotDeviceLogsSearchTableTab'

defineOptions({ name: 'IotDeviceLogsSearchTableTab' })

const props = defineProps<IotDeviceLogsSearchTableTabProps>()

const {
  $t,
  tableRef,
  filterTerms,
  detailOpen,
  selectedLog,
  filterCommonFields,
  filterFields,
  hasSearch,
  loadError,
  loading,
  columns,
  tableParams,
  queryLogs,
  onRequestError,
  retry,
  handleSearch,
  openDetail,
} = useIotDeviceLogsSearchTableTab(props)
</script>

<style scoped src="./IotDeviceLogsSearchTableTab.css"></style>
