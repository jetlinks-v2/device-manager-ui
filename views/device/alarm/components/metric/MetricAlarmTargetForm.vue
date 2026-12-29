<template>
  <a-alert v-if="alarm.editingId && !alarm.loadingConfigs && !alarm.loadingOutputs && !alarm.configError && !alarm.outputError && !alarm.output"
    type="warning" show-icon :message="$t('DeviceAlarm.metric.unavailable')" />
  <a-form-item v-if="!alarm.lockedScope && (!alarm.editingId || alarm.form.productId)" :label="$t('DeviceAlarm.form.product')" html-for="metric-alarm-product" required>
    <IotAlarmTargetSelect id="metric-alarm-product" :model-value="alarm.form.productId" :selected-option="selectedProduct"
      :request="productRequest ?? emptyProducts" :disabled="Boolean(alarm.editingId)" :placeholder="$t('DeviceAlarm.placeholder.productSearch')"
      :aria-label="$t('DeviceAlarm.form.product')" @change="alarm.pickProduct" />
  </a-form-item>
  <a-form-item :label="$t('DeviceAlarm.metric.scope')" required>
    <a-radio-group :value="alarm.form.source" :disabled="alarm.lockedScope || Boolean(alarm.editingId) || alarm.saving"
      :aria-label="$t('DeviceAlarm.metric.scope')" @update:value="alarm.pickScope">
      <a-radio-button value="device">{{ $t('DeviceAlarm.metric.singleDevice') }}</a-radio-button>
      <a-radio-button value="product">{{ $t('DeviceAlarm.metric.allDevices') }}</a-radio-button>
    </a-radio-group>
    <template v-if="alarm.form.source === 'product'" #extra>{{ $t('DeviceAlarm.metric.allDevicesHint') }}</template>
  </a-form-item>
  <a-form-item v-if="alarm.form.source === 'device'" :label="$t('DeviceAlarm.form.deviceRange')" html-for="metric-alarm-device" required>
    <IotAlarmTargetSelect id="metric-alarm-device" :key="alarm.form.productId" :model-value="alarm.form.targetId || undefined"
      :selected-option="selectedDevice"
      :request="alarm.requestDevices" :disabled="alarm.lockedScope || Boolean(alarm.editingId) || !alarm.form.productId" :reload-key="deviceReload" load-on-reload
      :placeholder="$t(alarm.form.productId ? 'DeviceAlarm.metric.chooseDevice' : 'DeviceAlarm.metric.chooseProductFirst')" :aria-label="$t('DeviceAlarm.form.deviceRange')" @change="alarm.pickDevice" />
    <template v-if="alarm.deviceError" #extra>
      {{ $t('DeviceAlarm.metric.lookupFailed') }}
      <a-button size="small" type="link" @click="deviceReload++">{{ $t('DeviceAlarm.workspace.retry') }}</a-button>
    </template>
  </a-form-item>
  <a-form-item :label="$t('DeviceAlarm.metric.config')" html-for="metric-alarm-config" required>
    <a-select id="metric-alarm-config" :value="alarm.config?.id" :options="configs" :loading="alarm.loadingConfigs"
      :disabled="alarm.lockedScope || Boolean(alarm.editingId) || !alarm.form.targetId || alarm.loadingConfigs" allow-clear show-search option-filter-prop="label"
      :placeholder="$t('DeviceAlarm.metric.chooseConfig')" :aria-label="$t('DeviceAlarm.metric.config')" @update:value="value => alarm.pickConfig(typeof value === 'string' ? value : undefined)">
      <template #option="option"><SelectOption class="metric-alarm-option" :label="option.label" :icon="option.icon" :description="option.description" :title="option.title" /></template>
    </a-select>
    <template v-if="alarm.configError" #extra>
      {{ $t('DeviceAlarm.metric.lookupFailed') }}
      <a-button size="small" type="link" @click="alarm.retryConfigs">{{ $t('DeviceAlarm.workspace.retry') }}</a-button>
    </template>
    <template v-else-if="alarm.form.targetId && !alarm.loadingConfigs && !configs.length" #extra>{{ $t('DeviceAlarm.metric.noConfig') }}</template>
  </a-form-item>
  <a-form-item :label="$t('DeviceAlarm.metric.output')" html-for="metric-alarm-output" required>
    <a-select id="metric-alarm-output" :value="alarm.output?.id" :options="outputs" :loading="alarm.loadingOutputs"
      :disabled="Boolean(alarm.editingId) || !alarm.config || alarm.loadingOutputs" allow-clear show-search option-filter-prop="label"
      :placeholder="$t('DeviceAlarm.metric.chooseOutput')" :aria-label="$t('DeviceAlarm.metric.output')" @update:value="value => alarm.pickOutput(typeof value === 'string' ? value : undefined)">
      <template #option="option"><SelectOption class="metric-alarm-option" :label="option.label" :icon="option.icon" :description="option.description" :title="option.title" /></template>
    </a-select>
    <template v-if="alarm.outputError" #extra>
      {{ $t('DeviceAlarm.metric.lookupFailed') }}
      <a-button size="small" type="link" @click="alarm.pickConfig(alarm.config?.id, Boolean(alarm.editingId))">{{ $t('DeviceAlarm.workspace.retry') }}</a-button>
    </template>
    <template v-else-if="alarm.config && !alarm.loadingOutputs && !outputs.length" #extra>{{ $t('DeviceAlarm.metric.noOutput') }}</template>
  </a-form-item>
