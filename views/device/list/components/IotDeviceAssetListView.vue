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
              :total-devices="totalDevices"
              :selected-count="selectedRowKeys.length"
              :has-active-filters="hasActiveFilters"
              :has-search="submittedTerms.some(hasFilterValue)"
              :load-error="loadError"
              :table-params="tableParams"
              :table-pagination="tablePagination"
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
import { createReusableTemplate } from '@vueuse/core'

import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { Modal } from 'ant-design-vue'
import { onlyMessage } from '@jetlinks-web/utils'
import EqualHeightColumns from '@jetlinks-web-core/components/EqualHeightColumns/index.vue'
import { bindDeviceGroupDevices_api, type DeviceGroup } from '@device-manager-ui/api/deviceGroup'

import IotAddDeviceDrawer from './IotAddDeviceDrawer.vue'
import IotDeviceAssignAreaModal from './IotDeviceAssignAreaModal.vue'
import IotDeviceAssignGroupModal from './IotDeviceAssignGroupModal.vue'
import IotDeviceGroupNameModal from './IotDeviceGroupNameModal.vue'
import IotDeviceAssetSearchBar from './IotDeviceAssetSearchBar.vue'
import IotDeviceAssetTable from './IotDeviceAssetTable.vue'
import IotDeviceScopeSidebar from './IotDeviceScopeSidebar.vue'
import BatchDropdown from '@jetlinks-web-core/components/BatchDropdown/index.vue'
import { useIotDeviceAssetActions } from '../hooks/useIotDeviceAssetActions'
import { useIotDeviceAssetBulkActions } from '../hooks/useIotDeviceAssetBulkActions'
import { useIotDeviceAssetFilters } from '../hooks/useIotDeviceAssetFilters'
import { useIotDeviceGroupManagement } from '../hooks/useIotDeviceGroupManagement'
import { useIotDeviceAssetPresentation } from '../hooks/useIotDeviceAssetPresentation'
import { useIotDeviceScopeCounts } from '../hooks/useIotDeviceScopeCounts'
import { useIotDeviceAssetTable } from '../hooks/useIotDeviceAssetTable'
import { buildIotDeviceDetailPath, resolveIotProjectId } from '../hooks/useIotDeviceRouting'
import { useIotDeviceMeta } from '../hooks/useIotDeviceMeta'
import { reassignIotDevicesToArea } from '../hooks/iotDeviceAreaGroupBindings'
import { resolveSpaceAreaError } from '../services/shared/spaceAreaError'
import type { IotDevice } from '../types'
import type { IotAddDeviceCreatedPayload } from '../hooks/useIotAddDeviceDrawer'
import { useHomeAgentFeatureEntry } from '@jetlinks-web-core/layout/components/AiChat/useHomeAgentFeatureEntry'
import { DEVICE_ONBOARDING_CAPABILITY_ID } from '@device-manager-ui/agentCapabilities/deviceGuidance/homeAgentProvider'

const { t: $t } = useI18n()
const route = useRoute()
const router = useRouter()
const projectId = computed(() => resolveIotProjectId(route))
const { connectionStatusMeta } = useIotDeviceMeta()
const devices = ref<IotDevice[]>([])
const assignGroupOpen = ref(false)
const assignGroupSaving = ref(false)
const assignGroupError = ref('')
const assignAreaOpen = ref(false)
const assignAreaSaving = ref(false)
const assignAreaError = ref('')

const {
  filterTerms,
  filterFields,
  commonFilterFields,
  submittedTerms, areaOptions, groupOptions, spaceAreaSupported, scopeType, scopeId, reloadGroups,
  buildDeviceQueryTerms,
  handleFilterTermsUpdate,
  handleFilterSearch, handleScopeChange: changeScope,
} = useIotDeviceAssetFilters(projectId, devices, connectionStatusMeta, route, router, () => refreshTable(true))

