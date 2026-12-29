<template>
  <a-modal
    :mask-closable="false"
    :width="960"
    centered
    :open="active && visible"
    :body-style="{ maxHeight: 'calc(100dvh - 11rem)', overflowY: 'auto' }"
    @ok="submitExport"
    @cancel="close"
  >
    <template #title>
      <IotAddDeviceModalTitle :title-text="$t('Export.index.225315-0')" help-text="" icon="ExportOutlined" />
    </template>
    <a-alert type="info" show-icon :message="$t('Export.index.225315-1')" />
    <div class="device-export-product">
      <div v-if="selectedProduct" class="device-export-product__label">
        <span>{{ selectedProduct.name }}</span>
        <a-button type="link" @click="selectedProduct = undefined">
          {{ $t('IotDeviceExport.clearProduct') }}
        </a-button>
      </div>
      <a-button v-if="pickerProps.message" type="link" @click="retry">{{ $t('UnifiedDeviceList.retry') }}</a-button>
      <IotAddDeviceProductStep
        v-bind="pickerProps"
        @select-product="selectProduct"
        @select-category="selectCategory"
        @select-unclassified="selectUnclassified"
        @query-change="loadProducts"
      />
    </div>
    <template #footer>
      <div class="device-export-footer">
        <div class="device-export-footer__format">
          <span id="device-export-format-label">{{ $t('Export.index.225315-4') }}</span>
          <a-radio-group v-model:value="fileType" aria-labelledby="device-export-format-label" button-style="solid">
            <a-radio-button value="xlsx">XLSX</a-radio-button>
            <a-radio-button value="csv">CSV</a-radio-button>
          </a-radio-group>
        </div>
        <a-space>
          <a-button @click="close">{{ $t('Import.modal.422832-2') }}</a-button>
          <j-permission-button type="primary" :has-permission="allowed" :disabled="disabled" @click="submitExport">{{ $t('Export.index.225315-0') }}</j-permission-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>

<script lang="ts" setup>
import { useI18n } from 'vue-i18n'
import IotAddDeviceProductStep from '../../list/components/IotAddDeviceProductStep.vue'
import { useIotDeviceProductPicker } from '../../list/hooks/useIotDeviceProductPicker'
import IotAddDeviceModalTitle from '../../list/components/IotAddDeviceModalTitle.vue'
import { useDeviceExport } from './useDeviceExport'

// data 只读，产品和格式草稿按本次打开隔离。底栏保留格式标签关联，搜索焦点归步骤。
// 取消或同步打开下载后只通知 close，列表无需刷新。
const emit = defineEmits<{ (e: 'close'): void }>()
const props = withDefaults(defineProps<{ data?: Record<string, unknown>; allowed?: boolean; disabled?: boolean }>(), { allowed: true, disabled: false })
function submitExport() {
  if (props.allowed && !props.disabled) handleOk()
}
const { t: $t } = useI18n()
const { selectedProduct, fileType, active, visible, close, handleOk } = useDeviceExport(() => props.data, () => emit('close'))
const { pickerProps, loadProducts, selectCategory, selectUnclassified, selectProduct, retry } = useIotDeviceProductPicker({
  enabledOnly: false,
  active: () => visible.value,
  selectedKey: () => selectedProduct.value?.id,
  onSelect: product => { selectedProduct.value = product },
})
</script>

<style scoped>
.device-export-product {
  margin-block: var(--space-4);
}

.device-export-product__label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 2rem;
  margin-bottom: var(--space-2);
}

.device-export-product__label > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.device-export-footer,
.device-export-footer__format {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.device-export-footer {
  justify-content: space-between;
}

.device-export-footer__format {
  text-align: start;
}
</style>
