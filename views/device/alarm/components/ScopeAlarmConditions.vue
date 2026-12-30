<script setup lang="ts">
import { computed, ref, shallowReactive, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { ProcessComparison } from '@jetlinks-web-core/components/ProcessEditor'
import type { ObjectPropertyMetadata } from '@jetlinks-web-core/components'
import { comparisonOperators, matchesValue, scalarLabel } from '@jetlinks-web-core/components/ProcessEditor/model'
import IotAlarmTargetSelect, { type IotAlarmTargetSelectOption as Option } from './IotAlarmTargetSelect.vue'
import { commonProperties, propertyKey, scopeOptions, type Property, type Root } from '../scopeAlarm'
import type { Condition } from '../scopeConditions'

const props = defineProps<{ modelValue: Condition[]; roots: Root[]; properties?: Property[]; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [rows: Condition[]] }>()
const { t } = useI18n()
const editing = ref(-1)
const current = computed(() => [{ value: '', label: t('DeviceAlarm.scope.currentDevice') }])
const devices = shallowReactive(new Map<string, Option>())
const ids = [...new Set(props.modelValue.flatMap(row => row.deviceId ? [row.deviceId] : []))]
if (ids.length) {
  void scopeOptions('device', { keyword: '', pageIndex: 0, pageSize: ids.length }, ids)
    .then(page => page.data.forEach(item => devices.set(item.value, item)))
    .catch(() => { /* 设备名称不可用时保留已保存的 ID */ })
}

const catalogs = shallowReactive(new Map<string, Property[] | 'loading' | 'failed'>())
const key = (row: Condition) => row.deviceId ? 'device:' + row.deviceId : JSON.stringify(props.roots)
const catalog = (row: Condition) => !row.deviceId && props.properties ? props.properties : catalogs.get(key(row))
async function load(row: Condition) {
  const roots = row.deviceId ? [{ objectType: 'device' as const, objectId: row.deviceId }] : props.roots
  if (!roots.length) return
  const id = key(row)
  catalogs.set(id, 'loading')
  try { catalogs.set(id, await commonProperties(roots)) }
  catch { catalogs.set(id, 'failed') }
}
watchEffect(() => {
  for (const row of props.modelValue) if (!catalog(row)) void load(row)
})

function metadata(property: Property): ObjectPropertyMetadata {
  const { id, name, valueType } = property
  // 条件按布尔值比较。设备的原始上下线编码由服务端按物模型解码。
  const type = valueType?.type === 'boolean'
    ? { type: 'boolean', trueText: valueType.trueText, falseText: valueType.falseText }
    : { ...valueType, type: valueType?.type ?? 'double' }
  return { id, name, valueType: type as ObjectPropertyMetadata['valueType'] }
}
const rows = computed(() => props.modelValue.map(row => {
  const result = catalog(row)
  const options = Array.isArray(result) ? result.map(property => ({
    property, value: propertyKey(property.providerId, property.id), label: [property.name, property.id, property.unit].filter(Boolean).join(' · '),
  })) : []
  const selected = options.find(item => item.value === propertyKey(row.providerId, row.property))
  const field = selected && metadata(selected.property)
  const choices = field ? comparisonOperators(field).map(value => ({ value, label: t('components.ProcessEditor.' + value) })) : []
  const unavailable = Array.isArray(result) && !selected &&
    (options.length ? !!row.property : !!row.deviceId || !props.properties)
  return { row, result, options, selected, field, choices, unavailable }
}))
const valid = computed(() => rows.value.every(({ row, field, choices }) =>
  !!field && choices.some(item => item.value === row.operator) && matchesValue(row.value, field)))
defineExpose({ valid })

function update(index: number, change: Partial<Condition>) {
  editing.value = -1
  emit('update:modelValue', props.modelValue.map((row, i) => i === index ? { ...row, ...change } : row))
}
function selectDevice(index: number, id?: string, option?: Option) {
  if (id && option) devices.set(id, option)
  if (props.modelValue[index].deviceId !== (id || undefined))
    update(index, { deviceId: id || undefined, providerId: undefined, property: undefined, value: undefined })
}
function selectProperty(index: number, key: unknown) {
  const property = rows.value[index].options.find(item => item.value === key)?.property
  update(index, { property: property?.id, providerId: property?.providerId, value: undefined,
    operator: property?.valueType?.type === 'boolean' ? 'eq' : 'gt' })
}
</script>

<template>
  <div class="conditions">
    <div v-if="rows.length">{{ t('DeviceAlarm.scope.allConditions') }}</div>
    <div v-for="({ row, result, options, selected, field, choices, unavailable }, i) in rows" :key="row.alias ?? i" class="condition">
      <IotAlarmTargetSelect :model-value="row.deviceId ?? ''" :static-options="current" :disabled="disabled"
        :selected-option="row.deviceId ? devices.get(row.deviceId) : undefined"
        :request="q => scopeOptions('device', q)" @change="(id, option) => selectDevice(i, id, option)" />
      <a-select show-search option-filter-prop="label" :value="selected?.value" :options="options"
        :loading="result === 'loading'" :disabled="disabled || !options.length" :placeholder="t('DeviceAlarm.form.property')"
        @change="key => selectProperty(i, key)" />
      <ProcessComparison v-if="field" :active="editing === i ? 'operator' : 'value'" :operator="row.operator"
        :field="field" :choices="choices" :value="row.value" :unit="selected?.property.unit" :disabled="disabled"
        :text="scalarLabel(field.valueType, row.value) ?? String(row.value ?? t('components.ProcessEditor.fill'))"
        @edit="part => editing = part === 'operator' ? i : -1" @dismiss="editing = -1" @select="operator => update(i, { operator })"
        @change="value => update(i, { value: typeof value === 'number' || typeof value === 'boolean' ? value : undefined })" />
      <a-button type="text" size="small" class="remove" :disabled="disabled" :aria-label="t('DeviceAlarm.action.delete')"
        @click="editing = -1; emit('update:modelValue', modelValue.filter((_, index) => index !== i))">
        <AIcon type="CloseOutlined" />
      </a-button>
      <div v-if="result === 'failed' || unavailable" role="alert">
        {{ t(result === 'failed' ? 'DeviceAlarm.workspace.listError' : 'DeviceAlarm.scope.none') }}
        <a-button v-if="row.deviceId || !properties" type="link" size="small" @click="load(row)">{{ t('DeviceAlarm.workspace.retry') }}</a-button>
      </div>
    </div>
    <a-button type="dashed" block :disabled="disabled || !roots.length" @click="emit('update:modelValue', [...modelValue, { operator: 'gt' }])">
      <AIcon type="PlusOutlined" />{{ t('DeviceAlarm.scope.addCondition') }}
    </a-button>
  </div>
</template>

<style scoped>
.conditions { display: grid; gap: var(--space-2); }
.condition { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 1fr) auto; align-items: center; gap: var(--space-2); }
.condition > * { min-width: 0; }
.remove { grid-column: -2; grid-row: 1; }
[role=alert] { grid-column: 1 / -1; color: var(--ant-color-error); }
@media (max-width: 600px) {
  .condition { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; }
  .condition :deep(.comparison) { grid-column: 1 / -1; }
}
</style>
