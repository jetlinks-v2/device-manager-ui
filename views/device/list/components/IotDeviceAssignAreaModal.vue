<template>
  <a-modal
    :open="open"
    :title="$t('IotDeviceList.assignArea.title', { count: selectedDeviceCount })"
    :confirm-loading="saving"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    :cancel-button-props="{ disabled: saving }"
    :ok-button-props="{ disabled: !selectedAreaId }"
    :ok-text="$t('IotDeviceList.assignArea.confirm')"
    :cancel-text="$t('IotDeviceList.action.cancel')"
    destroy-on-close
    centered
    @update:open="$emit('update:open', $event)"
    @ok="handleOk"
    @cancel="$emit('update:open', false)"
  >
    <div class="assign-area-modal">
      <p class="assign-area-modal__hint">{{ $t(saving ? 'DeviceBatch.assigningHint' : 'DeviceBatch.assignAreaHint') }}</p>
      <a-tree-select
        v-model:value="selectedAreaId"
        :tree-data="areaTreeData"
        :loading="loading"
        :placeholder="$t('IotDeviceList.assignArea.placeholder')"
        allow-clear
        show-search
        tree-default-expand-all
        tree-node-filter-prop="title"
        :dropdown-style="{ maxHeight: '320px', overflow: 'auto' }"
        @change="formError = ''"
      />
      <p v-if="visibleError" class="assign-area-modal__error">{{ visibleError }}</p>
    </div>
  </a-modal>
</template>

<script setup lang="ts">

import { useIotDeviceAssignAreaModal, IotDeviceAssignAreaModalProps, type IotDeviceAssignAreaModalEvents } from './useIotDeviceAssignAreaModal'
const props = defineProps<IotDeviceAssignAreaModalProps>()
const emit = defineEmits<IotDeviceAssignAreaModalEvents>()
const { $t, loading, selectedAreaId, areaTreeData, formError, visibleError, handleOk } = useIotDeviceAssignAreaModal(props, emit)
</script>

<style scoped lang="less" src="./IotDeviceAssignAreaModal.less"></style>