</template>

<script setup lang="ts">
// 指标选择由编辑会话负责，输出单位仅作提示，切换字典不触发目录请求。
import { propertyUnitSymbols } from '../../hooks/usePropertyUnits'
import { computed, ref, type UnwrapNestedRefs } from 'vue'
import { useI18n } from 'vue-i18n'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import IotAlarmTargetSelect, { type IotAlarmTargetSelectOption, type IotAlarmTargetSelectQuery } from '../IotAlarmTargetSelect.vue'
import type { useMetricAlarmEditor } from '../../hooks/useMetricAlarmEditor'
import { metricAlarmProperty, readMetricAlarmConfigSummary } from '../../metricAlarm'
import { formatPropertyUnit, isNumberProperty } from '../../utils'

const props = defineProps<{
  alarm: UnwrapNestedRefs<ReturnType<typeof useMetricAlarmEditor>>
  productRequest?: (query: IotAlarmTargetSelectQuery) => Promise<{ data: IotAlarmTargetSelectOption[] }>
}>()
const emptyProducts = async () => ({ data: [] })
const { t: $t, locale } = useI18n()
const deviceReload = ref(0)
const selectedProduct = computed(() => {
  const { productId, productName } = props.alarm.form
  return productId ? { value: productId, label: productName ?? productId } : undefined
})
const selectedDevice = computed(() => {
  const { targetId, targetName } = props.alarm.form
  return targetId ? { value: targetId, label: targetName ?? targetId } : undefined
})
const listFormat = computed(() => new Intl.ListFormat(locale.value, { type: 'conjunction', style: 'short' }))
const configs = computed(() => props.alarm.configOptions.map(config => {
  const { primary, names } = readMetricAlarmConfigSummary(config)
  const description = primary ? $t('DeviceAlarm.metric.primaryResult', { name: primary })
    : names.length ? $t('DeviceAlarm.metric.availableOutputs', { names: listFormat.value.format(names) }) : undefined
  return { value: config.id, label: config.name, icon: 'NodeIndexOutlined', description,
    title: [config.name, description].filter(Boolean).join('\n') }
}))
const outputs = computed(() => props.alarm.outputOptions.map(output => {
  const { type, elements } = output.valueType
  const typeLabel = $t(`DeviceAlarm.metric.type.${type}`)
  const unit = isNumberProperty(metricAlarmProperty(output)) ? formatPropertyUnit(output.valueType, propertyUnitSymbols.value) : undefined
  const states = type === 'enum' ? [...new Set(elements?.map(({ text, value }) => text?.trim() || String(value)))] : []
  const description = states.length ? $t('DeviceAlarm.metric.enumStates', { type: typeLabel, names: listFormat.value.format(states) })
    : unit ? `${typeLabel} · ${$t('DeviceAlarm.metric.outputUnit', { unit })}` : typeLabel
  return { value: output.id, label: output.name, icon: 'ExportOutlined', description, title: `${output.name}\n${description}` }
}))
</script>

<style scoped>
.metric-alarm-option { width: 100%; min-width: 0; max-width: 100%; }
.metric-alarm-option :deep(.select-option__text) { flex: 1; grid-template-columns: minmax(0, 1fr); }
.metric-alarm-option :deep(.select-option__text > *) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
