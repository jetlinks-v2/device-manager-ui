<template>
  <a-modal
    :open="open"
    :title="title"
    :width="920"
    @update:open="emit('update:open', $event)"
  >
    <a-alert v-if="error" type="error" show-icon :message="error" />
    <template #footer>
      <a-button type="primary" @click="emit('update:open', false)">
        {{ $t('IotDeviceDetail.propertyDetail.okText') }}
      </a-button>
    </template>
    <section v-if="property" class="property-detail-modal">
      <div class="detail-ranges">
        <a-segmented
          v-model:value="detailRange"
          :options="detailRangeOptions"
          @change="onRangeShortcutChange"
        />
        <a-range-picker
          v-model:value="detailTimeRange"
          show-time
          format="YYYY-MM-DD HH:mm:ss"
          @change="onTimeRangeChange"
        />
      </div>
      <a-tabs v-model:active-key="detailMode" class="detail-mode-tabs">
        <a-tab-pane key="list" :tab="$t('IotDeviceDetail.common.tab.list')" />
        <a-tab-pane key="chart" :tab="$t('IotDeviceDetail.common.tab.chart')" />
        <a-tab-pane
          v-if="isGeoPointProperty"
          key="trajectory"
          :tab="$t('IotDeviceDetail.propertyDetail.trajectory')"
        />
      </a-tabs>

      <IotDevicePropertyHistoryDetailModal
        v-model:open="rowDetailOpen"
        :row="selectedDetailRow"
        :property-name="property.name"
        :value-type="property.valueType"
        :data-type="property.dataType"
      />

      <div v-if="detailMode === 'chart'" class="detail-chart" :data-tone="tone">
        <IotDevicePropertyHistoryChart
          :device-id="deviceId"
          :property="property"
          :time-range="detailTimeRange"
        />
      </div>
      <IotDevicePropertyTrajectory
        v-else-if="detailMode === 'trajectory'"
        :device-id="deviceId"
        :property="property"
        :time-range="detailTimeRange"
      />
      <a-spin v-else :spinning="loading">
        <div class="detail-table-filter">
          <ConditionFilter
            v-model="filterTerms"
            :fields="filterFields"
            @change="searchListRows"
          />
        </div>
        <div class="detail-list">
          <div class="detail-list__row detail-list__row--head">
            <span>{{ $t('IotDeviceDetail.runtime.time') }}</span>
            <span>{{ property.name }}</span>
            <span>{{ $t('IotDeviceDetail.propertyDetail.rawValue') }}</span>
            <span>{{ $t('IotDeviceDetail.common.action') }}</span>
          </div>
          <div v-for="row in detailRows" :key="row.id" class="detail-list__row">
            <time>{{ row.time }}</time>
            <IotDevicePropertyValuePreview
              :value="row.value"
              :value-type="property.valueType"
              :data-type="property.dataType"
              :name="property.name"
              :thumbnail-size="40"
            />
            <IotDevicePropertyValuePreview
              :value="row.rawValue"
              :value-type="property.valueType"
              :data-type="property.dataType"
              :name="property.name"
              raw
            />
            <a-tooltip :title="$t('IotDeviceDetail.propertyDetail.viewDetail')">
              <a-button
                type="default"
                size="small"
                class="detail-list__action shell-compact-action"
                :aria-label="$t('IotDeviceDetail.propertyDetail.viewDetail')"
                @click="openRowDetail(row)"
              >
                <template #icon><AIcon type="SearchOutlined" aria-hidden="true" /></template>
              </a-button>
            </a-tooltip>
          </div>
          <CloudEmpty v-if="!loading && !detailRows.length" class="detail-list__empty" :description="$t('IotDeviceDetail.propertyDetail.noHistory')" />
        </div>
        <footer class="detail-list-footer">
          <a-pagination
            v-model:current="pageCurrent"
            v-model:page-size="pageSize"
            :total="pageTotal"
            :page-size-options="pageSizeOptions"
            show-size-changer
            show-less-items
            size="default"
            @change="onPageChange"
            @show-size-change="onPageChange"
          />
        </footer>
      </a-spin>
    </section>
  </a-modal>
</template>

<script setup lang="ts">
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import IotDevicePropertyHistoryDetailModal from './IotDevicePropertyHistoryDetailModal.vue'
import IotDevicePropertyHistoryChart from './IotDevicePropertyHistoryChart.vue'
import IotDevicePropertyTrajectory from './IotDevicePropertyTrajectory.vue'
import IotDevicePropertyValuePreview from './IotDevicePropertyValuePreview.vue'
import { useIotDevicePropertyDetailModal, IotDevicePropertyDetailModalProps, type IotDevicePropertyDetailModalEvents } from './useIotDevicePropertyDetailModal'
const props = defineProps<IotDevicePropertyDetailModalProps>()
const emit = defineEmits<IotDevicePropertyDetailModalEvents>()
const { error, $t, detailMode, detailRange, detailTimeRange, detailRows, loading, pageCurrent, pageSize, pageTotal, pageSizeOptions, rowDetailOpen, selectedDetailRow, title, detailRangeOptions, filterTerms, filterFields, onRangeShortcutChange, onTimeRangeChange, isGeoPointProperty, searchListRows, onPageChange, openRowDetail } = useIotDevicePropertyDetailModal(props, emit)
</script>

<style scoped src="./IotDeviceDataTableTab.css"></style>
