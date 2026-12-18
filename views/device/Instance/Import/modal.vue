<template>
  <a-modal
    :maskClosable="false"
    :open="visible"
    width="960px"
    centered
    :body-style="{ maxHeight: 'calc(100dvh - 11rem)', overflowY: 'auto' }"
    @cancel='cancel'
  >
    <template #title>
      <IotAddDeviceModalTitle :title-text="$t('Import.modal.422832-0')" help-text="" icon="ImportOutlined" />
    </template>
    <a-alert v-if="error" :message="error" type="error" show-icon />
    <div>
      <!--   选择产品   -->
      <div v-if='steps === 0'>
        <Product
          v-model:rowKey='importData.productId'
          @change='productChange'
        />
      </div>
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
      <div v-else>
        <File v-if='importData.type ==="file"' :product='importData.productId' :accessProvider="productDetail?.accessProvider"  />
        <Plugin v-else :accessId='productDetail?.accessId'  @change='pluginChange'/>
      </div>
    </div>
    <template #footer>
      <a-button v-if='steps === 0' @click='cancel' >{{ $t('Import.modal.422832-2') }}</a-button>
      <a-button v-if='steps !== 0' :disabled="saving" @click='prev' >{{ $t('Import.modal.422832-3') }}</a-button>
      <a-button v-if='steps !== 2' @click='next' type='primary' :disabled="steps === 0 ? !importData.productId : !importData.type">{{ $t('Import.modal.422832-4') }}</a-button>
      <a-button v-if='steps === 2' @click='save' type='primary' :disabled="flag || saving" :loading="saving">{{ $t('Import.modal.422832-5') }}</a-button>
    </template>
  </a-modal>
  <a-modal
    :maskClosable="false"
    :open="importVisible"
    width="400px"
    :title="$t('Import.modal.422832-6')"
    @cancel='importCancel'
    @ok='importCancel'
  >
    <a-icon type='CheckOutlined' style='color: #2F54EB;' /> {{ $t('Import.modal.422832-7') }} <span style='color: #2F54EB;'>{{count}}</span>
  </a-modal>
</template>

<script setup lang="ts">
import Product from './product.vue'
import IotAddDeviceModalTitle from '../../list/components/IotAddDeviceModalTitle.vue'
import File from './file.vue'
import Plugin from './plugin.vue'
import { useDeviceImportWizard } from './useDeviceImportWizard'
defineOptions({ name: 'DeviceImport' })
const props = withDefaults(defineProps<{ initialProductId?: string; autoAdvanceInitialProduct?: boolean }>(), { initialProductId: '', autoAdvanceInitialProduct: false })
const emit = defineEmits<{ cancel: []; save: [] }>()
const { $t, steps, importData, productDetail, visible, importVisible, count, flag, saving, error,
  typeOptions, typeChange, productChange, next, prev, cancel, save, pluginChange, importCancel } = useDeviceImportWizard(props, emit)
</script>

<style scoped>

</style>
