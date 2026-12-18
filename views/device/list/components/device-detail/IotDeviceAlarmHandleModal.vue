<template>
  <a-modal
    :open="open"
    :title="title"
    :ok-text="$t('DeviceAlarm.record.confirm')"
    :cancel-text="$t('DeviceAlarm.action.cancel')"
    :confirm-loading="loading"
    :ok-button-props="{ disabled: readonly }"
    destroy-on-close
    @ok="handleSubmit"
    @cancel="close"
  >
    <a-alert v-if="error" type="error" show-icon :message="error" />
    <a-form ref="formRef" layout="vertical" :model="form" :rules="rules">
      <a-form-item :label="$t('DeviceAlarm.record.handleDescription')" name="describe">
        <a-textarea
          v-model:value="form.describe"
          :disabled="readonly"
          :rows="6"
          :maxlength="200"
          show-count
          :placeholder="$t('DeviceAlarm.record.handleDescriptionPlaceholder')"
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">

import { useIotDeviceAlarmHandleModal, IotDeviceAlarmHandleModalProps, type IotDeviceAlarmHandleModalEvents } from './useIotDeviceAlarmHandleModal'
const props = defineProps<IotDeviceAlarmHandleModalProps>()
const emit = defineEmits<IotDeviceAlarmHandleModalEvents>()
const { error, $t, loading, formRef, form, title, rules, handleSubmit, close } = useIotDeviceAlarmHandleModal(props, emit)
</script>
