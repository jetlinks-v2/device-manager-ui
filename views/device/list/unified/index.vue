<template>
  <DefineEmptyCreateAction1>
    <j-permission-button v-if="activeType === 'all' || isIotEntry" type="primary" :disabled="busy" :has-permission="canDeviceBatchAction('add')" @click="openCreateDrawer">
     <template #icon><AIcon type="PlusOutlined" /></template>
     {{ t('IotDeviceList.action.create') }}
    </j-permission-button>
  </DefineEmptyCreateAction1>
  <DefineEmptyCreateAction2>
    <j-permission-button v-if="activeProvider?.create" :key="`create-${activeProvider.id}`" type="primary" :disabled="busy" :has-permission="canCreate(activeProvider)" @click="openCreate(activeProvider)">
     <template #icon><AIcon type="PlusOutlined" /></template>
     {{ activeProvider.create.label() }}
    </j-permission-button>
  </DefineEmptyCreateAction2>
  <DefineStatuses>
    <div class="unified-device-list__status-scroll">
      <a-segmented
        class="unified-device-list__statuses"
        :value="status"
        :options="statusOptions"
        :aria-label="t('IotDeviceList.filter.status')"
        @change="changeStatus(String($event))"
        @click="handleStatusSegmentedClick"
        @keydown="handleStatusSegmentedKeydown"
      >
        <template #label="{ payload }">
          <span class="unified-device-list__status">
            <a-badge :status="payload.tone" />
            <span>{{ payload.label }}</span>
            <SkeletonText v-if="payload.loading" :width="14" />
            <span v-else class="unified-device-list__status-count" :class="{ 'is-zero': payload.count === 0 }">{{ payload.count ?? '—' }}</span>
          </span>
        </template>
      </a-segmented>
    </div>
  </DefineStatuses>
  <DefineActions>
        <RegistryComponent page-code="unified-device-list" code="toolbar-actions" :active-type="activeType" @saved="refresh" is="a-space" :size="8" class="unified-device-list__actions">
          <EmptyCreateButtonAction1 v-if="activeType === 'all' || isIotEntry" /><EmptyCreateButtonAction2 v-if="activeProvider?.create" :key="`create-${activeProvider.id}`" />
          <a-dropdown>
						      <a-button>
						        {{ t('UnifiedDeviceList.moreActions') }}
						        <AIcon type="DownOutlined" />
						      </a-button>
						      <template #overlay>
						        <a-menu @click="handleBatchMenuClick">
					          <a-menu-item :disabled="bulkDisabled || !canDeviceBatchAction('export')" key="export">{{ t('Instance.index.133466-30') }}</a-menu-item>
					          <a-menu-item v-if="!isSaaS" :disabled="!canDeviceBatchAction('import')" key="import">{{ t('Instance.index.133466-31') }}</a-menu-item>
					          <a-menu-item :disabled="bulkDisabled || !canDeviceBatchAction('enable')" key="activateAll">{{ t('DeviceBatch.enableFiltered') }}</a-menu-item>
						          <a-menu-item v-if="activeType === 'gateway'" v-has-menu="'algorithm-center'" :disabled="!canConfigureGatewayAlgorithms" key="algorithms">{{ t('UnifiedDeviceList.batchAlgorithms') }}<DocumentHelp code="iot-user-device-list" help-key="batch.algorithms" /></a-menu-item>
						          <a-menu-item v-if="activeType === 'gateway'" :disabled="!canConfigureGatewayPlugins" key="plugins">{{ t('UnifiedDeviceList.batchPlugins') }}<DocumentHelp code="iot-user-device-list" help-key="batch.plugins" /></a-menu-item>
						          <a-menu-item :disabled="bulkDisabled || !canDeviceBatchAction('syncStatus')" key="syncStatus">
                        {{ t('IotDeviceList.action.syncStatus') }}
                        <DocumentHelp code="iot-user-device-list" help-key="batch.syncStatus" />
                      </a-menu-item>
						        </a-menu>
						      </template>
						    </a-dropdown>
        </RegistryComponent>
  </DefineActions>
  <PageChrome v-if="!isIotEntry && tabs.length > 1" flush><SlantedTabs class="unified-device-list__types" :active-key="activeType" :options="tabs" @change="changeType(String($event))" /></PageChrome>
  <div class="unified-device-list-container">
   <div class="unified-device-list">
    <ResponsiveToolbar :dock-target="toolbarTarget" :reference-element="toolbarTarget?.parentElement || undefined" @docked-change="toolbarDocked = $event">
      <template v-if="scopePanel?.collapsed" #context>
          <PanelCollapseButton :collapsed="true" :aria-controls="scopePanel?.startId" @toggle="scopePanel?.toggle()" />
      </template>
      <template #leading>
        <Statuses />
      </template>
      <template #search><IotDeviceAssetSearchBar :aria-busy="list.productsLoading.value" compact v-model:filter-terms="searchTerms" :filter-fields="filterFields" :common-filter-fields="commonFilterFields" @search="search" /></template>
      <template #actions>
        <Actions />
      </template>
      <template #utilities>
        <a-tooltip :title="t('UnifiedDeviceList.refresh')"><a-button type="text" :loading="loading" :aria-label="t('UnifiedDeviceList.refresh')" @click="refresh"><template #icon><AIcon type="ReloadOutlined" /></template></a-button></a-tooltip>
      </template>
    </ResponsiveToolbar>
    <div v-if="list.failures.value.length" class="unified-device-list__warnings">
      <a-alert v-for="failure in list.failures.value" :key="failure.key" type="warning" show-icon :message="failure.message">
        <template #action><a-button size="small" @click="failure.retry">{{ t('UnifiedDeviceList.retry') }}</a-button></template>
      </a-alert>
    </div>
    <ResponsiveSplitter ref="scopePanel" class="unified-device-list__layout" :default-size="248" :min="228" :max="360" :end-min="480" :panel-title="t('IotDeviceList.scope.aria')" collapse-on-drag>
      <template #start="{ compact, close }">
        <div class="unified-device-list__scope" :class="{ 'is-compact': compact }">
          <IotDeviceScopeSidebar v-bind="sidebarProps" :can-add-group="canAddGroup" :can-update-group="canUpdateGroup" :can-delete-group="canDeleteGroup" :action-busy="groupMoving || groupSaving" @change="value => { handleScopeChange(value); if (compact) close() }" @create-group="openCreateGroup" @create-child-group="openCreateChildGroup" @edit-group="openEditGroup" @delete-group="confirmDeleteGroup" @move-group="moveGroup">
            <template v-if="!compact" #header-action><PanelCollapseButton :collapsed="false" :aria-controls="scopePanel?.startId" @toggle="scopePanel?.toggle()" /></template>
          </IotDeviceScopeSidebar>
        </div>
      </template>
      <template #end="{ collapsed, compact, toggle: toggleScope, startId }">
        <div class="unified-device-list__result-region" :class="{ 'is-split': !collapsed && !compact }">
        <UnifiedDeviceResults :model="resultsModel" @selection-change="selectDevices" @visible-change="updateVisibleIds" @reading-change="updateReadingIndex" @load-more="list.loadMore" @refresh="refresh" @detail="openDeviceDetail" @edit="edit" @toggle="toggle" @remove="remove" @retry-details="list.retryDetails">
          <template #header>
            <div v-show="toolbarDocked" ref="toolbarTarget" class="unified-device-list__toolbar-target" />
            <template v-if="!toolbarDocked && !batchMode">
              <PanelCollapseButton v-if="collapsed" :collapsed="true" :aria-controls="startId" @toggle="toggleScope" />
              <span class="unified-device-list__result-total"><SkeletonText v-if="list.statusCountsLoading.value" :width="60" /><template v-else-if="total !== undefined">{{ t('UnifiedDeviceList.totalCount', { count: total }) }}</template></span>
              <a-tooltip :title="t('UnifiedDeviceList.refresh')">
                <a-button class="unified-device-list__refresh" type="text" :loading="loading" :aria-label="t('UnifiedDeviceList.refresh')" @click="refresh"><template #icon><AIcon type="ReloadOutlined" /></template></a-button>
              </a-tooltip>
            </template>
            <a-flex v-if="batchMode" wrap="wrap" :gap="8" class="unified-device-list__batch">
              <PanelCollapseButton v-if="collapsed && !toolbarDocked" :collapsed="true" :aria-controls="startId" @toggle="toggleScope" />
              <span>{{ t('IotDeviceList.toolbar.selected', { selected: selectedIds.length }) }}</span>
              <a-button type="link" @click="list.clearBatchSelection">{{ t('UnifiedDeviceList.clearSelection') }}</a-button>
              <component v-if="activeProvider?.batchComponent" :is="activeProvider.batchComponent" :devices="rows" :selected-ids="selectedIds" @changed="handleBatchChanged" />
              <template v-else>
                <j-permission-button :has-permission="canDeviceBatchAction('enable')" :disabled="!selectedIds.length || busy || selected.some(device => !device.connectionStatus)" @click="batchToggle('enable')">{{ t('IotDeviceList.action.batchEnable') }}</j-permission-button>
                <j-permission-button :has-permission="canDeviceBatchAction('enable')" :disabled="!selectedIds.length || busy || selected.some(device => !device.connectionStatus)" @click="batchToggle('disable')">{{ t('IotDeviceList.action.batchDisable') }}</j-permission-button>
                <j-permission-button danger :has-permission="canDeviceBatchAction('delete')" :disabled="!selectedIds.length || busy || selected.some(device => !device.connectionStatus)" @click="batchRemove">{{ t('Instance.index.133466-35') }}</j-permission-button>
              </template>
              <j-permission-button v-if="spaceAreaSupported !== false" :has-permission="canDeviceBatchAction('update')" :disabled="!selectedIds.length || busy || spaceAreaSupported !== true" @click="assignAreaOpen = true">{{ t('IotDeviceList.action.assignArea') }}</j-permission-button>
              <j-permission-button :has-permission="canDeviceBatchAction('update')" :disabled="!selectedIds.length || busy" @click="assignGroupOpen = true">{{ t('IotDeviceList.action.assignGroup') }}</j-permission-button>
            </a-flex>
          </template>
          <template #empty-actions><a-space wrap><EmptyCreateButtonAction1 /><EmptyCreateButtonAction2 /></a-space></template>
        </UnifiedDeviceResults>
        </div>
      </template>
    </ResponsiveSplitter>
   </div>
    <component v-for="provider in providers.filter(item => item.listGuide)" :key="`guide-${provider.id}`"
      :is="provider.listGuide" :active="activeType === provider.id" :request="guideRequest"
      :configuration-request="configurationRequest" :project-id="guideProjectId" @refresh="refresh" />
    <component v-if="createEntry" :is="createEntry.component" :open="true" @update:open="createEntry = undefined" @saved="refresh" />
    <IotAddDeviceDrawer v-if="!editing || editing.category === 'device'" v-model:open="editOpen" :allowed="drawerAllowed" :project-id="projectId" :device="editing" :initial-product-id="initialProductId" :initial-template-id="initialTemplateId" :product-filter="createDrawerOptions" @saved="refresh" @created="handleDeviceCreated" />
    <component v-else-if="editing && providerOf(editing)?.editComponent" :is="providerOf(editing)?.editComponent" v-model:open="editOpen" :gateway="editing" :device="editing" :project-id="projectId" @saved="refresh" />
    <DeviceImport v-if="deviceImportOpen" :initial-product-id="deviceImportProductId" :auto-advance-initial-product="productOnboardingDeviceImport" @cancel="deviceImportOpen = false" @save="handleDeviceImportSaved" />
    <DeviceExport v-if="deviceExportOpen" :data="bulkQuery" :allowed="canDeviceBatchAction('export')" :disabled="bulkDisabled" @close="deviceExportOpen = false" />
    <component v-if="detailDevice && providerOf(detailDevice)?.detailComponent" :is="providerOf(detailDevice)?.detailComponent" v-bind="providerOf(detailDevice)?.detailProps?.(detailDevice)" @close-drawer="detailDevice = null" @close="detailDevice = null" />
    <IotDeviceAssignAreaModal v-if="spaceAreaSupported !== false" v-model:open="assignAreaOpen" :project-id="projectId" :selected-device-count="selectedIds.length" :saving="busy" :error="assignmentError" @save="assignArea" />
    <IotDeviceAssignGroupModal v-model:open="assignGroupOpen" :selected-device-count="selectedIds.length" :saving="busy" :error="assignmentError" @save="assignGroup" />
    <IotDeviceGroupNameModal v-model:open="groupDialogOpen" :mode="groupDialogMode" :initial-name="groupDialogMode === 'edit' ? groupEditing?.name : undefined" :initial-parent-id="groupDialogMode === 'createChild' ? groupEditing?.id : groupEditing?.parentId" :editing-id="groupDialogMode === 'edit' ? groupEditing?.id : undefined" :groups="sidebarProps.groups" :saving="groupSaving" :error="groupDialogError" @save="saveGroup" />
    <DeviceBatchOperationModal v-if="batchModel" :model="batchModel" :allowed="batchOperation.allowed.value" @start="batchOperation.start" @retry="batchOperation.retry" @close="batchOperation.close" @stop="batchOperation.stop" @continue="batchModel.confirmStop = false" />
  </div>
