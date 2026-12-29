import { useDeviceRequestSession } from '../hooks/useDeviceRequestSession'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { queryDeviceGroupDetailList_api, type DeviceGroup } from '@device-manager-ui/api/deviceGroup'
import { buildDeviceGroupTreeData, type DeviceGroupTreeNode } from '../hooks/iotDeviceGroupTreeOptions'

export type IotDeviceAssignGroupModalProps = {
  open: boolean
  saving?: boolean
  error?: string
  selectedDeviceCount: number
}
export type IotDeviceAssignGroupModalEvents = {
  (event: 'save', group: DeviceGroup): void
  (event: 'update:open', value: boolean): void
}

/** 管理设备AssignGroupModal的响应式展示状态与交互。 */
export function useIotDeviceAssignGroupModal(
  props: Readonly<IotDeviceAssignGroupModalProps>,
  emit: IotDeviceAssignGroupModalEvents,
) {
  const { t: $t } = useI18n()
  const request = useDeviceRequestSession(() => $t('IotDeviceList.assignGroup.loadFailed'))
  const { loading } = request
  const groups = ref<DeviceGroup[]>([])
  const selectedGroupId = ref('')
  const groupTreeData = ref<DeviceGroupTreeNode[]>([])
  const formError = ref('')
  const visibleError = computed(() => formError.value || request.error.value || props.error || '')
  watch(
    () => props.open,
    (open) => {
      request.invalidate()
      selectedGroupId.value = ''
      formError.value = ''
      groups.value = []
      groupTreeData.value = []
      if (open) void loadGroups()
    },
    { immediate: true, flush: 'sync' },
  )
  async function loadGroups() {
    await request.run(
      () => queryDeviceGroupDetailList_api(),
      (data) => {
        groups.value = data
        groupTreeData.value = buildDeviceGroupTreeData(data)
      },
    )
  }
  function handleOk() {
    if (!props.open || loading.value || props.saving) return
    const group = groups.value.find((item) => item.id === selectedGroupId.value)
    if (!group) {
      formError.value = $t('IotDeviceList.assignGroup.selectRequired')
      return
    }
    formError.value = ''
    emit('save', group)
  }
  return { $t, loading, selectedGroupId, groupTreeData, formError, visibleError, handleOk }
}
