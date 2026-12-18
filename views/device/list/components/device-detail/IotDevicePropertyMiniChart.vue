<template>
  <a-alert v-if="error" type="error" show-icon :message="error" />
  <a-spin :spinning="loading" size="small">
    <div class="property-mini-chart">
      <Echarts v-if="hasChartData" :option="chartOption" class="property-mini-chart__body" />
      <CloudEmpty v-else class="property-mini-chart__empty" :description="$t('IotDeviceDetail.propertyChart.empty')" />
    </div>
  </a-spin>
</template>

<script setup lang="ts">
import Echarts from '@jetlinks-web-core/components/Echarts'

import { useIotDevicePropertyMiniChart, IotDevicePropertyMiniChartProps } from './useIotDevicePropertyMiniChart'
const props = defineProps(IotDevicePropertyMiniChartProps)

const { $t, loading, error, chartOption, hasChartData } = useIotDevicePropertyMiniChart(props)
</script>

<style scoped src="./IotDevicePropertyMiniChart.css"></style>
