<template>
  <DeviceTable ref="tableRef" type="Self" :productId="productId" :data="data" />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import DeviceTable from './DeviceTable.vue'
import type { ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import type { FirmwareSelectionResult } from '../firmwareDeviceSelection'
withDefaults(defineProps<{ productId?: string; data?: ConditionFilterTerm[] }>(), { productId: '', data: () => [] })
const tableRef = ref<{ onSave: () => Promise<FirmwareSelectionResult> }>()
// 历史入口保留 expose 命令，新的选择弹窗直接组合 DeviceTable。
const onSave = async () => tableRef.value?.onSave() ?? false
defineExpose({ onSave })
</script>

<style lang="less" scoped>

</style>
