<template>
    <a-spin :spinning="loading">
        <a-alert v-if="error" :message="error" type="error" show-icon>
            <template #action><a-button size="small" @click="reload">{{ $t('device.detail.actions.retry') }}</a-button></template>
        </a-alert>
        <div v-if="hasPoints" style="position: relative">
            <div style="position: absolute; right: 0; top: 5px; z-index: 999">
                <a-space>
                    <a-button type="primary" @click="onStart">{{ $t('Detail.PropertyAMap.525980-0') }}</a-button>
                    <a-button type="primary" v-if="!stop" @click="onStop">{{ $t('Detail.PropertyAMap.525980-1') }}</a-button>
                    <a-button type="primary" v-else @click="onResume">{{ $t('Detail.PropertyAMap.525980-2') }}</a-button>
                </a-space>
            </div>
        </div>
        <AMapComponent v-if="hasPoints" style="height: 500px">
            <PathSimplifier :pathData="geoList" ref="amapPath"></PathSimplifier>
        </AMapComponent>
        <div v-else style="height: 500px; display: grid; place-items: center"><JEmpty /></div>
    </a-spin>
</template>

<script lang="ts" setup>
import { usePropertyHistoryMap } from './usePropertyHistoryMap'
import type { HistoryProperty } from './propertyHistoryModel'
const props = withDefaults(defineProps<{ data?: HistoryProperty; time?: number[] }>(), { data: () => ({}), time: () => [] })
const { stop, amapPath, geoList, hasPoints, loading, error, reload, onStart, onStop, onResume } = usePropertyHistoryMap(props)
</script>
