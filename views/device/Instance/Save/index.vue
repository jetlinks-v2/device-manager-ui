<template>
  <a-modal
    :maskClosable="false"
    width="650px"
    :open="true"
    :title="!!data?.id ? $t('Save.index.902471-0') : $t('Save.index.902471-1')"
    @ok="handleSave"
    @cancel="closeForm"
    :confirmLoading="loading"
  >
    <a-alert v-if="error" :message="error" type="error" show-icon />
    <div style="margin-top: 10px">
      <a-form
        layout="vertical"
        ref="formRef"
        :model="modelRef"
      >
        <a-row type="flex">
          <a-col flex="180px">
            <a-form-item name="photoUrl">
              <ProUpload
                accept="image/jpeg,image/png"
                v-model="modelRef.photoUrl"
              />
            </a-form-item>
          </a-col>
          <a-col flex="auto">
            <a-form-item
              name="id"
              :rules="[
                {
                  pattern: /^[a-zA-Z0-9_\-]+$/,
                  message: $t('Save.index.902471-2')
                },
                {
                  max: 64,
                  message: $t('Save.index.902471-3')
                },
                {
                  validator: vailId,
                  trigger: 'blur'
                }
              ]"
            >
              <template #label>
                <span>
                  ID
                  <a-tooltip :title="$t('Save.index.902471-4')">
                    <AIcon
                      type="QuestionCircleOutlined"
                      style="margin-left: 2px"
                    />
                  </a-tooltip>
                </span>
              </template>
              <a-input
                v-model:value="modelRef.id"
                :placeholder="$t('Save.index.902471-5')"
                :disabled="!!data?.id || !showId"
              />
            </a-form-item>
            <a-form-item
              :label="$t('Save.index.902471-6')"
              name="name"
              :rules="[
                {
                  required: true,
                  message: $t('Save.index.902471-7')
                },
                {
                  max: 64,
                  message: $t('Save.index.902471-3')
                }
              ]"
            >
              <I18nTextField
                v-model:value="modelRef.name"
                v-model:i18nMessages="modelRef.i18nMessages"
                field="name"
                :label="$t('Save.index.902471-6')"
                :i18n-max-length="64"
                :placeholder="$t('Save.index.902471-7')"
              />
            </a-form-item>
            <div v-if="!data?.id" ref="nameConfirmation" />
          </a-col>
        </a-row>
        <a-form-item
          name="productId"
          :rules="[
            {
              required: true,
              message: $t('Save.index.902471-8')
            }
          ]"
        >
          <template #label>
            <span>
              {{ $t('Save.index.902471-9') }}
              <a-tooltip :title="$t('Save.index.902471-10')">
                <AIcon
                  type="QuestionCircleOutlined"
                  style="margin-left: 2px"
                />
              </a-tooltip>
            </span>
          </template>
          <a-select
            showSearch
            :loading="productsLoading"
            v-model:value="modelRef.productId"
            :disabled="!!data?.id"
            :placeholder="$t('Save.index.902471-11')"
            option-filter-prop="label"
            @change="onChange"
          >
            <a-select-option
              :value="item.id"
              v-for="item in productList"
              :key="item.id"
              :label="item.name"
            >
              {{ item.name }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <RegistryComponent
          code="instanceSave"
          v-model:value="modelRef.configuration.type"
          :productId="modelRef.productId"
          :masterProductId="modelRef.masterProductId"
          :type="modelRef.configuration.type"
          :disabled="!!data?.id"
        >
        </RegistryComponent>
        <a-form-item
          :label="$t('Save.index.902471-12')"
          name="describe"
          :rules="[
            {
              max: 200,
              message: $t('Save.index.902471-13')
            }
          ]"
        >
          <I18nTextField
            v-model:value="modelRef.describe"
            v-model:i18nMessages="modelRef.i18nMessages"
            field="describe"
            :label="$t('Save.index.902471-12')"
            :placeholder="$t('Save.index.902471-14')"
            showCount
            :maxlength="200"
            textarea
          />
        </a-form-item>
      </a-form>
    </div>
  </a-modal>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useDeviceCreationLeave } from '../../components/useDeviceCreationLeave'
import { I18nTextField } from '@jetlinks-web-core/components'
import { useDeviceCreationFields } from '../../../../agentCapabilities/deviceGuidance/useDeviceCreationFields'
import { useDeviceForm, type DeviceFormData } from './useDeviceForm'
const props = withDefaults(defineProps<{ data?: Partial<DeviceFormData>; showId?: boolean }>(), { showId: true })
const emit = defineEmits<{ close: []; save: [created: boolean, value: DeviceFormData] }>()
const { $t, formRef, productList, productsLoading, loading, error, modelRef, vailId, onChange,
  handleCancel, handleSave } = useDeviceForm(props, emit)
const confirmDiscard = useDeviceCreationLeave({
  open: () => !props.data?.id,
  editing: () => !loading.value,
  form: modelRef,
  discard: handleCancel,
})
async function closeForm() {
  if (await confirmDiscard()) handleCancel()
}
const nameConfirmation = ref<HTMLElement>()
useDeviceCreationFields('device/Instance', {
  confirmationTarget: () => nameConfirmation.value,
  open: () => !props.data?.id,
  visible: () => true,
  product: () => {
    if (loading.value || productsLoading.value || !modelRef.productId) return
    const matches = productList.value.filter(item => item.id === modelRef.productId)
    return matches.length === 1 ? matches[0] : undefined
  },
  mode: () => modelRef.configuration?.type,
  form: modelRef,
})
</script>
