import { createReusableTemplate } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { Modal } from 'ant-design-vue'
import { onlyMessage } from '@jetlinks-web/utils'
import { bindDeviceGroupDevices_api, type DeviceGroup } from '@device-manager-ui/api/deviceGroup'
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

/**
 * 设备资产页面会话拥有当前项目的筛选、表格、选择集和批量动作状态，列表请求由表格 Hook 触发，
 * 赋值与批量提交由并列领域 Hook 完成。项目、范围或选择变化会使旧结果和选择失效，弹窗关闭与停用
 * 由子会话释放在途动作，页面只组合统一组件库视图并转发结果。
 */
export function useIotDeviceAssetListView() {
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
    submittedTerms,
    areaOptions,
    groupOptions,
    spaceAreaSupported,
    scopeType,
    scopeId,
    reloadGroups,
    buildDeviceQueryTerms,
    handleFilterTermsUpdate,
    handleFilterSearch,
    handleScopeChange: changeScope,
  } = useIotDeviceAssetFilters(projectId, devices, connectionStatusMeta, route, router, () => refreshTable(true))
  const { loadError, tableParams, refreshTable, refreshKey, tableRequest } = useIotDeviceAssetTable(
    projectId,
    submittedTerms,
    buildDeviceQueryTerms,
    devices,
  )
  const {
    totalDeviceCount,
    areaDeviceCounts,
    groupDeviceCounts,
    unboundAreaDeviceCount,
    unassignedGroupDeviceCount,
    boundAreaDeviceCount,
    assignedGroupDeviceCount,
  } = useIotDeviceScopeCounts(projectId, areaOptions, groupOptions, refreshKey, undefined, spaceAreaSupported)
  const {
    canAddGroup,
    canUpdateGroup,
    canDeleteGroup,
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
  const { rowSelection, selectedRowKeys, selectedDevices, runningAction, clearSelection, toggleSelectedDevices } =
    useIotDeviceAssetBulkActions(devices, refreshTable)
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
      ...(spaceAreaSupported.value !== false
        ? [
            {
              key: 'assign-area',
              text: $t('IotDeviceList.action.assignArea'),
              icon: 'EnvironmentOutlined',
              disabled: disabled || spaceAreaSupported.value !== true,
              onClick: openAssignAreaModal,
            },
          ]
        : []),
      {
        key: 'assign-group',
        text: $t('IotDeviceList.action.assignGroup'),
        icon: 'ApartmentOutlined',
        disabled,
        onClick: openAssignGroupModal,
      },
    ]
  })
  const { connectionStatusOf, productNameText, areaText, areaFullText, groupText, groupFullText } = presentation
  function hasFilterValue(term: { value?: unknown; terms?: unknown }): boolean {
    if (
      Array.isArray(term.terms) &&
      term.terms.some((item) => hasFilterValue(item as { value?: unknown; terms?: unknown }))
    ) {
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
    if (!canDeleteGroup.value) return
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
    if (assignAreaSaving.value) return
    if (!selectedDevices.value.length) {
      assignAreaError.value = $t('IotDeviceList.assignArea.selectDeviceFirst')
      return
    }

    assignAreaSaving.value = true
    assignAreaError.value = ''
    try {
      await reassignIotDevicesToArea(
        areaId,
        selectedDevices.value.map((device) => ({
          id: device.id,
          name: device.name,
          productName: productNameText(device),
          state: device.status,
        })),
      )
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
    if (assignGroupSaving.value) return
    if (!selectedRowKeys.value.length) {
      assignGroupError.value = $t('IotDeviceList.assignGroup.selectDeviceFirst')
      return
    }

    assignGroupSaving.value = true
    assignGroupError.value = ''
    try {
      await bindDeviceGroupDevices_api(group.id, selectedRowKeys.value)
      onlyMessage(
        $t('IotDeviceList.assignGroup.success', {
          count: selectedRowKeys.value.length,
          name: group.name,
        }),
      )
      assignGroupOpen.value = false
      clearSelection()
      refreshTable()
    } catch (error) {
      assignGroupError.value = error instanceof Error ? error.message : $t('IotDeviceList.assignGroup.failed')
      onlyMessage(assignGroupError.value, 'error')
    } finally {
      assignGroupSaving.value = false
    }
  }
  const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()
  return {
    $t,
    projectId,
    devices,
    assignGroupOpen,
    assignGroupSaving,
    assignGroupError,
    assignAreaOpen,
    assignAreaSaving,
    assignAreaError,
    filterTerms,
    filterFields,
    commonFilterFields,
    submittedTerms,
    areaOptions,
    groupOptions,
    spaceAreaSupported,
    scopeType,
    scopeId,
    handleFilterTermsUpdate,
    handleFilterSearch,
    loadError,
    tableParams,
    tableRequest,
    refreshTable,
    totalDeviceCount,
    areaDeviceCounts,
    groupDeviceCounts,
    unboundAreaDeviceCount,
    unassignedGroupDeviceCount,
    boundAreaDeviceCount,
    assignedGroupDeviceCount,
    canAddGroup,
    canUpdateGroup,
    canDeleteGroup,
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
    deviceFormOpen,
    editingDevice,
    actionBusyId,
    openCreateDrawer,
    onDeviceSaved,
    openEditDrawer,
    isDeviceDisabled,
    toggleDeviceEnabled,
    deleteDevice,
    rowSelection,
    selectedRowKeys,
    batchActions,
    connectionStatusOf,
    productNameText,
    areaText,
    areaFullText,
    groupText,
    groupFullText,
    hasFilterValue,
    goToDetail,
    handleDeviceCreated,
    handleScopeChange,
    confirmDeleteGroup,
    assignSelectedDevicesToArea,
    assignSelectedDevicesToGroup,
    DefineEmptyCreate,
    EmptyCreateButton,
  }
}
