<template>
  <a-modal
    :title="$t('components.SolveComponent.037595-0')"
    :okText="$t('components.LogDetail.536180-0')"
    :cancelText="$t('components.LogDetail.536180-1')"
    open
    @cancel="handleCancel"
    @ok="handleSave"
    destroyOnClose
    :confirmLoading="loading"
  >
    <a-alert v-if="failed" type="error" show-icon :message="$t('components.SolveComponent.037595-4')" />
    <a-form :rules="rules" layout="vertical" ref="formRef" :model="form">
      <a-form-item :label="$t('components.SolveComponent.037595-1')" name="describe">
        <a-textarea
          :disabled="solveType === 'view'"
          :rows="8"
          :maxlength="200"
          showCount
          :placeholder="$t('components.SolveComponent.037595-2')"
          v-model:value="form.describe"
        ></a-textarea>
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">

import { useDeviceAlarmRecordHandling, DeviceAlarmRecordHandlingProps, type DeviceAlarmRecordHandlingEvents } from './useDeviceAlarmRecordHandling'
const props = defineProps(DeviceAlarmRecordHandlingProps)
const emit = defineEmits(['closeSolve', 'refresh'])
const { failed, $t, loading, formRef, rules, form, handleCancel, handleSave } = useDeviceAlarmRecordHandling(props, emit)

</script>
<style lang="less" scoped src="./DeviceAlarmRecordHandling.less"></style>
