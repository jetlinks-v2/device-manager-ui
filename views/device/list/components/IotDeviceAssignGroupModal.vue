<template>
  <a-modal
    :open="open"
    :title="$t('IotDeviceList.assignGroup.title', { count: selectedDeviceCount })"
    :confirm-loading="saving"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    :cancel-button-props="{ disabled: saving }"
    :ok-button-props="{ disabled: !selectedGroupId }"
    :ok-text="$t('IotDeviceList.assignGroup.confirm')"
    :cancel-text="$t('IotDeviceList.action.cancel')"
    destroy-on-close
    centered
    @update:open="$emit('update:open', $event)"
    @ok="handleOk"
    @cancel="$emit('update:open', false)"
  >
    <div class="assign-group-modal">
      <p class="assign-group-modal__hint">{{ $t(saving ? 'DeviceBatch.assigningHint' : 'DeviceBatch.assignGroupHint') }}</p>
      <a-tree-select
        v-model:value="selectedGroupId"
        :tree-data="groupTreeData"
        :loading="loading"
        :placeholder="$t('IotDeviceList.assignGroup.searchPlaceholder')"
        allow-clear
        show-search
        tree-default-expand-all
        tree-node-filter-prop="title"
        :dropdown-style="{ maxHeight: '320px', overflow: 'auto' }"
        @change="formError = ''"
      />
      <p v-if="visibleError" class="assign-group-modal__error">{{ visibleError }}</p>
    </div>
  </a-modal>
</template>

<script setup lang="ts">

import { useIotDeviceAssignGroupModal, IotDeviceAssignGroupModalProps, type IotDeviceAssignGroupModalEvents } from './useIotDeviceAssignGroupModal'
const props = defineProps<IotDeviceAssignGroupModalProps>()
const emit = defineEmits<IotDeviceAssignGroupModalEvents>()
const { $t, loading, selectedGroupId, groupTreeData, formError, visibleError, handleOk } = useIotDeviceAssignGroupModal(props, emit)
</script>

<style scoped lang="less" src="./IotDeviceAssignGroupModal.less"></style>
