<template>
  <div class="mm-codec-fields">
    <div class="mm-codec-field">
      <a-tooltip :title="model.getCodecFilterHint(record.registerStr)"><span class="mm-codec-label"><AIcon type="CodeOutlined" aria-hidden="true" />{{ t('ModbusMapping.workspace.dataType') }}</span></a-tooltip>
      <MappingCell :model="model" :record="record" field="codec" />
    </div>
    <div class="mm-codec-field">
      <span class="mm-codec-label"><AIcon type="SwapOutlined" aria-hidden="true" />{{ t('ModbusMapping.workspace.byteOrder') }}</span>
      <Editable v-if="layoutOptions.length" mode="form" :value="record.layout" type="select" :component-props="{ options: layoutOptions, 'aria-label': t('ModbusMapping.workspace.byteOrder') }" @update:value="record.layout = String($event)" />
      <small v-else class="mm-layout-reason">{{ t('ModbusMapping.layout.state.' + model.getLayoutState(record.registerStr)) }}</small>
    </div>
    <div v-if="record.codec && model.isNumericCodec(record.codec) && model.doParseRegisterStr(record.registerStr)" class="mm-numeric-fields">
      <div class="mm-codec-field"><a-tooltip :title="t('ModbusMapping.ui.scaleHint')"><span class="mm-codec-label">{{ t('ModbusMapping.ui.scale') }}</span></a-tooltip><Editable mode="form" :value="record.scaleFactor" type="number" :component-props="{ precision: 15, stringMode: true, formatter: formatFactor, step: 1e-12, placeholder: '1', 'aria-label': t('ModbusMapping.ui.scaleFactor') }" @update:value="model.onTableScaleFactorChange(record, $event as number | string | null)" /></div>
      <div class="mm-codec-field"><a-tooltip :title="t('ModbusMapping.ui.decimalHint')"><span class="mm-codec-label">{{ t('ModbusMapping.ui.decimals') }}</span></a-tooltip><Editable mode="form" :value="record.scale" type="number" :component-props="{ min: -1, precision: 0, placeholder: '-1', 'aria-label': t('ModbusMapping.ui.decimalPlaces') }" @update:value="model.onTableScaleChange(record, $event as number | null)" /></div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import type { ModbusMappingView } from '../useModbusMapping'
import type { ModbusSimpleMapping } from '../types'
import MappingCell from './MappingCell.vue'
const props = defineProps<{ model: ModbusMappingView; record: ModbusSimpleMapping }>()
const { t } = useI18n()
const layoutOptions = computed(() => props.model.getLayoutOptions(props.record.registerStr).map(option => ({ value: option.value, label: props.model.layoutShortLabel(option.value), description: option.desc })))
const formatFactor = (value: string | number | undefined, info: { userTyping: boolean; input: string }) => info.userTyping ? info.input : value == null || value === '' ? '' : String(Number(value))
</script>
<style scoped lang="less" src="./CodecFields.less" />
