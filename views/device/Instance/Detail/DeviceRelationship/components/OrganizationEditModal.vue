<template>
  <a-modal
      :open="true"
      :title="t('DeviceRelationship.OrganizationEditModal.532167-0')"
      width="1200px"
      @cancel="handleCancel"
      @ok="handleOk"
      :confirm-loading="loading"
      class="organization-modal"
  >
    <a-alert v-if="failed || directoryFailed" type="error" show-icon :message="t('Product.directory.loadFailed')"><template #action><a-button size="small" @click="reloadDirectory">{{ t('Product.directory.retry') }}</a-button></template></a-alert>
    <div class="modal-content">
      <div class="info-section">
        <div class="info-item">
          <AIcon type="InfoCircleOutlined" class="anticon"/>
          <span>{{ t('DeviceRelationship.OrganizationEditModal.532167-1') }}</span>
        </div>
        <div class="batch-actions">
          <span>{{ t('DeviceRelationship.OrganizationEditModal.532167-2') }}</span>
          <a-checkbox-group v-model:value="batchActions" :options="actionOptions" @change="handleBatchActionsChange"/>
          <a-switch
              v-model:checked="enableBatchActions"
              size="small"
              @change="handleEnableBatchActionsChange"
          />
        </div>
      </div>

      <div class="content-sections">
        <div class="left-section">
          <div class="section-header">
            <a-input
                v-model:value="searchText"
                :placeholder="t('DeviceRelationship.OrganizationEditModal.532167-3')"
            >
              <template #suffix>
                <AIcon type="SearchOutlined"/>
              </template>
            </a-input>
          </div>
          <div class="tree-container">
            <AutoTree
              v-if='organizationTree?.length > 0'
                v-model:checkedKeys="checkedKeys"
                :tree-data="organizationTree"
                :field-names="{ children: 'children', title: 'name', key: 'id' }"
                checkable
                :checkStrictly="true"
                :show-icon="false"
                @check="handleCheckedKeysChange"
                :height='420'
            >
              <template #title="{ name }">
                <span>{{ name }}</span>
              </template>
            </AutoTree>
            <div v-else style='margin-top: 100px'>
              <j-empty />
            </div>
          </div>
        </div>

        <div class="right-section">
          <div class="section-title">{{ t('DeviceRelationship.OrganizationEditModal.532167-4') }}</div>
          <div class="selected-items" v-if="checkedMaps.length > 0">
            <div
                v-for="item in checkedMaps"
                :key="item.id"
                class="selected-item"
            >
              <div>
                <div style="margin-bottom: 10px">{{ item.name }}</div>
                <a-checkbox-group
                    v-model:value="item.actions"
                    :disabled="enableBatchActions"
                    :options="actionOptions"
                />
              </div>
              <div class="item-actions">
                <a-button
                    type="text"
                    size="small"
                    @click="removeItem(item.id)"
                >
                  <template #icon>
                    <AIcon type="CloseOutlined"/>
                  </template>
                </a-button>
              </div>
            </div>
          </div>
          <div v-else style="height: 200px; margin-top: 20px">
            <j-empty />
          </div>
        </div>
      </div>
    </div>
  </a-modal>
</template>

<script setup lang="ts">

import { useDeviceOrganizationEditor, DeviceOrganizationEditorProps, type DeviceOrganizationEditorEvents } from './useDeviceOrganizationEditor'
const props = defineProps(DeviceOrganizationEditorProps)
const emit = defineEmits(['close', 'save'])
const { failed, directoryFailed, reloadDirectory, t, organizationTree, loading, searchText, checkedKeys, checkedMaps, batchActions, enableBatchActions, actionOptions, handleCancel, handleOk, removeItem, handleBatchActionsChange, handleCheckedKeysChange, handleEnableBatchActionsChange } = useDeviceOrganizationEditor(props, emit)

</script>

<style lang="less" scoped src="./DeviceOrganizationEditor.less"></style>
