<template>
  <a-modal
    :open="visible"
    :title="title"
    width="min(920px, calc(100vw - 48px))"
    :mask-closable="false"
    destroy-on-close
    @update:open="updateOpen"
  >
    <a-alert v-if="error" type="error" show-icon :message="error" />
    <template #footer>
      <a-button type="primary" @click="updateOpen(false)">
        {{ $t('IotDeviceDetail.propertyDetail.okText') }}
      </a-button>
    </template>
    <section v-if="visible && property" class="property-detail-modal">
      <div class="detail-ranges">
        <a-segmented
          v-model:value="detailRange"
          :options="detailRangeOptions"
          @change="onRangeShortcutChange"
        />
        <a-range-picker
          :value="detailTimeRange"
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
          <template v-for="(row, index) in detailRows" :key="row.id">
            <div class="detail-list__row">
              <time>{{ row.time }}</time>
              <IotDevicePropertyValuePreview
                :value="row.value"
                :value-type="property.valueType"
                :data-type="property.dataType"
                :name="property.name"
                :thumbnail-size="40"
                :inline-structured-preview="{ controls: detailPrefix + index, expanded: selectedDetailRow === row }"
                @inspect="openRowDetail(row, $event, true)"
                @escape="collapseDetail(row, $event)"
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
                  :aria-expanded="selectedDetailRow === row"
                  :aria-controls="detailPrefix + index"
                  @click="openRowDetail(row, $event)"
                  @keydown.esc="collapseDetail(row, $event)"
                >
                  <template #icon><AIcon type="SearchOutlined" aria-hidden="true" /></template>
                </a-button>
              </a-tooltip>
            </div>
            <section
              v-if="selectedDetailRow === row"
              :id="detailPrefix + index"
              class="history-detail"
              :aria-labelledby="detailPrefix + index + '-label'"
              @keydown.esc="collapseDetail(row, $event)"
            >
              <header :id="detailPrefix + index + '-label'">
                <strong>{{ property.name }}</strong>
                <time>{{ row.time }}</time>
              </header>
              <IotDeviceHistoryValue :value="detailValue" :value-type="property.valueType" :data-type="property.dataType" />
            </section>
          </template>
          <CloudEmpty v-if="!error && !loading && !detailRows.length" class="detail-list__empty" :description="$t('IotDeviceDetail.propertyDetail.noHistory')" />
        </div>
        <footer class="detail-list-footer">
          <a-pagination
            :current="pageCurrent"
            :page-size="pageSize"
            :total="pageTotal"
            :page-size-options="pageSizeOptions"
            show-size-changer
            show-less-items
            size="default"
            @change="onPageChange"
          />
        </footer>
      </a-spin>
    </section>
  </a-modal>
</template>

<script setup lang="ts">
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import { useId } from 'vue'
import IotDeviceHistoryValue from './IotDeviceHistoryValue.vue'
import IotDevicePropertyHistoryChart from './IotDevicePropertyHistoryChart.vue'
import IotDevicePropertyTrajectory from './IotDevicePropertyTrajectory.vue'
import IotDevicePropertyValuePreview from './IotDevicePropertyValuePreview.vue'
import { useIotDevicePropertyDetailModal, type IotDevicePropertyDetailModalProps, type IotDevicePropertyDetailModalEvents } from './useIotDevicePropertyDetailModal'
// 宿主传入设备、实时属性与色调并响应 update:open。无外部插槽，底栏只确认关闭。
// 行操作和结构图标共用一个区域；展开保留原焦点，只有局部 Esc 收起时才还原焦点。
const detailPrefix = `property-history-${useId()}-`
const props = defineProps<IotDevicePropertyDetailModalProps>()
const emit = defineEmits<IotDevicePropertyDetailModalEvents>()
const {
  error, $t, visible, title, updateOpen, detailMode, detailRange, detailRangeOptions, detailTimeRange,
  detailRows, loading, pageCurrent, pageSize, pageTotal, pageSizeOptions, selectedDetailRow, detailValue,
  filterTerms, filterFields, onRangeShortcutChange, onTimeRangeChange, isGeoPointProperty,
  searchListRows, onPageChange, openRowDetail, collapseDetail,
} = useIotDevicePropertyDetailModal(props, emit)
</script>

<style scoped src="./IotDeviceDataTableTab.css"></style>
