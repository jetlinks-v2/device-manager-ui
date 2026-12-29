import { useDeviceRequestSession } from '../hooks/useDeviceRequestSession'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { queryProjectSpaceAreaSettings_api } from '@device-manager-ui/api/spaceArea'
import { buildAreaTreeData, type AreaTreeNode } from '../hooks/iotAreaTreeOptions'

export type IotDeviceAssignAreaModalProps = {
  open: boolean
  projectId: string
  saving?: boolean
  error?: string
  selectedDeviceCount: number
}
export type IotDeviceAssignAreaModalEvents = {
  (event: 'save', areaId: string): void
  (event: 'update:open', value: boolean): void
}

/** 管理设备AssignAreaModal的响应式展示状态与交互。 */
export function useIotDeviceAssignAreaModal(
  props: Readonly<IotDeviceAssignAreaModalProps>,
  emit: IotDeviceAssignAreaModalEvents,
) {
  const { t: $t } = useI18n()
  const request = useDeviceRequestSession(() => $t('IotDeviceList.assignArea.loadFailed'))
  const { loading } = request
  const selectedAreaId = ref('')
  const areaTreeData = ref<AreaTreeNode[]>([])
  const formError = ref('')
  const visibleError = computed(() => formError.value || request.error.value || props.error || '')
  watch(
    [() => props.open, () => props.projectId],
    ([open]) => {
      request.invalidate()
      selectedAreaId.value = ''
      formError.value = ''
      areaTreeData.value = []
      if (open) void loadAreas()
    },
    { immediate: true, flush: 'sync' },
  )
  async function loadAreas() {
    if (!props.projectId) {
      formError.value = $t('IotDeviceList.assignArea.loadFailed')
      return
    }
    const id = props.projectId
    await request.run(
      () => queryProjectSpaceAreaSettings_api(id),
      (settings) => {
        areaTreeData.value = buildAreaTreeData(settings.areas)
      },
    )
  }
  function handleOk() {
    if (!props.open || loading.value || props.saving) return
    if (!selectedAreaId.value) {
      formError.value = $t('IotDeviceList.assignArea.selectRequired')
      return
    }
    formError.value = ''
    emit('save', selectedAreaId.value)
  }
  return { $t, loading, selectedAreaId, areaTreeData, formError, visibleError, handleOk }
}
