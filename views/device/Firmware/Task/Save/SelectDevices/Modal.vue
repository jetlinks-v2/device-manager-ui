<template>
  <a-modal
    open
    :title="$t('Save.SelectDevices.386303-1')"
    :ok-text="$t('Save.SelectDevices.386303-2')"
    :cancel-text="$t('Save.SelectDevices.386303-3')"
    width="min(1200px, calc(100vw - 48px))"
    :mask-closable="false"
    destroy-on-close
    @cancel="handleCancel"
    @ok="handleOk"
  >
    <div class="tab" role="tablist">
      <div
        v-for="item in tabList"
        :key="item.key"
        class="tab-item"
        :class="{ active: item.key === activeKey }"
        role="tab"
        :aria-selected="item.key === activeKey"
        tabindex="0"
        @click="activeKey = item.key"
        @keydown.enter.prevent="activeKey = item.key"
        @keydown.space.prevent="activeKey = item.key"
      >
        <h3 class="tab-item__title">{{ item.tab }}</h3>
        <div class="desc"><j-ellipsis>{{ item.desc }}</j-ellipsis></div>
      </div>
    </div>
    <div class="select-devices__content">
      <component
        v-bind="activeKey === 'Org' ? {} : { type: activeKey }"
        :is="tabObj[activeKey]"
        :productId="productId"
        ref="componentRef"
        :data="data"
        :key="activeKey"
      />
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

defineOptions({ name: 'FirmwareSelectDevicesModal' })

const props = withDefaults(
  defineProps<{ data?: ConditionFilterTerm[]; productId?: string; type?: FirmwareSelectionKind }>(),
  { data: () => [], productId: '', type: 'Self' },
)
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
async function handleOk() {
  const result = await componentRef.value?.onSave()
  if (result) emit('save', result, activeKey.value)
}
function handleCancel() {
  emit('close')
}
watch(() => props.type, (type) => {
  activeKey.value = type
})
</script>

<style lang="less" scoped>
.tab {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);

  .tab-item {
    border-top: 3px solid var(--line-strong);
    border-radius: var(--r-3);
    background-color: var(--shell-surface-subtle, var(--bg-2));
    width: min(13.125rem, 100%);
    flex: 1 1 11rem;
    max-width: 15rem;
    padding: var(--space-3);
    cursor: pointer;
    transition: border-color var(--duration-fast) var(--ease-out), background-color var(--duration-fast) var(--ease-out);

    .tab-item__title {
      margin: 0 0 var(--space-1);
      font-size: var(--fs-14);
      font-weight: 600;
      color: var(--text-color);
    }

    .desc {
      font-size: var(--fs-12);
      color: var(--text-color-secondary);
    }
  }

  .active {
    border-color: var(--primary-color);
    background-color: var(--primary-color-1);
  }
}

.select-devices__content {
  height: min(60vh, 520px);
  min-height: 320px;
  margin-top: var(--space-4);
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}
</style>
