<template>
  <div class="debug-frame">
    <div class="debug-frame-summary"><span>{{ analysis.linkTypeLabel }}</span><span>{{ t('ModbusMapping.ui.unitLabel') }} {{ analysis.unitId }}</span><span>{{ analysis.fcLabel }}</span></div>
    <div v-if="analysis.isException" class="debug-frame-error" role="alert">{{ analysis.exceptionLabel }}</div>
    <div v-if="analysis.crcOk === false" class="debug-frame-error" role="alert">{{ analysis.crcLine }}</div>
    <div v-for="warning in analysis.warnings" :key="warning" class="debug-frame-warning"><AIcon type="ExclamationCircleOutlined" aria-hidden="true" />{{ warning }}</div>
    <details class="debug-frame-details">
      <summary>{{ t('ModbusMapping.debug.frameDetails') }}</summary>
      <dl>
        <template v-if="analysis.tcpHeader"><dt>TCP</dt><dd>{{ analysis.tcpHeader }}</dd></template>
        <template v-if="analysis.requestStartAddr !== undefined"><dt>{{ t('ModbusMapping.ui.startAddress') }}</dt><dd>{{ analysis.requestStartAddr }}</dd></template>
        <template v-if="analysis.requestQuantity !== undefined"><dt>{{ t('ModbusMapping.ui.quantity') }}</dt><dd>{{ analysis.requestQuantity }}</dd></template>
        <template v-if="analysis.byteCount !== undefined"><dt>{{ t('ModbusMapping.ui.dataBytes') }}</dt><dd>{{ analysis.byteCount }}</dd></template>
        <template v-if="analysis.wordRegisterCount !== undefined"><dt>{{ t('ModbusMapping.ui.wordCount') }}</dt><dd>{{ analysis.wordRegisterCount }}</dd></template>
        <template v-if="analysis.crcLine && analysis.crcOk !== false"><dt>CRC</dt><dd>{{ analysis.crcLine }}</dd></template>
      </dl>
      <code v-if="analysis.dataHexPreview && analysis.dataHexPreview !== '—'">{{ analysis.dataHexPreview }}</code>
      <div v-if="analysis.registerPreview?.length" class="debug-register-preview"><span v-for="register in analysis.registerPreview" :key="register.index">#{{ register.index }} {{ register.uint16 }}</span></div>
      <div v-if="analysis.coilBitsPreview">{{ analysis.coilBitsPreview }}</div>
    </details>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ModbusParseView } from '../types'
defineProps<{ analysis: ModbusParseView }>()
const { t } = useI18n()
</script>
<style scoped>
.debug-frame { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: var(--space-2); min-width: 0; margin-bottom: var(--space-3); font-size: var(--fs-12); }
.debug-frame-summary { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); color: var(--jet-theme-text-secondary); line-height: 1.6; }
.debug-frame-summary > span { overflow-wrap: anywhere; }
.debug-frame-details { grid-column: 2; grid-row: 1; color: var(--jet-theme-text-secondary); }
.debug-frame-details[open] { grid-column: 1 / -1; grid-row: auto; }
.debug-frame-details summary { cursor: pointer; }
.debug-frame-details dl { display: grid; grid-template-columns: minmax(4rem, auto) minmax(0, 1fr); gap: var(--space-1) var(--space-3); margin-block: var(--space-2); }
.debug-frame-details dt, .debug-frame-details dd { margin: 0; overflow-wrap: anywhere; }
.debug-frame-details dd { color: var(--jet-theme-text); }
.debug-frame-details code { display: block; overflow-wrap: anywhere; line-height: 1.8; }
.debug-register-preview { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-2); }
.debug-frame-error, .debug-frame-warning { grid-column: 1 / -1; display: flex; align-items: baseline; gap: var(--space-1); line-height: 1.6; overflow-wrap: anywhere; }
.debug-frame-error { color: var(--jet-theme-error); }
.debug-frame-warning { color: var(--jet-theme-warning); }
</style>
