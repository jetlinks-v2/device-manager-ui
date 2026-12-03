<template>
  <div class="decode-debug-col decode-debug-input">
    <div class="decode-input-heading"><label :for="payloadId" class="debug-label"><AIcon type="CodeOutlined" aria-hidden="true" />{{ t('ModbusMapping.workspace.rawData') }}</label><span class="decode-auto-hint">{{ t(decoding ? 'ModbusMapping.ui.decoding' : 'ModbusMapping.debug.autoParse') }}</span><a-tooltip :title="t('ModbusMapping.debug.clear')"><a-button v-if="decodePayload" type="text" size="small" :aria-label="t('ModbusMapping.debug.clear')" @click="decodePayload = ''"><AIcon type="ClearOutlined" /></a-button></a-tooltip></div>
    <a-textarea :id="payloadId" v-model:value="decodePayload" :placeholder="t('ModbusMapping.ui.payloadPlaceholder')" :auto-size="{ minRows: 3, maxRows: 6 }" :status="decodeInputNormalized.parseError ? 'error' : undefined" class="decode-textarea" />
    <div v-if="decodePayload.trim() && decodeInputNormalized.parseError" class="decode-input-meta decode-input-meta--error" role="alert">{{ decodeInputNormalized.parseError }}</div>
    <div v-if="decodeFrameAnalysis?.fcCode === 1 || decodeFrameAnalysis?.fcCode === 2" class="decode-pdu-coil-base">
      <span>{{ t('ModbusMapping.ui.coilBase') }}</span>
      <a-input-number v-model:value="decodePduCoilBase" :min="0" :max="65535" size="small" :step="1" :aria-label="t('ModbusMapping.ui.coilBase')" />
      <a-tooltip :title="t('ModbusMapping.ui.coilBaseHint')"><AIcon type="QuestionCircleOutlined" /></a-tooltip>
    </div>
    <details class="decode-simulation">
      <summary><AIcon type="ThunderboltOutlined" aria-hidden="true" />{{ t('ModbusMapping.simulation.title') }}</summary>
      <div class="decode-sim-content">
      <p class="decode-sim-help">{{ t('ModbusMapping.simulation.description') }}</p>
      <label :for="simulationAddressId" class="decode-sim-label">{{ t('ModbusMapping.field.registerAddress') }}</label>
      <a-input :id="simulationAddressId" v-model:value="decodeSimAddressStr" allow-clear :placeholder="t('ModbusMapping.simulation.placeholder')" :status="decodeSimError ? 'error' : undefined" />
      <div v-if="decodeSimError" class="decode-sim-error" role="alert">{{ decodeSimError }}</div>
      <div v-else-if="decodeSimHexFull" class="decode-sim-preview">
        <div class="decode-sim-meta">{{ decodeSimMetaLine }}</div>
        <code class="decode-sim-hex-preview">{{ decodeSimHexFull }}</code>
      </div>
      <p v-else class="decode-sim-help">{{ t('ModbusMapping.simulation.empty') }}</p>
      <div class="decode-sim-actions">
        <a-button type="text" size="small" :disabled="!decodeSimHexFull" @click="refreshDecodeSimFrame"><AIcon type="ReloadOutlined" aria-hidden="true" />{{ t('ModbusMapping.simulation.refresh') }}</a-button>
        <a-button size="small" :disabled="!decodeSimHexFull" @click="applyDecodeSimToPayload"><AIcon type="ImportOutlined" aria-hidden="true" />{{ t('ModbusMapping.simulation.apply') }}</a-button>
      </div>
      </div>
    </details>
  </div>
</template>
<script setup lang="ts">
import { toRefs, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ModbusDecodeView } from '../useModbusMapping'
const props = defineProps<{ model: Pick<ModbusDecodeView,
  'decodePayload' | 'decodePduCoilBase' | 'decoding' | 'decodeSimAddressStr' | 'decodeSimError'
  | 'refreshDecodeSimFrame' | 'applyDecodeSimToPayload' | 'decodeSimHexFull' | 'decodeSimMetaLine'
  | 'decodeInputNormalized' | 'decodeFrameAnalysis'
> }>()
const { decodePayload, decodePduCoilBase, decoding, decodeSimAddressStr, decodeSimError, refreshDecodeSimFrame,
  applyDecodeSimToPayload, decodeSimHexFull, decodeSimMetaLine, decodeInputNormalized, decodeFrameAnalysis } = toRefs(props.model)
const payloadId = useId()
const simulationAddressId = useId()
const { t } = useI18n()
</script>
<style scoped lang="less" src="./DecodeInput.less" />
