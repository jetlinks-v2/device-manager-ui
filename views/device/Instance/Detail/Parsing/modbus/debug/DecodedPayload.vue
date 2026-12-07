<template>
  <div class="mp-pdu-fusion">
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
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ModbusDecodeView } from '../useModbusMapping'
import MappedPayload from './MappedPayload.vue'
defineProps<{ model: ModbusDecodeView; pduStrip: NonNullable<ModbusDecodeView['decodePduStrip']> }>()
const { t } = useI18n()
</script>
<style scoped lang="less" src="./DecodedPayload.less" />
