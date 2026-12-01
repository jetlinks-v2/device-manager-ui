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
          <DecodedPayload v-if="model.decodePduStrip && !model.decodeFrameAnalysis.isException" :model="model" :pdu-strip="model.decodePduStrip" />
          <a-button v-if="model.canFillToMapping" class="decode-add-points" type="text" size="small" @click="model.openFillMappingModal"><AIcon type="PlusOutlined" aria-hidden="true" />{{ t('ModbusMapping.ui.fillMapping') }}</a-button>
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
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ModbusDecodeView } from '../useModbusMapping'
import DecodeInput from './DecodeInput.vue'
import DecodedPayload from './DecodedPayload.vue'
import FrameDetails from './FrameDetails.vue'
import { getDecodePresentation } from './presentation'
const props = defineProps<{ model: ModbusDecodeView }>()
const { t } = useI18n()
const presentation = computed(() => getDecodePresentation(props.model))
</script>
<style scoped lang="less" src="./DecodePanel.less" />
