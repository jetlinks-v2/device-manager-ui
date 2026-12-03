<template>
<div class="mm-wrap" :class="{ 'mm-locale-en': locale.startsWith('en') }">
    <a-alert v-if="failed" type="error" :message="t('Product.codec.loadFailed')" show-icon>
      <template #action><a-button @click="reloadConfig">{{ t('PropertyRules.retry') }}</a-button></template>
    </a-alert>
    <div v-else ref="mmMainResizeRef" class="mm-main">
      <!-- ===== 左侧：映射表格 ===== -->
      <MappingPoints :model="mappingView" :toolbar-target="toolbarTarget" :style="{ width: leftMainPercent + '%' }" />

      <div
        class="mm-splitter"
        :title="t('ModbusMapping.ui.resize')"
        role="separator"
        aria-orientation="vertical"
        @mousedown.prevent="onMmMainSplitterMouseDown"
      />

      <!-- ===== 右侧：调试（sticky，不随页面滚动离开视区） ===== -->
      <aside class="mm-main-right">
    <header class="mm-section-heading"><h3><AIcon type="ExperimentOutlined" aria-hidden="true" />{{ t('ModbusMapping.workspace.debug') }}</h3><span>{{ t('ModbusMapping.workspace.debugHint') }}</span></header>
    <div class="mm-debug">
      <DeviceDetailTabs size="small" variant="line">
        <a-tab-pane key="decode">
          <template #tab><AIcon type="ImportOutlined" aria-hidden="true" />{{ t('ModbusMapping.workspace.decode') }}</template>
          <DecodePanel :model="decodeView" />
        </a-tab-pane>

        <a-tab-pane key="encode">
          <template #tab><AIcon type="ExportOutlined" aria-hidden="true" />{{ t('ModbusMapping.workspace.encode') }}</template>
          <EncodePanel :model="encodeView" />
        </a-tab-pane>
      </DeviceDetailTabs>
    </div>
      </aside>
    </div>

    <!-- ===== Config Drawer ===== -->
    <FillMappingModal :model="fillView" />
  </div>
</template>
<script setup lang="ts">
import DeviceDetailTabs from '@device-manager-ui/views/device/components/DeviceDetailTabs.vue'
import { useI18n } from 'vue-i18n'
import { useModbusMapping } from './modbus/useModbusMapping'
import MappingPoints from './modbus/mapping/MappingPoints.vue'
import DecodePanel from './modbus/debug/DecodePanel.vue'
import EncodePanel from './modbus/debug/EncodePanel.vue'
import FillMappingModal from './modbus/debug/FillMappingModal.vue'
import type { ModbusMappingProps } from './modbus/types'

defineOptions({ name: 'ModbusMapping' })
const props = defineProps<ModbusMappingProps & { toolbarTarget?: HTMLElement }>()
const { t, locale } = useI18n()
const { mappingView, decodeView, encodeView, fillView, splitLayout, mappingConfiguration, mappingEditor, reloadConfig } =
  useModbusMapping(props)
const { mmMainResizeRef, leftMainPercent, onMmMainSplitterMouseDown } = splitLayout
const { saveConfig, loading, saving, failed, isDirty, discardChanges, acceptedCodec, confirmLeave } = mappingConfiguration
const { addMapping } = mappingEditor
defineExpose({ loadConfig: reloadConfig, saveConfig, addMapping, loading, saving, failed, isDirty, discardChanges, acceptedCodec, confirmLeave })
</script>
<style scoped lang="less" src="./modbus/layout.less" />
<style lang="less" src="./modbus/mapping/dropdown.less" />
<style lang="less" src="./modbus/responsive.less" />
