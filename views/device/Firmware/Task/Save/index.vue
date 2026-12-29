<template>
  <a-modal
    :title="data.id ? $t('Save.index.646914-0') : $t('Save.index.646914-1') + $t('Save.index.646914-2')"
    :ok-text="$t('Save.index.646914-3')"
    :cancel-text="$t('Save.index.646914-4')"
    :open="true"
    width="min(720px, calc(100vw - 48px))"
    :confirm-loading="loading"
    :mask-closable="false"
    destroy-on-close
    @cancel="handleCancel"
    @ok="handleOk"
  >
    <a-alert
      v-if="failed"
      class="task-editor__alert"
      type="error"
      show-icon
      :message="$t('Save.index.912481-23')"
    />
    <a-alert
      v-if="countFailed"
      class="task-editor__alert"
      type="warning"
      show-icon
      :message="$t('Firmware.device.loadFailed')"
    >
      <template #action>
        <a-button size="small" @click="loadDeviceCount">
          {{ $t('Product.directory.retry') }}
        </a-button>
      </template>
    </a-alert>

    <a-form
      class="form"
      layout="vertical"
      :model="formData"
      ref="formRef"
      :rules="rules"
    >
      <a-row :gutter="[24, 0]">
        <a-col :span="24">
          <a-form-item :label="$t('Save.index.646914-5')" name="name">
            <a-input
              :placeholder="$t('Save.index.646914-6')"
              v-model:value="formData.name"
              :disabled="view"
            />
          </a-form-item>
        </a-col>
        <a-col :span="24">
          <a-form-item :label="$t('Save.index.646914-7')" name="mode">
            <a-select
              v-model:value="formData.mode"
              :options="[
                { label: $t('Save.index.646914-8'), value: 'push' },
                { label: $t('Save.index.646914-9'), value: 'pull' },
              ]"
              :placeholder="$t('Save.index.646914-10')"
              allow-clear
              show-search
              :filter-option="filterOption"
              :disabled="view"
            />
          </a-form-item>
        </a-col>
        <a-col :span="12" v-if="formData.mode === 'push'">
          <a-form-item
            :label="$t('Save.index.646914-11')"
            name="responseTimeoutSeconds"
          >
            <a-input-number
              :placeholder="`${$t('Save.index.646914-12')}(${$t('Save.index.646914-13')})`"
              style="width: 100%"
              :min="1"
              :max="99999"
              :disabled="view"
              v-model:value="formData.responseTimeoutSeconds"
            />
          </a-form-item>
        </a-col>
        <a-col
          :span="formData.mode === 'push' ? 12 : 24"
          v-if="formData.mode === 'push' || formData.mode === 'pull'"
        >
          <a-form-item :label="$t('Save.index.646914-14')" name="timeoutSeconds">
            <a-input-number
              :placeholder="`${$t('Save.index.646914-15')}(${$t('Save.index.646914-13')})`"
              style="width: 100%"
              :min="1"
              :max="99999"
              :disabled="view"
              v-model:value="formData.timeoutSeconds"
            />
          </a-form-item>
        </a-col>
        <a-col :span="12" v-if="!!formData.mode">
          <a-form-item :label="$t('Save.index.646914-16')" name="releaseType">
            <a-radio-group
              v-model:value="formData.releaseType"
              button-style="solid"
              @change="changeShareCluster"
              :disabled="view"
            >
              <a-radio value="all">
                <span>{{ $t('Save.index.646914-17') }}</span>
                <span class="task-editor__count">
                  ({{ countLoading ? '...' : countFailed ? '--' : (deviceNumber ?? '--') }})
                </span>
              </a-radio>
              <a-radio value="part">{{ $t('Save.index.646914-18') }}</a-radio>
            </a-radio-group>
          </a-form-item>
        </a-col>
        <a-col :span="12" v-if="formData.releaseType === 'part'">
          <a-form-item
            :label="$t('Save.index.646914-18')"
            name="terms"
            class="device-select"
            :rules="[{ validator: validatorDevice }]"
          >
            <SelectDevices
              v-model="formData.terms"
              :data="data"
              :productId="productId"
            />
          </a-form-item>
        </a-col>
        <a-col :span="24">
          <a-form-item :label="$t('Save.index.646914-19')" name="description">
            <a-textarea
              :placeholder="$t('Save.index.646914-20')"
              v-model:value="formData.description"
              :maxlength="200"
              :rows="3"
              show-count
              :disabled="view"
            />
          </a-form-item>
        </a-col>
      </a-row>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
import SelectDevices from './SelectDevices/index.vue'
import { useFirmwareTaskEditor, FirmwareTaskEditorProps } from './useFirmwareTaskEditor'

defineOptions({ name: 'TaskPage' })

const props = defineProps(FirmwareTaskEditorProps)
const emit = defineEmits(['change'])

const {
  failed,
  $t,
  formRef,
  deviceNumber,
  countLoading,
  countFailed,
  loadDeviceCount,
  loading,
  view,
  formData,
  rules,
  validatorDevice,
  filterOption,
  handleOk,
  handleCancel,
  changeShareCluster,
} = useFirmwareTaskEditor(props, emit)
</script>

<style lang="less" scoped src="./FirmwareTaskEditor.less"></style>
