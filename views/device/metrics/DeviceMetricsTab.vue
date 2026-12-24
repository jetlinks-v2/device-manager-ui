<template><ObjectMetrics v-if="deviceId" :context="context" :product-id="productId" /></template>
<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '@jetlinks-web-core/store'
import ObjectMetrics from './ObjectMetrics.vue'
import { readCardPropertyHistory } from './readCardPropertyHistory'
import type { MetricContext } from '@rule-engine-manager-ui/metric'
// 显式 default: undefined 避免 Vue 3 将未传可选 Boolean prop 强转为 false 而覆盖权限回退。
const props = withDefaults(defineProps<{ deviceId: string; deviceName?: string; productId?: string; editable?: boolean }>(), {
  editable: undefined,
})
const auth = useAuthStore()
const context = computed<MetricContext>(() => ({ cardPresentation: 'device-detail', readCardInputHistory: readCardPropertyHistory, ownerType: 'device', ownerId: props.deviceId, label: props.deviceName, editable: props.editable ?? auth.hasPermission(['device/Instance:update', 'iot-user/device/list:update', 'iot-user-device-list:update']) }))
</script>
