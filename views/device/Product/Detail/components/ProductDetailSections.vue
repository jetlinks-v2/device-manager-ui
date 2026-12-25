<template>
  <DeviceDetailTabs v-if="showNavigation" class="product-detail-sections product-detail-sections--tabs"
    variant="line" :active-key="activeKey" :tab-bar-style="{ margin: 0 }" destroy-inactive-tab-pane
    @change="change">
    <a-tab-pane v-for="tab in tabs" :key="tab.key">
      <template #tab><AIcon :type="tab.icon" aria-hidden="true" /><span>{{ $t(tab.labelKey) }}</span></template>
      <div v-if="tab.key === activeKey" class="product-detail-sections__body" :class="{ 'is-overview': activeKey === 'Device', 'is-workspace': activeKey === 'DataAnalysis', 'is-model': tab.group === 'Model' }"><slot /></div>
    </a-tab-pane>
  </DeviceDetailTabs>
  <div v-else class="product-detail-sections">
    <div class="product-detail-sections__body" :class="{ 'is-overview': activeKey === 'Device', 'is-workspace': activeKey === 'DataAnalysis', 'is-model': tabs.some(tab => tab.key === activeKey && tab.group === 'Model') }"><slot /></div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import DeviceDetailTabs from '../../../components/DeviceDetailTabs.vue'
import type { ProductDetailTab, ProductDetailTabKey } from '../detailTabs'
const props = defineProps<{ tabs: ProductDetailTab[]; activeKey: ProductDetailTabKey }>()
const emit = defineEmits<{ (event: 'change', key: ProductDetailTabKey): void }>()
const { t: $t } = useI18n()
const showNavigation = computed(() => props.tabs.length > 1 && props.tabs[0]?.group !== 'Model')
function change(key: string | number) {
  const selected = props.tabs.find(tab => tab.key === key)
  if (selected) emit('change', selected.key)
}
</script>
<style scoped>
.product-detail-sections { display: flex; flex: 1; flex-direction: column; min-height: 0; min-width: 0; overflow: hidden; }
.product-detail-sections--tabs :deep(> .ant-tabs-nav) { flex: none; padding-inline: var(--space-4); }
.product-detail-sections--tabs :deep(> .ant-tabs-content-holder) { flex: 1; min-height: 0; overflow: hidden; }
.product-detail-sections--tabs :deep(> .ant-tabs-content-holder > .ant-tabs-content),
.product-detail-sections--tabs :deep(> .ant-tabs-content-holder > .ant-tabs-content > .ant-tabs-tabpane) { height: 100%; }
.product-detail-sections__body { box-sizing: border-box; height: 100%; min-width: 0; min-height: 0; padding: var(--space-4); overflow: auto; overscroll-behavior: contain; }
.product-detail-sections__body.is-overview { display: flex; flex-direction: column; padding: 0; overflow: hidden; }
.product-detail-sections__body.is-workspace { padding: 0; }
.product-detail-sections__body.is-model { padding-block-start: 0; }
</style>
