<template>
  <DeviceOverview :device-id="device.id" :properties="properties" />
</template>
<script setup lang="ts">
import type { PropType } from 'vue'
import type { IotDevice } from '../../types'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'
import DeviceOverview from '@device-manager-ui/components/DeviceOverview/DeviceOverview.vue'
const props = defineProps({ device: { type: Object as PropType<IotDevice>, required: true }, properties: { type: Array as PropType<RealtimePropertyRow[]>, required: true } })
</script>
