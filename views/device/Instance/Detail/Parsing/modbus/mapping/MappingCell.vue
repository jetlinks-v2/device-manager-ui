<template>
  <Editable mode="form" class="mm-mapping-value" :value="value" :type="field === 'register' ? 'string' : 'select'" :allow-custom="field === 'property'" :component-props="{ options, allowClear: field !== 'register', disabled: field === 'codec' && !model.doParseRegisterStr(record.registerStr), placeholder, 'aria-label': label }" @update:value="update">
    <span class="mm-mapping-value__text" :class="{ 'is-empty': !value }" :title="display || placeholder">{{ display || placeholder }}</span><AIcon v-if="field === 'register'" type="EditOutlined" class="inline-edit-trigger__icon" aria-hidden="true" />
  </Editable>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import type { ModbusMappingView } from '../useModbusMapping'
import type { ModbusSimpleMapping, ModbusMappingField } from '../types'
const props = defineProps<{ model: ModbusMappingView; record: ModbusSimpleMapping; field: ModbusMappingField }>()
const { t } = useI18n()
const label = computed(() => t(props.field === 'property' ? 'ModbusMapping.field.property' : props.field === 'register' ? 'ModbusMapping.field.registerAddress' : 'ModbusMapping.workspace.dataType'))
const placeholder = computed(() => t(props.field === 'property' ? 'ModbusMapping.workspace.noProperty' : props.field === 'register' ? 'ModbusMapping.ui.addressPlaceholder' : 'ModbusMapping.workspace.noCodec'))
const value = computed(() => props.field === 'property' ? props.record.property : props.field === 'register' ? props.record.registerStr : props.record.codec)
const display = computed(() => props.field === 'property' ? props.model.getPropNameById(value.value) || value.value : props.field === 'codec' && value.value ? props.model.shortCodecLabel(value.value) : value.value)
const options = computed(() => props.field === 'property'
  ? props.model.propertyOptions.map(option => ({ value: option.value, label: option.label || option.value, description: option.description ? `${option.value} · ${option.description}` : option.value }))
  : props.field === 'codec' ? props.model.getCodecOptionsForCount(props.record.registerStr).flatMap(group => group.options.map(option => ({ value: option.value, label: props.model.shortCodecLabel(option.value), description: option.desc }))) : undefined)
function update(value: unknown) {
  const text = value == null ? '' : String(value)
  if (props.field === 'property') props.model.onPropertyAcUpdate(text, props.record)
  else if (props.field === 'register') { props.record.registerStr = text; props.model.onRegisterStrChange(props.record) }
  else { props.record.codec = text; props.model.onCodecChange(props.record) }
}
</script>
<style scoped>
.mm-mapping-value { width: 100%; }
.mm-mapping-value__text { overflow: hidden; text-overflow: ellipsis; }
.mm-mapping-value__text.is-empty { color: var(--jet-theme-text-secondary); font-weight: 400; }
</style>
