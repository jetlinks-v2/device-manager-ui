<template>
  <div class="mm-wrap" :class="{ 'mm-locale-en': locale.startsWith('en') }">
    <a-alert v-if="failed" type="error" :message="t('Product.codec.loadFailed')" show-icon>
      <template #action><a-button @click="reloadConfig()">{{ t('PropertyRules.retry') }}</a-button></template>
    </a-alert>
    <div v-else ref="mmMainResizeRef" class="mm-main">
      <!-- ===== 左侧：映射表格 ===== -->
      <section class="mm-main-left" :style="{ width: leftMainPercent + '%' }">
        <header v-show="!toolbarTarget" class="mm-section-heading">
          <h3><AIcon type="ApartmentOutlined" aria-hidden="true" />{{ t('ModbusMapping.workspace.points') }}<span v-if="mappings.length" class="mm-point-count">{{ mappings.length }}</span></h3>
          <Teleport :to="toolbarTarget || 'body'" :disabled="!toolbarTarget"><div class="mm-section-actions">
            <span v-if="toolbarTarget && mappings.length" class="mm-point-count">{{ t('ModbusMapping.workspace.pointCount', { count: mappings.length }) }}</span>
            <a-tooltip :title="t('ModbusMapping.ui.linkHint')">
              <span class="mm-link-choice"><AIcon type="ApiOutlined" aria-hidden="true" /><Editable :value="mappingView.modbusLinkType" type="select" :component-props="{ options: linkOptions, allowClear: false, 'aria-label': t('ModbusMapping.ui.linkType') }" @update:value="mappingView.setLinkType" /></span>
            </a-tooltip>
            <a-button type="text" :size="toolbarTarget ? 'middle' : 'small'" @click="addMapping"><AIcon type="PlusOutlined" aria-hidden="true" />{{ t('ModbusMapping.ui.addPoint') }}</a-button>
            <a-button type="text" :size="toolbarTarget ? 'middle' : 'small'" :disabled="loading || !mappingView.canFillToMapping" @click="mappingView.openFillMappingModal"><AIcon type="ImportOutlined" aria-hidden="true" />{{ t('ModbusMapping.ui.fillMapping') }}</a-button>
          </div></Teleport>
        </header>
        <div class="mm-points-scroll">
          <a-skeleton v-if="loading" active :paragraph="{ rows: 4 }" />
          <div v-else-if="mappings.length" class="mm-points" role="list" :aria-label="t('ModbusMapping.workspace.points')">
            <MappingPointCard v-for="(record, index) in mappings" :key="mappingView.rowKey(record)" :model="mappingView" :record="record" @copy="copyMapping(index)" @remove="removeMapping(index)" />
          </div>
          <CloudEmpty v-if="!loading && !mappings.length" class="mm-points-empty" :description="t('ModbusMapping.ui.noMappings')">
            <a-button type="primary" @click="addMapping"><AIcon type="PlusOutlined" aria-hidden="true" />{{ t('ModbusMapping.ui.addPoint') }}</a-button>
          </CloudEmpty>
        </div>
      </section>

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
// 三个入口共用一个映射会话。点位区与调试区读取同一草稿，工具栏可移至产品页提供的挂载点。
// 外层经 ref 协调重载、保存和离开确认，acceptedCodec 仅代表服务端已接受的快照。
import DeviceDetailTabs from '@device-manager-ui/views/device/components/DeviceDetailTabs.vue'
import { useI18n } from 'vue-i18n'
import { useModbusMapping } from './modbus/useModbusMapping'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import MappingPointCard from './modbus/mapping/MappingPointCard.vue'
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
const { saveConfig, saveDisabled, loading, saving, failed, isDirty, discardChanges, acceptedCodec, confirmLeave } = mappingConfiguration
const { mappings } = mappingConfiguration
const { addMapping, copyMapping, removeMapping } = mappingEditor
const linkOptions = ['PDU', 'TCP', 'RTU'].map(value => ({ value, label: value }))

defineExpose({ loadConfig: reloadConfig, saveConfig, saveDisabled, addMapping, loading, saving, failed, isDirty, discardChanges, acceptedCodec, confirmLeave })
</script>
<style scoped lang="less" src="./modbus/layout.less" />
<style lang="less" src="./modbus/mapping/dropdown.less" />
<style lang="less" src="./modbus/responsive.less" />
