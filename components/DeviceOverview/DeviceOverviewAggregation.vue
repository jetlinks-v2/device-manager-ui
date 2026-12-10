<template>
  <a-dropdown v-if="numeric.some(row => options(row).length > 1)" v-model:open="open" :trigger="['click']">
    <a-button type="text" size="small" :aria-label="`${t('IotDeviceDetail.propertyChart.aggregation')} · ${label}`" :aria-expanded="open" aria-haspopup="menu" @keydown.esc.stop.prevent="open = false">
      <AIcon type="FunctionOutlined" aria-hidden="true" />{{ label }}<AIcon type="DownOutlined" aria-hidden="true" />
    </a-button>
    <template #overlay>
      <a-menu selectable trigger-sub-menu-action="click" :selected-keys="selectedKeys" @click="select" @keydown.esc.stop.prevent="open = false">
        <a-menu-item key="auto">{{ t('deviceOverviewVisual.aggregation.auto') }}</a-menu-item>
        <a-menu-item v-for="option in common" :key="option">{{ name(option) }}</a-menu-item>
        <a-menu-divider v-if="numeric.length > 1" />
        <a-menu-item-group v-if="numeric.length > 1" :title="t('deviceOverviewVisual.aggregation.byProperty')">
          <a-sub-menu v-for="row in numeric" :key="row.identifier" :title="row.name">
            <a-menu-item v-for="option in options(row)" :key="JSON.stringify([row.identifier, option])">{{ name(option) }}</a-menu-item>
          </a-sub-menu>
        </a-menu-item-group>
      </a-menu>
    </template>
  </a-dropdown>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RealtimePropertyRow } from '../../views/device/list/components/device-detail/iotDeviceDetail.types'
import { deviceOverviewAggregation, deviceOverviewAggregationOptions as options, type DeviceOverviewAggregation as Aggregation, type DeviceOverviewAggregationSelection as Selection } from './deviceOverviewAggregation'
const props = defineProps<{ rows: RealtimePropertyRow[]; modelValue: Selection }>()
const emit = defineEmits<{ 'update:modelValue': [value: Selection] }>()
const { t } = useI18n()
const open = ref(false)
const numeric = computed(() => props.rows.filter(row => options(row).length))
const common = computed(() => options(numeric.value[0]).filter(option => numeric.value.every(row => options(row).includes(option))))
const operations = computed(() => numeric.value.map(row => deviceOverviewAggregation(row, props.modelValue)))
const name = (value?: string) => t(`deviceOverviewVisual.aggregation.${value ?? 'auto'}`)
const label = computed(() => name(new Set(operations.value).size === 1 ? operations.value[0] : undefined))
const selectedKeys = computed(() => [...new Set(operations.value)].flatMap(value => value ? [String(value)] : []).concat(
  numeric.value.map(row => JSON.stringify([row.identifier, deviceOverviewAggregation(row, props.modelValue)]))))
function select({ key }: { key: unknown }) {
  const value = String(key), next = { ...props.modelValue }
  if (value === 'auto') numeric.value.forEach(row => { delete next[row.identifier] })
  else if (common.value.includes(value as Aggregation)) numeric.value.forEach(row => { next[row.identifier] = value as Aggregation })
  else {
    let pair: unknown
    try { pair = JSON.parse(value) } catch { return }
    if (!Array.isArray(pair) || pair.length !== 2) return
    const row = numeric.value.find(row => row.identifier === pair[0])
    if (!row || !options(row).includes(pair[1])) return
    next[row.identifier] = pair[1]
  }
  emit('update:modelValue', next); open.value = false
}
</script>
