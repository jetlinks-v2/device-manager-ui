<template>
  <section class="logs-tab" :aria-label="$t('IotDeviceDetail.logs.aria')">
    <a-modal
      v-model:open="detailOpen"
      :title="$t('IotDeviceDetail.logs.detailTitle')"
      :footer="null"
      :width="700"
    >
      <a-textarea
        class="logs-detail"
        :value="detailContent"
        :rows="15"
        readonly
        :bordered="false"
      />
    </a-modal>

    <div class="filter-bar logs-filter">
      <a-input
        v-model:value="keyword"
        class="logs-search"
        :placeholder="$t('IotDeviceDetail.logs.searchPlaceholder')"
        allow-clear >
        <template #prefix>
          <AIcon type="SearchOutlined" aria-hidden="true" />
        </template>
      </a-input>

      <a-select
        v-model:value="typeFilter"
        :aria-label="$t('IotDeviceDetail.logs.filterType')"
        :options="typeFilterOptions"
      />
      <span class="logs-total">{{ $t('IotDeviceDetail.logs.filteredTotal', { filtered: filteredRows.length, total: rows.length }) }}</span>
    </div>

    <div v-if="pagedRows.length" class="logs-table">
      <div class="logs-row logs-row--head">
        <span>{{ $t('IotDeviceDetail.logs.column.type') }}</span>
        <span>{{ $t('IotDeviceDetail.logs.column.time') }}</span>
        <span>{{ $t('IotDeviceDetail.logs.column.content') }}</span>
        <span>{{ $t('IotDeviceDetail.common.action') }}</span>
      </div>
      <div v-for="row in pagedRows" :key="row.id" class="logs-row">
        <span class="logs-type">{{ row.typeText }}</span>
        <time>{{ row.happenedAt }}</time>
        <p>{{ row.message }}</p>
        <span>
          <a-tooltip :title="$t('IotDeviceDetail.logs.viewDetail')">
            <a-button type="default" size="small" class="logs-action shell-compact-action" :aria-label="$t('IotDeviceDetail.logs.viewDetail')" @click="openDetail(row)">
              <template #icon>
                <AIcon type="SearchOutlined" aria-hidden="true" />
              </template>
            </a-button>
          </a-tooltip>
        </span>
      </div>
    </div>

    <CloudEmpty v-else class="empty-state logs-empty">
      <template #description>
        <strong class="empty-state__title">{{ rows.length ? $t('IotDeviceDetail.logs.emptyNoMatch') : $t('IotDeviceDetail.logs.emptyNoLogs') }}</strong>
        <span v-if="rows.length">{{ $t('IotDeviceDetail.logs.emptyAdjustFilter') }}</span>
      </template>
    </CloudEmpty>

    <footer v-if="filteredRows.length" class="logs-pagination" :aria-label="$t('IotDeviceDetail.logs.pagination')">
      <a-pagination
        size="default"
        v-model:current="currentPage"
        v-model:page-size="pageSize"
        :total="filteredRows.length"
        :page-size-options="antPageSizeOptions"
        :show-total="showPaginationTotal"
        show-size-changer
      />
    </footer>
  </section>
</template>

<script setup lang="ts">

import { useIotDeviceLogsTab, IotDeviceLogsTabProps } from './useIotDeviceLogsTab'
const props = defineProps(IotDeviceLogsTabProps)

const { $t, keyword, typeFilter, currentPage, pageSize, detailOpen, detailContent, antPageSizeOptions, rows, typeFilterOptions, filteredRows, pagedRows, showPaginationTotal, openDetail } = useIotDeviceLogsTab(props)
</script>

<style scoped src="./IotDeviceLogsTab.css"></style>