</template>
<script setup lang="ts">
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import { createReusableTemplate } from '@vueuse/core'
import { ref } from 'vue'
import { PanelCollapseButton, ResponsiveSplitter } from '@jetlinks-web-core/components'
import SlantedTabs from '@jetlinks-web-core/components/SlantedTabs'
import ResponsiveToolbar from '@jetlinks-web-core/components/ResponsiveToolbar'
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import IotDeviceScopeSidebar from '../components/IotDeviceScopeSidebar.vue'
import IotDeviceAssetSearchBar from '../components/IotDeviceAssetSearchBar.vue'
import IotAddDeviceDrawer from '../components/IotAddDeviceDrawer.vue'
import IotDeviceAssignAreaModal from '../components/IotDeviceAssignAreaModal.vue'
import IotDeviceAssignGroupModal from '../components/IotDeviceAssignGroupModal.vue'
import IotDeviceGroupNameModal from '../components/IotDeviceGroupNameModal.vue'
import DeviceBatchOperationModal from '../components/DeviceBatchOperationModal.vue'
import DeviceImport from '../../Instance/Import/modal.vue'
import DeviceExport from '../../Instance/Export/index.vue'
import { isSaaS } from '@jetlinks-web-core/utils/consts'
import UnifiedDeviceResults from './UnifiedDeviceResults.vue'
import { useUnifiedDeviceWorkspace } from './useUnifiedDeviceWorkspace'
const { t, guideProjectId, menu, list, providers, isIotEntry, tabs, activeType, activeProvider, scope, filterFields, commonFilterFields, searchTerms, hasSearch, status, rows, total, loading, error, selectedIds, batchMode, providerOf, changeType, search, changeStatus, refresh, sidebarProps, spaceAreaSupported, scopeLoading, handleScopeChange, scopePanel, projectId, editing, editOpen, drawerAllowed, initialProductId, initialTemplateId, createDrawerOptions, createEntry, guideRequest, canCreate, openCreate, detailDevice, busy, selected, edit, toggle, remove, batchToggle, batchRemove, assignAreaOpen, assignGroupOpen, assignArea, assignGroup, deviceImportOpen, deviceImportProductId, productOnboardingDeviceImport, configurationRequest, batchOperation, assignmentError, deviceExportOpen, bulkQuery, bulkDisabled, canAddGroup, canUpdateGroup, canDeleteGroup, groupDialogError, groupDialogMode, groupDialogOpen, groupEditing, groupSaving, groupMoving, moveGroup, openCreateChildGroup, openCreateGroup, openEditGroup, saveGroup, statusOptions, handleStatusSegmentedClick, handleStatusSegmentedKeydown, canDeviceBatchAction, canConfigureGatewayPlugins, canConfigureGatewayAlgorithms, handleDeviceCreated, handleBatchChanged, handleBatchMenuClick, handleDeviceImportSaved, openCreateDrawer, confirmDeleteGroup, resultsModel, updateVisibleIds, updateReadingIndex, selectDevices, openDeviceDetail } = useUnifiedDeviceWorkspace()
const { model: batchModel } = batchOperation
const [DefineEmptyCreateAction1, EmptyCreateButtonAction1] = createReusableTemplate()
const [DefineEmptyCreateAction2, EmptyCreateButtonAction2] = createReusableTemplate()
const [DefineStatuses, Statuses] = createReusableTemplate()
const [DefineActions, Actions] = createReusableTemplate()
const toolbarTarget = ref<HTMLElement>(), toolbarDocked = ref(false)
</script>
<style scoped lang="less">
.unified-device-list-container { display:flex; flex-direction:column; flex:1; min-width:0; min-height:0; container-type:inline-size; }
.unified-device-list { display:flex; flex-direction:column; flex:1; min-width:0; min-height:0; box-sizing:border-box; padding:18px 24px 16px; overflow:hidden; background:var(--jet-theme-bg-container); }
@container (max-width: 768px) {
  .unified-device-list { padding:12px 16px; }
}
.unified-device-list > :deep(.responsive-toolbar.is-undocked) { --responsive-toolbar-undocked-padding: 0 0 12px; }
.unified-device-list :deep(.responsive-toolbar:not(.is-stacked)) { flex-wrap:nowrap; }
.unified-device-list :deep(.responsive-toolbar:not(.is-stacked) .responsive-toolbar__search) { flex:1 1 240px; max-width:440px; }
.unified-device-list :deep(.responsive-toolbar.is-stacked .responsive-toolbar__search) { max-width:none; flex-basis:100%; }
.unified-device-list__types { font-variant-numeric:tabular-nums; --slanted-tabs-background:transparent; --slanted-tabs-padding-inline:14px; --slanted-tabs-gap:4px; --slanted-tabs-min-width:0px; }
.unified-device-list__status-scroll { min-width:0; max-width:100%; overflow-x:auto; overscroll-behavior-inline:contain; scrollbar-width:thin; }
.unified-device-list__statuses.ant-segmented { width:max-content; --jet-segmented-control-height:36px; }
.unified-device-list__statuses :deep(.ant-segmented-item-label) { padding-inline: 10px; }
.unified-device-list__status { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; white-space: nowrap; }
.unified-device-list__status-count { display: inline-block; min-width: 14px; color: var(--shell-ink-muted, var(--jet-theme-text-secondary)); font-size: 12px; font-variant-numeric: tabular-nums; }
.unified-device-list__statuses :deep(.ant-segmented-item-selected) .unified-device-list__status-count:not(.is-zero) { color: var(--shell-ink-1, var(--jet-theme-text)); }
.unified-device-list__status-count.is-zero { color: var(--shell-btn-disabled-ink, #c9cdd4); }
.unified-device-list__actions { display:flex; flex-wrap:wrap; min-width:0; max-width:100%; gap:8px; }
.unified-device-list__actions :deep(.ant-space-item) { min-width:0; max-width:100%; }
.unified-device-list__batch { align-items:center; min-width:0; max-width:100%; min-height:32px; gap:8px; font-variant-numeric:tabular-nums; }
.unified-device-list__warnings { display:grid; gap:8px; max-height:25%; overflow:auto; overscroll-behavior:contain; margin-bottom:12px; overflow-wrap:anywhere; }
@container (max-width: 768px) {
  .unified-device-list__statuses.ant-segmented { --jet-segmented-control-height:52px; }
  .unified-device-list__statuses :deep(.ant-segmented-item-label) { padding-inline:7px; }
  .unified-device-list__batch { flex-wrap:nowrap; overflow-x:auto; overscroll-behavior-inline:contain; white-space:nowrap; }
  .unified-device-list__batch > * { flex:none; }
  .unified-device-list__actions :deep(.ant-btn), .unified-device-list__batch :deep(.ant-btn), .unified-device-list__refresh { min-width:44px; min-height:44px; }
}
.unified-device-list__layout { flex:1 1 0; width:100%; min-height:0; align-items:stretch; }
.unified-device-list__scope { height:100%; min-height:0; box-sizing:border-box; }
.unified-device-list__scope :deep(.iot-device-scope) { --iot-device-scope-pad-start: 0px; --iot-device-scope-pad-end: 16px; }
.unified-device-list__scope.is-compact { padding-top:12px; }
.unified-device-list__scope.is-compact :deep(.iot-device-scope) { --iot-device-scope-pad-start: 16px; }
.unified-device-list__result-region { display:flex; width:100%; height:100%; min-width:0; min-height:0; box-sizing:border-box; padding-inline-start:0; }
.unified-device-list__result-region.is-split { padding-inline-start:24px; }
.unified-device-list__toolbar-target { width:100%; min-width:0; }
.unified-device-list__result-total { font-variant-numeric:tabular-nums; flex:none; color:var(--jet-theme-text-secondary); font-size:12px; }
.unified-device-list__refresh { margin-inline-start:auto; }
</style>