const {
  totalDevices,
  loadError,
  tableParams,
  tablePagination,
  refreshTable,
  refreshKey,
  tableRequest,
} = useIotDeviceAssetTable(projectId, submittedTerms, buildDeviceQueryTerms, devices)

const {
  totalDeviceCount,
  areaDeviceCounts,
  groupDeviceCounts,
  unboundAreaDeviceCount,
  unassignedGroupDeviceCount,
  boundAreaDeviceCount,
  assignedGroupDeviceCount,
} = useIotDeviceScopeCounts(
  projectId, areaOptions, groupOptions, refreshKey, undefined, spaceAreaSupported,
)

const {
  deleteGroup,
  groupDialogError,
  groupDialogMode,
  groupDialogOpen,
  groupEditing,
  groupSaving,
  groupMoving,
  moveGroup,
  openCreateChildGroup,
  openCreateGroup,
  openEditGroup,
  saveGroup,
} = useIotDeviceGroupManagement({
  getActiveScope: () => ({ type: scopeType.value, id: scopeId.value }),
  reloadGroups,
  changeScope,
  getGroups: () => groupOptions.value,
})

const {
  deviceFormOpen,
  editingDevice,
  actionBusyId,
  openCreateDrawer,
  onDeviceCreated,
  onDeviceSaved,
  openEditDrawer,
  isDeviceDisabled,
  toggleDeviceEnabled,
  deleteDevice,
} = useIotDeviceAssetActions(devices, refreshTable)

useHomeAgentFeatureEntry(DEVICE_ONBOARDING_CAPABILITY_ID, () => {
  if (assignGroupOpen.value || assignAreaOpen.value || groupDialogOpen.value) return false
  return openCreateDrawer()
})

const presentation = useIotDeviceAssetPresentation(devices, connectionStatusMeta)

const {
  rowSelection,
  selectedRowKeys,
  selectedDevices,
  runningAction,
  clearSelection,
  toggleSelectedDevices,
} = useIotDeviceAssetBulkActions(devices, refreshTable)

// 下拉动作保留原有的选中校验和确认流程，只收敛顶部操作区的展示密度。
const batchActions = computed(() => {
  const selectedCount = selectedRowKeys.value.length
  const disabled = !selectedCount

  return [
    {
      key: 'enable',
      text: $t('IotDeviceList.action.batchEnable'),
      icon: 'PlayCircleOutlined',
      disabled,
      loading: runningAction.value === 'enable',
      popConfirm: {
        title: $t('IotDeviceList.confirm.batchEnable', { count: selectedCount }),
        okButtonProps: { loading: runningAction.value === 'enable' },
        onConfirm: () => toggleSelectedDevices('enable'),
      },
    },
    {
      key: 'disable',
      text: $t('IotDeviceList.action.batchDisable'),
      icon: 'StopOutlined',
      disabled,
      loading: runningAction.value === 'disable',
      popConfirm: {
        title: $t('IotDeviceList.confirm.batchDisable', { count: selectedCount }),
        okButtonProps: { loading: runningAction.value === 'disable' },
        onConfirm: () => toggleSelectedDevices('disable'),
      },
    },
    ...(spaceAreaSupported.value !== false ? [{
      key: 'assign-area',
      text: $t('IotDeviceList.action.assignArea'),
      icon: 'EnvironmentOutlined',
      disabled: disabled || spaceAreaSupported.value !== true,
      onClick: openAssignAreaModal,
    }] : []),
    {
      key: 'assign-group',
      text: $t('IotDeviceList.action.assignGroup'),
      icon: 'ApartmentOutlined',
      disabled,
      onClick: openAssignGroupModal,
    },
  ]
})

const {
  connectionStatusOf,
  productNameText,
  areaText,
  areaFullText,
  groupText,
  groupFullText,
} = presentation

const hasActiveFilters = computed(() => Boolean(scopeId.value) || submittedTerms.value.some(hasFilterValue))

