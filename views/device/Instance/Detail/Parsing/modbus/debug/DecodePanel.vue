<template>
  <div class="debug-body decode-debug-wrap">
    <div class="decode-debug-grid">
      <DecodeInput :model="model" />
      <section v-if="presentation.state !== 'invalid'" class="decode-debug-col decode-debug-parse" :aria-label="t('ModbusMapping.workspace.result')">
        <h4 class="debug-label"><AIcon :type="presentation.state === 'values' ? 'CheckCircleOutlined' : presentation.state === 'error' ? 'ExclamationCircleOutlined' : 'CodeOutlined'" aria-hidden="true" />{{ t('ModbusMapping.workspace.result') }}<span v-if="presentation.state === 'values'" class="decode-result-state">{{ t('ModbusMapping.debug.matched', { count: presentation.count }) }}</span></h4>
        <a-skeleton v-if="presentation.state === 'loading'" active :title="false" :paragraph="{ rows: 2 }" />
        <template v-else-if="model.decodeFrameAnalysis">
          <FrameDetails :analysis="model.decodeFrameAnalysis" />
          <a-alert v-if="model.decodeResult && !model.decodeResult.success && !model.decodeFrameAnalysis.isException && model.decodeFrameAnalysis.crcOk !== false" type="error" :message="t('ModbusMapping.ui.decodeFailed')" :description="model.decodeResult.reason" show-icon />
          <div v-if="presentation.state === 'empty' || presentation.state === 'pending'" class="decode-parse-empty">{{ t(presentation.state === 'empty' ? 'ModbusMapping.debug.noValues' : 'ModbusMapping.debug.waiting') }}</div>
          <div v-if="pduStrip && !model.decodeFrameAnalysis.isException" class="mp-pdu-fusion">
            <MappedPayload v-if="model.decodeShowMappingGrid && model.decodeVisualPayload?.kind === 'grid'" :model="model" :payload="model.decodeVisualPayload" />
            <template v-else>
              <div v-if="model.decodeVisualPayload?.kind === 'fallback'" class="decode-visual-fallback">
                <div class="dvm-fallback-note">{{ model.decodeVisualPayload.note }}</div>
                <div v-for="(value, key) in model.decodeVisualPayload.props" :key="String(key)" class="dvm-fallback-row"><span class="dvm-fallback-k">{{ model.getPropNameById(String(key)) || key }}</span><span class="dvm-fallback-v">{{ model.formatDecodePropValue(value) }}</span></div>
              </div>
              <details class="decode-raw-bytes">
                <summary>{{ t('ModbusMapping.workspace.bytes') }}</summary>
                <div class="dvm-byte-strip dvm-byte-strip--plain" :class="pduStrip.fc === 1 || pduStrip.fc === 2 ? 'dvm-byte-strip--bit' : 'dvm-byte-strip--word-plain'">
                  <div v-for="(byte, index) in pduStrip.data" :key="index" class="dvm-byte-cell">
                    <div class="dvm-byte-idx">D{{ index }}</div>
                    <div class="dvm-byte-hex dvm-t-x">{{ byte.toString(16).padStart(2, '0').toUpperCase() }}</div>
                    <div class="dvm-byte-bits dvm-byte-bits--plain"><div v-for="slot in 8" :key="slot" :class="['dvm-bit', 'dvm-bit--plain', model.decodeBitValueClass(byte, 8 - slot)]" :title="'B' + index + ' · bit' + (8 - slot) + ' = ' + ((byte >> (8 - slot)) & 1)" /></div>
                    <div v-if="pduStrip.fc === 1 || pduStrip.fc === 2" class="dvm-bit-meta-row" aria-hidden="true"><span v-for="slot in 8" :key="slot" class="dvm-bit-idx-lbl">{{ 8 - slot }}</span></div>
                  </div>
                </div>
              </details>
            </template>
          </div>
          <details v-if="model.decodeResult?.success" class="decode-json-details">
            <summary>{{ t('ModbusMapping.ui.rawJson') }}</summary>
            <pre class="debug-output">{{ JSON.stringify(model.decodeResult.outputs, null, 2) }}</pre>
          </details>
        </template>
        <div v-else class="decode-parse-empty">{{ t(presentation.state === 'idle' ? 'ModbusMapping.debug.emptyResult' : 'ModbusMapping.ui.shortFrame') }}</div>
      </section>
    </div>
  </div>
</template>
<script setup lang="ts">
// 解码会话持有输入与请求结果。面板按帧状态选择映射网格或原始字节，异常帧不展示上一帧的属性。
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ModbusDecodeView } from '../useModbusMapping'
import DecodeInput from './DecodeInput.vue'
import MappedPayload from './MappedPayload.vue'
import FrameDetails from './FrameDetails.vue'
import { getDecodePresentation } from './presentation'
const props = defineProps<{ model: ModbusDecodeView }>()
const { t } = useI18n()
const pduStrip = computed(() => props.model.decodePduStrip)
const presentation = computed(() => getDecodePresentation(props.model))
</script>
<style scoped lang="less" src="./DecodePanel.less" />
