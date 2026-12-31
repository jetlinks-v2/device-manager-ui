<template>
  <Editable
    mode="form"
    class="mm-mapping-value"
    :value="value"
    :type="field === 'register' ? 'string' : 'select'"
    :allow-custom="field === 'property'"
    :component-props="{
      options, allowClear: field !== 'register', placeholder, 'aria-label': label,
      disabled: field === 'codec' && !model.doParseRegisterStr(record.registerStr),
    }"
    @update:value="update"
  >
    <span class="mm-mapping-value__text" :class="{ 'is-empty': !value }" :title="display || placeholder">{{ display || placeholder }}</span>
    <AIcon v-if="field === 'register'" type="EditOutlined" class="inline-edit-trigger__icon" aria-hidden="true" />
  </Editable>
</template>
<script setup lang="ts">
// 属性、寄存器和编码共用行内编辑控件。选项及提示由只读行推导，控件不持有另一份业务草稿。
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import type { ModbusMappingView } from '../useModbusMapping'
import type { ModbusSimpleMapping, ModbusMappingField } from '../types'
const props = defineProps<{ model: ModbusMappingView; record: Readonly<ModbusSimpleMapping>; field: ModbusMappingField }>()
const { t } = useI18n()
const label = computed(() => t(props.field === 'property' ? 'ModbusMapping.field.property' : props.field === 'register' ? 'ModbusMapping.field.registerAddress' : 'ModbusMapping.workspace.dataType'))
const placeholder = computed(() => t(props.field === 'property' ? 'ModbusMapping.workspace.noProperty' : props.field === 'register' ? 'ModbusMapping.ui.addressPlaceholder' : 'ModbusMapping.workspace.noCodec'))
const value = computed(() => {
  const raw = props.field === 'property' ? props.record.property : props.field === 'register' ? props.record.registerStr : props.record.codec
  return props.field === 'register' ? raw : raw || undefined
})
const display = computed(() => props.field === 'property' ? props.model.getPropNameById(value.value) || value.value : props.field === 'codec' && value.value ? props.model.shortCodecLabel(value.value) : value.value)
const options = computed(() => props.field === 'property'
  ? props.model.propertyOptions.map(option => ({ value: option.value, label: option.label || option.value, description: option.description ? `${option.value} · ${option.description}` : option.value }))
  : props.field === 'codec' ? props.model.getCodecOptionsForCount(props.record.registerStr).flatMap(group => group.options.map(option => ({ value: option.value, label: props.model.shortCodecLabel(option.value), description: option.desc }))) : undefined)
function update(value: unknown) {
  // 清空和自定义属性沿用空串约定。地址、编码与字节序联动在同一次 Hook 写入中完成。
  props.model.updateField(props.record, { field: props.field, value: value == null ? '' : String(value) })
}
</script>
<style scoped>
.mm-mapping-value { width: 100%; }
.mm-mapping-value__text { overflow: hidden; text-overflow: ellipsis; }
.mm-mapping-value__text.is-empty { color: var(--jet-theme-text-secondary); font-weight: 400; }
</style>
