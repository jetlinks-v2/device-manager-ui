<template>
    <a-spin :spinning="loading">
        <a-alert v-if="error" :message="error" type="error" show-icon>
            <template #action><a-button size="small" @click="queryCharts">{{ $t('device.detail.actions.retry') }}</a-button></template>
        </a-alert>
        <div>
            <a-space>
                <div>
                    {{ $t('Detail.Charts.511613-0') }}
                    <a-select
                        v-model:value="cycle"
                        style="width: 120px"
                        :options="periodOptions"
                        @change="queryCharts"
                    >
                    </a-select>
                </div>
                <div v-if="cycle !== '*' && _type">
                    {{ $t('Detail.Charts.511613-1') }}
                    <a-select
                        v-model:value="agg"
                        style="width: 120px"
                        @change="queryCharts"
                    >
                        <a-select-option value="AVG">{{ $t('Detail.Charts.511613-2') }}</a-select-option>
                        <a-select-option value="MAX">{{ $t('Detail.Charts.511613-3') }}</a-select-option>
                        <a-select-option value="MIN">{{ $t('Detail.Charts.511613-4') }}</a-select-option>
                        <a-select-option value="COUNT">{{ $t('Detail.Charts.511613-5') }}</a-select-option>
                    </a-select>
                </div>
            </a-space>
        </div>
        <div style="width: 100%; height: 500px">
            <Chart :options="options" v-if="chartsList.length" @error="onChartError" />
            <JEmpty v-else />
        </div>
    </a-spin>
</template>

<script lang="ts" setup>
import Chart from './Chart.vue'
import { usePropertyHistoryChart } from './usePropertyHistoryChart'
import type { HistoryProperty } from './propertyHistoryModel'
const props = withDefaults(defineProps<{ data?: HistoryProperty; time?: number[] }>(), { data: () => ({}), time: () => [] })
const { cycle, agg, _type, periodOptions, chartsList, options, loading, error, queryCharts, onChartError } = usePropertyHistoryChart(props)
</script>
