<template>
  <div class="debug-body encode-debug-wrap">
    <div class="decode-debug-grid">
      <section class="decode-debug-col decode-debug-input">
        <div class="encode-mode"><span class="debug-label">{{ t('ModbusMapping.ui.messageType') }}</span><a-radio-group v-model:value="encodeDebugMode" size="small"><a-radio-button value="write">{{ t('ModbusMapping.ui.writeProperties') }}</a-radio-button><a-radio-button value="read">{{ t('ModbusMapping.ui.readProperties') }}</a-radio-button></a-radio-group></div>
        <template v-if="encodeDebugMode === 'write'">
          <div v-for="(item, index) in encodeInputs" :key="index" class="encode-row">
            <a-select v-model:value="item.property" :placeholder="t('ModbusMapping.ui.selectProperty')" :aria-label="t('ModbusMapping.ui.selectProperty')" class="encode-property" show-search allow-clear :options="encodePropertyOptions" />
            <a-input v-model:value="item.value" :placeholder="t('ModbusMapping.ui.simulatedValue')" :aria-label="t('ModbusMapping.ui.simulatedValue')" class="encode-value" />
            <a-button type="text" size="small" :aria-label="t('ModbusMapping.ui.delete')" @click="removeEncodeInput(index)"><AIcon type="CloseOutlined" /></a-button>
          </div>
          <a-button type="text" size="small" @click="addEncodeInput"><AIcon type="PlusOutlined" />{{ t('ModbusMapping.ui.addProperty') }}</a-button>
        </template>
        <template v-else>
          <a-select v-model:value="readEncodeProps" mode="tags" class="encode-read-properties" :aria-label="t('ModbusMapping.ui.propertiesToRead')" :placeholder="t('ModbusMapping.ui.readPropertiesPlaceholder')" show-search :options="encodePropertyOptions" :filter-option="filterEncodeReadPropOption as SelectProps['filterOption']" />
          <div class="encode-read-hint">{{ t('ModbusMapping.ui.readHint') }}</div>
        </template>
        <div class="encode-actions"><a-button :loading="encoding" @click="runEncode"><AIcon type="PlayCircleOutlined" />{{ t('ModbusMapping.ui.generateFrame') }}</a-button></div>
      </section>
      <section class="decode-debug-col decode-debug-parse" :aria-label="t('ModbusMapping.debug.generated')">
        <h4 class="debug-label"><AIcon :type="encodeResult?.success ? 'CheckCircleOutlined' : 'CodeOutlined'" aria-hidden="true" />{{ t('ModbusMapping.debug.generated') }}</h4>
        <a-skeleton v-if="encoding" active :title="false" :paragraph="{ rows: 2 }" />
        <a-alert v-else-if="encodeResult && !encodeResult.success" type="error" :message="t('ModbusMapping.ui.encodeFailed')" :description="encodeResult.reason" show-icon />
        <template v-else-if="encodeResult?.success && encodeDebugSegments.length">
          <div v-for="(segment, index) in encodeDebugSegments" :key="index" class="encode-parse-frame-block">
            <div v-if="encodeDebugSegments.length > 1" class="encode-parse-frame-title">{{ t('ModbusMapping.ui.framePrefix') }} {{ index + 1 }}</div>
            <a-typography-paragraph class="encode-full-hex-code" :copyable="{ text: segment.hex }">{{ segment.hex }}</a-typography-paragraph>
            <FrameDetails v-if="segment.analysis" :analysis="segment.analysis" />
            <div v-else class="decode-parse-empty">{{ t('ModbusMapping.ui.unrecognizedSegment') }}</div>
          </div>
        </template>
        <div v-else class="decode-parse-empty">{{ t('ModbusMapping.ui.generateHint') }}</div>
      </section>
    </div>
  </div>
</template>
<script setup lang="ts">
import { toRefs } from 'vue'
import type { SelectProps } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { ModbusEncodeView } from '../useModbusMapping'
import FrameDetails from './FrameDetails.vue'
const props = defineProps<{ model: ModbusEncodeView }>()
const { encodeDebugSegments, addEncodeInput, removeEncodeInput, runEncode, encodeInputs, encoding, encodeResult,
  encodeDebugMode, readEncodeProps, encodePropertyOptions, filterEncodeReadPropOption } = toRefs(props.model)
const { t } = useI18n()
</script>
<style scoped lang="less" src="./EncodePanel.less" />
