<template>
  <a-modal
    :open="open"
    :title="title"
    :ok-text="$t('DeviceAlarm.record.confirm')"
    :cancel-text="$t('DeviceAlarm.action.cancel')"
    :confirm-loading="loading"
    :closable="readonly || !loading"
    :cancel-button-props="{ disabled: loading }"
    :mask-closable="false"
    destroy-on-close
    @ok="handleSubmit"
    @cancel="close"
  >
    <a-alert v-if="error" type="error" show-icon :message="error" class="alarm-handle-modal__alert">
      <template v-if="readonly" #action>
        <a-button size="small" @click="retryHistory">{{ $t('UnifiedDeviceList.retry') }}</a-button>
      </template>
    </a-alert>
    <a-skeleton v-if="readonly && loading" active :title="false" :paragraph="{ rows: 3 }" />
    <a-descriptions v-else-if="readonly && !error" bordered :column="1" size="small">
      <a-descriptions-item :label="$t('DeviceAlarm.record.handleDescription')">
        <div class="alarm-handle-modal__readonly-text">{{ form.describe || $t('comm.table.empty-2') }}</div>
      </a-descriptions-item>
    </a-descriptions>
    <a-form v-else-if="!readonly" ref="formRef" layout="vertical" :model="form" :rules="rules">
      <a-form-item :label="$t('DeviceAlarm.record.handleDescription')" name="describe">
        <a-textarea
          v-model:value="form.describe"
          :rows="6"
          :maxlength="200"
          show-count
          :placeholder="$t('DeviceAlarm.record.handleDescriptionPlaceholder')"
        />
      </a-form-item>
    </a-form>
    <template v-if="readonly" #footer>
      <a-button @click="close">{{ $t('IotDeviceDetail.common.close') }}</a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
import { useIotDeviceAlarmHandleModal, IotDeviceAlarmHandleModalProps, type IotDeviceAlarmHandleModalEvents } from './useIotDeviceAlarmHandleModal'
const props = defineProps<IotDeviceAlarmHandleModalProps>()
const emit = defineEmits<IotDeviceAlarmHandleModalEvents>()
const { error, $t, loading, formRef, form, title, rules, handleSubmit, retryHistory, close } = useIotDeviceAlarmHandleModal(props, emit)
</script>

<style scoped lang="less">
.alarm-handle-modal__alert {
  margin-bottom: var(--space-3);
}

.alarm-handle-modal__readonly-text {
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
