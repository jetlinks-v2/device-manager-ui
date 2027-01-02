<template>
  <a-modal
    :maskClosable="false"
    :open="active && visible"
    width="960px"
    centered
    :body-style="{ maxHeight: 'calc(100dvh - 11rem)', overflowY: 'auto' }"
    @cancel='cancel'
  >
    <template #title>
      <IotAddDeviceModalTitle :title-text="$t(previewOpen ? 'AgentMapping.preview' : 'Import.modal.422832-0')" help-text="" icon="ImportOutlined" />
    </template>
    <a-alert v-if="error" :message="error" type="error" show-icon />
    <div>
      <section v-if="steps === 0" class="device-batch-product">
        <a-alert type="info" show-icon :message="$t('Import.product.411796-0')" />
        <a-button v-if="pickerProps.message" type="link" @click="retry">{{ $t('UnifiedDeviceList.retry') }}</a-button>
        <IotAddDeviceProductStep
          v-bind="pickerProps"
          @select-product="selectProduct"
          @select-category="selectCategory"
          @select-unclassified="selectUnclassified"
          @query-change="loadProducts"
        />
      </section>
      <div v-else-if='steps === 1'>
        <a-form :layout="'vertical'">
          <a-form-item required :label="$t('Import.modal.422832-1')">
            <j-card-select
              :value="importData.type"
              :column='typeOptions.length'
              :options="typeOptions"
              @change='typeChange'
            >
              <template #image='{image}'>
                <img :src='image' />
              </template>
            </j-card-select>
          </a-form-item>
        </a-form>
      </div>
      <!-- Ant 会保留已关闭的内容。成功后卸载插件，避免恢复成功窗时重查；暂时停用仍保留勾选。 -->
      <div v-else-if="visible" :inert="saving">
        <template v-if="importData.type === 'file'">
          <DeviceImportPreview
            v-if="previewOpen && productDetail && productDetail.id === importData.productId" :id="productDetail.id"
            :access-id="productDetail.accessId" :access-provider="productDetail.accessProvider"
          />
          <File v-else-if="!previewOpen" :product="importData.productId" :access-provider="productDetail?.accessProvider" />
        </template>
        <Plugin v-else :access-id="productDetail?.accessId" :locked="saving" @change="pluginChange" />
      </div>
    </div>
    <template #footer>
      <a-button v-if='steps === 0' @click='cancel' >{{ $t('Import.modal.422832-2') }}</a-button>
      <j-permission-button
        v-if="steps === 2 && importData.type === 'file' && !previewOpen"
        :has-permission="importPermissions" :disabled="flag || !productDetail || productDetail.id !== importData.productId" @click="previewOpen = true"
      >{{ $t('AgentMapping.preview') }}</j-permission-button>
      <a-button v-if='steps !== 0' :disabled="saving" @click="previewOpen ? previewOpen = false : prev()" >{{ $t('Import.modal.422832-3') }}</a-button>
      <a-button v-if='steps !== 2' @click='next' type='primary' :disabled="steps === 0 ? !importData.productId : !importData.type">{{ $t('Import.modal.422832-4') }}</a-button>
      <a-button v-if="steps === 2 && !previewOpen" @click="save" type='primary' :disabled="flag || saving" :loading="saving">{{ $t('Import.modal.422832-5') }}</a-button>
    </template>
  </a-modal>
  <a-modal
    :maskClosable="false"
    :open="active && importVisible"
    width="400px"
    :title="$t('Import.modal.422832-6')"
    @cancel='importCancel'
    @ok='importCancel'
  >
    <a-icon type='CheckOutlined' style='color: #2F54EB;' /> {{ $t('Import.modal.422832-7') }} <span style='color: #2F54EB;'>{{count}}</span>
  </a-modal>
</template>

<script setup lang="ts">
import IotAddDeviceProductStep from '../../list/components/IotAddDeviceProductStep.vue'
import { useIotDeviceProductPicker } from '../../list/hooks/useIotDeviceProductPicker'
import IotAddDeviceModalTitle from '../../list/components/IotAddDeviceModalTitle.vue'
import { defineAsyncComponent, onDeactivated, ref } from 'vue'
import { DEVICE_AGENT_MENU_CODES } from '../../../../agentCapabilities/deviceMenus'
import File from './file.vue'
import Plugin from './plugin.vue'
import { useDeviceImportWizard } from './useDeviceImportWizard'
// 初始产品只用于引导。向导保管整行和步骤草稿，搜索焦点留给选择步骤，底栏按步骤提交。
// 插件成功由独立确认窗接管焦点，确认后发 save 和 cancel，关闭主窗只发 cancel。
defineOptions({ name: 'DeviceImport' })
const DeviceImportPreview = defineAsyncComponent(() => import('./DeviceImportPreview.vue'))
const previewOpen = ref(false)
const importPermissions = DEVICE_AGENT_MENU_CODES.instance.map(menu => menu + ':import')
onDeactivated(() => { previewOpen.value = false })
const props = withDefaults(defineProps<{ initialProductId?: string; autoAdvanceInitialProduct?: boolean }>(), { initialProductId: '', autoAdvanceInitialProduct: false })
const emit = defineEmits<{ cancel: []; save: [] }>()
const { $t, steps, importData, productDetail, active, visible, importVisible, count, flag, saving, error,
  typeOptions, typeChange, productChange, next, prev, cancel, save, pluginChange, importCancel } = useDeviceImportWizard(props, emit)
// 选品步骤只看业务开关，KeepAlive 停用由选择器自行处理，避免误清搜索和分页。
const { pickerProps, loadProducts, selectCategory, selectUnclassified, selectProduct, retry } = useIotDeviceProductPicker({
  enabledOnly: true,
  active: () => visible.value && steps.value === 0,
  selectedKey: () => importData.productId,
  onSelect: productChange,
})
</script>

<style scoped>
.device-batch-product {
  display: grid;
  gap: var(--space-4);
}
</style>
