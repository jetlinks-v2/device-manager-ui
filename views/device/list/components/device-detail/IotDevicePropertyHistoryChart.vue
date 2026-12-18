<template>
  <a-alert v-if="error" type="error" show-icon :message="error" />
  <a-spin :spinning="loading">
    <div class="property-history-chart">
      <div class="property-history-chart__toolbar">
        <span>{{ $t('IotDeviceDetail.propertyChart.period') }}</span>
        <a-select
          v-model:value="cycle"
          class="property-history-chart__select"
          :options="periodOptions"
          @change="queryCharts"
        />
        <template v-if="cycle !== '*' && isNumericProperty">
          <span>{{ $t('IotDeviceDetail.propertyChart.aggregation') }}</span>
          <a-select
            v-model:value="agg"
            class="property-history-chart__select"
            @change="queryCharts"
          >
            <a-select-option value="AVG">{{ $t('IotDeviceDetail.propertyChart.agg.avg') }}</a-select-option>
            <a-select-option value="MAX">{{ $t('IotDeviceDetail.propertyChart.agg.max') }}</a-select-option>
            <a-select-option value="MIN">{{ $t('IotDeviceDetail.propertyChart.agg.min') }}</a-select-option>
            <a-select-option value="COUNT">{{ $t('IotDeviceDetail.propertyChart.agg.count') }}</a-select-option>
          </a-select>
        </template>
      </div>

      <div class="property-history-chart__body">
        <JEcharts v-if="chartsList.length" class="property-history-chart__chart" :option="chartOption" />
        <CloudEmpty v-else class="property-history-chart__empty" :description="$t('IotDeviceDetail.propertyDetail.emptyChart')" />
      </div>
    </div>
  </a-spin>
</template>

<script setup lang="ts">

import { useIotDevicePropertyHistoryChart, IotDevicePropertyHistoryChartProps } from './useIotDevicePropertyHistoryChart'
const props = defineProps(IotDevicePropertyHistoryChartProps)

const { error, $t, cycle, agg, loading, chartsList, periodOptions, isNumericProperty, queryCharts, chartOption } = useIotDevicePropertyHistoryChart(props)
</script>

<style scoped src="./IotDevicePropertyHistoryChart.css"></style>