function hasFilterValue(term: { value?: unknown; terms?: unknown }): boolean {
  if (Array.isArray(term.terms) && term.terms.some((item) => hasFilterValue(item as { value?: unknown; terms?: unknown }))) {
    return true
  }
  if (Array.isArray(term.value)) return term.value.some((item) => String(item ?? '').trim())
  return String(term.value ?? '').trim().length > 0
}

function deviceDetailPath(deviceId: string) {
  return buildIotDeviceDetailPath(projectId.value, deviceId, undefined, route)
}

function goToDetail(deviceId: string) {
  void router.push(deviceDetailPath(deviceId))
}

function handleDeviceCreated(payload: IotAddDeviceCreatedPayload | string) {
  const deviceId = typeof payload === 'string' ? payload : payload.deviceId
  onDeviceCreated()
  goToDetail(deviceId)
}

function handleScopeChange(scope: { type: 'area' | 'group'; id: string }) {
  clearSelection()
  changeScope(scope)
}

function confirmDeleteGroup(group: DeviceGroup) {
  Modal.confirm({
    title: $t('IotDeviceList.scope.deleteGroupTitle'),
    content: $t('IotDeviceList.scope.deleteGroupContent', { name: group.name }),
    okText: $t('IotDeviceList.scope.deleteGroup'),
    cancelText: $t('IotDeviceList.scope.cancel'),
    okType: 'danger',
    onOk: () => deleteGroup(group),
  })
}

watch([scopeType, scopeId], () => clearSelection())

function openAssignGroupModal() {
  assignGroupError.value = ''
  if (!selectedRowKeys.value.length) {
    onlyMessage($t('IotDeviceList.assignGroup.selectDeviceFirst'), 'warning')
    return
  }
  assignGroupOpen.value = true
}

function openAssignAreaModal() {
  assignAreaError.value = ''
  if (!selectedRowKeys.value.length) {
    onlyMessage($t('IotDeviceList.assignArea.selectDeviceFirst'), 'warning')
    return
  }
  assignAreaOpen.value = true
}

async function assignSelectedDevicesToArea(areaId: string) {
  if (!selectedDevices.value.length) {
    assignAreaError.value = $t('IotDeviceList.assignArea.selectDeviceFirst')
    return
  }

  assignAreaSaving.value = true
  assignAreaError.value = ''
  try {
    await reassignIotDevicesToArea(areaId, selectedDevices.value.map((device) => ({
      id: device.id,
      name: device.name,
      productName: productNameText(device),
      state: device.status,
    })))
    onlyMessage($t('IotDeviceList.assignArea.success', { count: selectedDevices.value.length }))
    assignAreaOpen.value = false
    clearSelection()
    refreshTable()
  } catch (error) {
    assignAreaError.value = ''
    onlyMessage(resolveSpaceAreaError(error) || $t('IotDeviceList.assignArea.failed'), 'error')
  } finally {
    assignAreaSaving.value = false
  }
}

async function assignSelectedDevicesToGroup(group: DeviceGroup) {
  if (!selectedRowKeys.value.length) {
    assignGroupError.value = $t('IotDeviceList.assignGroup.selectDeviceFirst')
    return
  }

  assignGroupSaving.value = true
  assignGroupError.value = ''
  try {
    await bindDeviceGroupDevices_api(group.id, selectedRowKeys.value)
    onlyMessage($t('IotDeviceList.assignGroup.success', {
      count: selectedRowKeys.value.length,
      name: group.name,
    }))
    assignGroupOpen.value = false
    clearSelection()
    refreshTable()
  } catch (error) {
    assignGroupError.value = error instanceof Error
      ? error.message
      : $t('IotDeviceList.assignGroup.failed')
    onlyMessage(assignGroupError.value, 'error')
  } finally {
    assignGroupSaving.value = false
  }
}

const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()
</script>

<style scoped src="../styles/device-list-view.less" lang="less"></style>
