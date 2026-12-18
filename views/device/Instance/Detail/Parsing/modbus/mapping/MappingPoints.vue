<template>
  <section class="mm-main-left">
    <header v-show="!toolbarTarget" class="mm-section-heading">
      <h3><AIcon type="ApartmentOutlined" aria-hidden="true" />{{ t('ModbusMapping.workspace.points') }}<span v-if="mappings.length" class="mm-point-count">{{ mappings.length }}</span></h3>
      <Teleport :to="toolbarTarget || 'body'" :disabled="!toolbarTarget"><div class="mm-section-actions">
        <span v-if="toolbarTarget && mappings.length" class="mm-point-count">{{ t('ModbusMapping.workspace.pointCount', { count: mappings.length }) }}</span>
        <a-tooltip :title="t('ModbusMapping.ui.linkHint')">
          <span class="mm-link-choice"><AIcon type="ApiOutlined" aria-hidden="true" /><Editable :value="modbusLinkType" type="select" :component-props="{ options: linkOptions, allowClear: false, 'aria-label': t('ModbusMapping.ui.linkType') }" @update:value="model.setLinkType" /></span>
        </a-tooltip>
        <a-button type="text" :size="toolbarTarget ? 'middle' : 'small'" @click="addMapping"><AIcon type="PlusOutlined" aria-hidden="true" />{{ t('ModbusMapping.ui.addPoint') }}</a-button>
        <a-button type="text" :size="toolbarTarget ? 'middle' : 'small'" :disabled="loading || !model.canFillToMapping" @click="model.openFillMappingModal"><AIcon type="ImportOutlined" aria-hidden="true" />{{ t('ModbusMapping.ui.fillMapping') }}</a-button>
      </div></Teleport>
    </header>
    <div class="mm-points-scroll">
      <a-skeleton v-if="loading" active :paragraph="{ rows: 4 }" />
      <div v-else-if="mappings.length" class="mm-points" role="list" :aria-label="t('ModbusMapping.workspace.points')">
        <MappingPointCard v-for="(record, index) in mappings" :key="model.rowKey(record)" :model="model" :record="record" @copy="copyMapping(index)" @remove="removeMapping(index)" />
      </div>
      <CloudEmpty v-if="!loading && !mappings.length" :description="t('ModbusMapping.ui.noMappings')">
        <a-button type="primary" @click="addMapping"><AIcon type="PlusOutlined" aria-hidden="true" />{{ t('ModbusMapping.ui.addPoint') }}</a-button>
      </CloudEmpty>
    </div>
  </section>
</template>
<script setup lang="ts">
import { toRefs } from 'vue'
import { useI18n } from 'vue-i18n'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import type { ModbusMappingView } from '../useModbusMapping'
import MappingPointCard from './MappingPointCard.vue'
const props = defineProps<{ model: ModbusMappingView; toolbarTarget?: HTMLElement }>()
const model = props.model
const { addMapping, removeMapping, copyMapping, mappings, loading, modbusLinkType } = toRefs(model)
const linkOptions = [{ value: 'PDU', label: 'PDU' }, { value: 'TCP', label: 'TCP' }, { value: 'RTU', label: 'RTU' }]
const { t } = useI18n()
</script>
<style scoped lang="less" src="./MappingPoints.less" />
