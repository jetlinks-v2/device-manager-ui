<template>

  <DefineEmptyCreate>
    <j-permission-button class="project-onboarding-target--iot-device-create" type="primary" :hasPermission="true" @click="openCreateDrawer">
      <template #icon><AIcon type="PlusOutlined" /></template>
      {{ $t('IotDeviceList.action.create') }}
    </j-permission-button>
  </DefineEmptyCreate>
  <FullPage transparentBackground :fixed="false" class="iot-device-list">
    <EqualHeightColumns class="iot-device-list__layout" left-width="15rem" right-width="1fr">
      <template #left>
        <IotDeviceScopeSidebar
          class="iot-device-list__scope"
          :active-type="scopeType"
          :active-id="scopeId"
          :areas="areaOptions"
          :groups="groupOptions"
          :total-device-count="totalDeviceCount"
          :area-device-counts="areaDeviceCounts"
          :group-device-counts="groupDeviceCounts"
          :unbound-area-device-count="unboundAreaDeviceCount"
          :unassigned-group-device-count="unassignedGroupDeviceCount"
          :bound-area-device-count="boundAreaDeviceCount"
          :assigned-group-device-count="assignedGroupDeviceCount"
          :show-area="spaceAreaSupported !== false"
          :action-busy="groupMoving || groupSaving"
          :can-add-group="canAddGroup"
          :can-update-group="canUpdateGroup"
          :can-delete-group="canDeleteGroup"
          @change="handleScopeChange"
          @create-group="openCreateGroup"
          @create-child-group="openCreateChildGroup"
          @edit-group="openEditGroup"
          @delete-group="confirmDeleteGroup"
          @move-group="moveGroup"
        />
      </template>
      <template #right>
        <section class="iot-device-list__main">
          <ContentPanel class="iot-device-list__content-panel">
            <a-flex class="iot-device-list__search-actions" :gap="16" align="center" wrap="wrap">
              <IotDeviceAssetSearchBar
                class="iot-device-list__search"
                :filter-fields="filterFields"
                :common-filter-fields="commonFilterFields"
                :filter-terms="filterTerms"
                @update:filter-terms="handleFilterTermsUpdate"
                @search="handleFilterSearch"
              />
              <a-flex class="iot-device-list__action-group" :gap="16" align="center" wrap="wrap">
                <BatchDropdown :actions="batchActions" />
                <EmptyCreateButton />
              </a-flex>
            </a-flex>
            <IotDeviceAssetTable
            :show-latest="devices.some(device => device.latestValues !== undefined)"
              :selected-count="selectedRowKeys.length"
              :has-search="submittedTerms.some(hasFilterValue)"
              :load-error="loadError"
              :table-params="tableParams"
              :table-request="tableRequest"
              :row-selection="rowSelection"
              :connection-status-of="connectionStatusOf"
              :product-name-text="productNameText"
              :area-text="areaText"
              :area-full-text="areaFullText"
              :group-text="groupText"
              :group-full-text="groupFullText"
              :show-area="spaceAreaSupported !== false"
              :is-device-disabled="isDeviceDisabled"
              :action-busy-id="actionBusyId"
              :on-detail="goToDetail"
              :on-edit="openEditDrawer"
              :on-toggle="toggleDeviceEnabled"
              :on-delete="deleteDevice"
            >
              <template #empty-create><EmptyCreateButton /></template>
            </IotDeviceAssetTable>
          </ContentPanel>
        </section>
      </template>
    </EqualHeightColumns>
  </FullPage>

  <IotAddDeviceDrawer
    v-model:open="deviceFormOpen"
    :project-id="projectId"
    :device="editingDevice"
    @created="handleDeviceCreated"
    @saved="onDeviceSaved"
    @refresh="refreshTable"
  />

  <IotDeviceAssignGroupModal
    v-model:open="assignGroupOpen"
    :saving="assignGroupSaving"
    :error="assignGroupError"
    :selected-device-count="selectedRowKeys.length"
    @save="assignSelectedDevicesToGroup"
  />

  <IotDeviceAssignAreaModal
    v-if="spaceAreaSupported !== false"
    v-model:open="assignAreaOpen"
    :project-id="projectId"
    :saving="assignAreaSaving"
    :error="assignAreaError"
    :selected-device-count="selectedRowKeys.length"
    @save="assignSelectedDevicesToArea"
  />

  <IotDeviceGroupNameModal
    v-model:open="groupDialogOpen"
    :mode="groupDialogMode"
    :initial-name="groupDialogMode === 'edit' ? groupEditing?.name : undefined"
    :initial-parent-id="groupDialogMode === 'createChild' ? groupEditing?.id : groupEditing?.parentId"
    :editing-id="groupDialogMode === 'edit' ? groupEditing?.id : undefined"
    :groups="groupOptions"
    :saving="groupSaving"
    :error="groupDialogError"
    @save="saveGroup"
  />
</template>

<script setup lang="ts">
import EqualHeightColumns from '@jetlinks-web-core/components/EqualHeightColumns/index.vue'
import IotAddDeviceDrawer from './IotAddDeviceDrawer.vue'
import IotDeviceAssignAreaModal from './IotDeviceAssignAreaModal.vue'
import IotDeviceAssignGroupModal from './IotDeviceAssignGroupModal.vue'
import IotDeviceGroupNameModal from './IotDeviceGroupNameModal.vue'
import IotDeviceAssetSearchBar from './IotDeviceAssetSearchBar.vue'
import IotDeviceAssetTable from './IotDeviceAssetTable.vue'
import IotDeviceScopeSidebar from './IotDeviceScopeSidebar.vue'
import BatchDropdown from '@jetlinks-web-core/components/BatchDropdown/index.vue'
import { useIotDeviceAssetListView } from './useIotDeviceAssetListView'


const { $t, projectId, devices, assignGroupOpen, assignGroupSaving, assignGroupError, assignAreaOpen, assignAreaSaving, assignAreaError, filterTerms, filterFields, commonFilterFields, submittedTerms, areaOptions, groupOptions, spaceAreaSupported, scopeType, scopeId, handleFilterTermsUpdate, handleFilterSearch, loadError, tableParams, tableRequest, refreshTable, totalDeviceCount, areaDeviceCounts, groupDeviceCounts, unboundAreaDeviceCount, unassignedGroupDeviceCount, boundAreaDeviceCount, assignedGroupDeviceCount, canAddGroup, canUpdateGroup, canDeleteGroup, groupDialogError, groupDialogMode, groupDialogOpen, groupEditing, groupSaving, groupMoving, moveGroup, openCreateChildGroup, openCreateGroup, openEditGroup, saveGroup, deviceFormOpen, editingDevice, actionBusyId, openCreateDrawer, onDeviceSaved, openEditDrawer, isDeviceDisabled, toggleDeviceEnabled, deleteDevice, rowSelection, selectedRowKeys, batchActions, connectionStatusOf, productNameText, areaText, areaFullText, groupText, groupFullText, hasFilterValue, goToDetail, handleDeviceCreated, handleScopeChange, confirmDeleteGroup, assignSelectedDevicesToArea, assignSelectedDevicesToGroup, DefineEmptyCreate, EmptyCreateButton } = useIotDeviceAssetListView()
</script>

<style scoped src="../styles/device-list-view.less" lang="less"></style>
