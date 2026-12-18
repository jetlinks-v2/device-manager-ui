<template>
  <a-modal
      open
      :title="$t('Save.SelectDevices.386303-1')"
      :ok-text="$t('Save.SelectDevices.386303-2')"
      :cancel-text="$t('Save.SelectDevices.386303-3')"
      width="1200px"
      @cancel="handleCancel"
      @ok="handleOk"
  >
    <div class="tab">
      <div @click="activeKey = item.key" v-for="item in tabList" :key="item.key" class="tab-item" :class="{'active': item.key === activeKey }">
        <h3>{{item.tab}}</h3>
        <div class="desc"><j-ellipsis>{{item.desc}}</j-ellipsis></div>
      </div>
    </div>
    <div style="height: 500px; margin-top: 16px; display: flex; flex-direction: column">
      <component v-bind="activeKey === 'Org' ? {} : { type: activeKey }" :is="tabObj[activeKey]" :productId="productId" ref="componentRef" :data="data" :key="activeKey" />
    </div>
  </a-modal>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import DeviceTable from './DeviceTable.vue'
import Org from './Org.vue'
import type { ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import type { FirmwareSelectionKind, FirmwareSelectionResult } from '../firmwareDeviceSelection'
const props = withDefaults(defineProps<{ data?: ConditionFilterTerm[]; productId?: string; type?: FirmwareSelectionKind }>(), { data: () => [], productId: '', type: 'Self' })
const emit = defineEmits<{ save: [value: FirmwareSelectionResult, kind: FirmwareSelectionKind]; close: [] }>()
const { t: $t } = useI18n()
const activeKey = ref<FirmwareSelectionKind>(props.type)
const componentRef = ref<{ onSave: () => Promise<FirmwareSelectionResult> }>()
const tabObj = { Self: DeviceTable, All: DeviceTable, Org }
const tabList = computed(() => [
  { key: 'Self' as const, tab: $t('Save.SelectDevices.386303-12'), desc: $t('Save.SelectDevices.386303-13') },
  { key: 'All' as const, tab: $t('Save.SelectDevices.386303-14'), desc: $t('Save.SelectDevices.386303-15') },
  { key: 'Org' as const, tab: $t('Save.SelectDevices.386303-16'), desc: $t('Save.SelectDevices.386303-17') },
])
async function handleOk() { const result = await componentRef.value?.onSave(); if (result) emit('save', result, activeKey.value) }
function handleCancel() { emit('close') }
watch(() => props.type, type => { activeKey.value = type })
</script>

<style lang="less" scoped>
.tab {
  display: flex;
  gap: 24px;

  .tab-item {
    border-top: 4px solid lightgrey;
    width: 210px;
    padding: 12px;
    cursor: pointer;

    .desc {
      font-size: 12px;
      color: rgba(0, 0, 0, .7);
    }
  }

  .active {
    border-color: @primary-color;
    background-color: @primary-1;
  }
}
</style>
