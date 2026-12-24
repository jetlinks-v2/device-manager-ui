import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { cloneDeep } from 'lodash-es'
import type { Rule } from 'ant-design-vue/es/form'
import { updateDeviceBasicInfo_api } from '@device-manager-ui/api/device'
import { queryDeviceGroupDetailList_api, type DeviceGroup } from '@device-manager-ui/api/deviceGroup'
import { existsDeviceSpaceAreaSupport_api, queryProjectSpaceAreaSettings_api } from '@device-manager-ui/api/spaceArea'
import type { ProjectArea } from '@device-manager-ui/modules/defaults/types'
import { buildAreaTreeData, isSelectableDeviceArea, mergeDeviceBoundAreas } from './iotAreaTreeOptions'
import { buildDeviceGroupTreeData } from './iotDeviceGroupTreeOptions'
import { saveIotDeviceAreaGroupBindings } from './iotDeviceAreaGroupBindings'
import { isForbiddenRequest } from '../services/shared/requestError'
import type { IotDevice } from '../types'

export type IotEditDeviceDrawerProps = {
  open: boolean
  allowed?: boolean
  projectId: string
  device: IotDevice | null
}

type IotEditDeviceDrawerHandlers = {
  updateOpen: (value: boolean) => void
  saved: (deviceId: string) => void
}

export function useIotEditDeviceDrawer(props: IotEditDeviceDrawerProps, handlers: IotEditDeviceDrawerHandlers) {
  const { t: $t } = useI18n()
  const busy = ref(false)
  const errorMessage = ref('')
  const areaOptions = ref<ProjectArea[]>([])
  const groupOptions = ref<DeviceGroup[]>([])
  const spaceAreaSupported = ref<boolean>()
  const formRef = ref<{
    validate?: () => Promise<unknown>
    clearValidate?: () => void
  } | null>(null)

  const form = reactive({
    id: '',
    name: '',
    areaId: '',
    area: '',
    groupId: [] as string[],
    description: '',
    imageUrl: '',
    i18nMessages: {} as Record<string, Record<string, string>>,
  })

  const formRules = computed<Record<string, Rule[]>>(() => ({
    name: [{ required: true, message: $t('IotDeviceList.add.nameRequired'), trigger: 'blur' }],
    areaId: [{
      validator: async (_rule, value) => {
        const areaId = String(value || '')
        // 当前不可见区域只用于回显；保持原绑定时不应阻止保存其他基础信息。
        if (areaId && areaId !== props.device?.areaId && !isSelectableDeviceArea(selectableAreas.value, areaId)) {
          throw new Error($t('IotDeviceList.add.areaLevelRequired'))
        }
      },
      trigger: 'change',
    }],
  }))

  const selectableAreas = computed(() => mergeDeviceBoundAreas(areaOptions.value, [{
    areaId: form.areaId,
    area: form.area,
  }], props.projectId))
  const areaTreeData = computed(() => buildAreaTreeData(selectableAreas.value))
  const groupTreeData = computed(() => buildDeviceGroupTreeData(groupOptions.value))

  function fillForm(device: IotDevice | null) {
    form.id = device?.id || ''
    form.name = device?.name && device.name !== '--' ? device.name : ''
    form.areaId = device?.areaId || ''
    form.area = device?.area && device.area !== '--' ? device.area : ''
    form.groupId = resolveGroupIds(device)
    form.description = device?.summary && device.summary !== '--' ? device.summary : ''
    form.imageUrl = device?.imageUrl || ''
    form.i18nMessages = cloneDeep(device?.i18nMessages ?? {})
    errorMessage.value = ''
    busy.value = false
    void nextTick(() => formRef.value?.clearValidate?.())
  }

  function onAreaChange() {
    const area = selectableAreas.value.find((item) => item.id === form.areaId)
    form.area = area?.name ?? ''
  }

  function syncAreaByName() {
    if (form.areaId || !form.area) return
    const area = selectableAreas.value.find((item) => item.name === form.area)
    if (area) form.areaId = area.id
  }

  function findGroupIdByName(name?: string) {
    if (!name) return ''
    return groupOptions.value.find((group) => group.name === name)?.id ?? ''
  }

  function findGroupNameById(id?: string) {
    if (!id) return ''
    return groupOptions.value.find((group) => group.id === id)?.name ?? ''
  }

  function resolveGroupIds(device: IotDevice | null) {
    const ids = [
      ...(device?.groupBindings ?? []).map((group) => group.id),
      device?.groupId,
      findGroupIdByName(device?.groupName || device?.scenario),
    ].filter((id): id is string => Boolean(id))
    return [...new Set(ids)]
  }

  function findGroupNamesByIds(ids: string[]) {
    return ids.map((id) => findGroupNameById(id)).filter(Boolean)
  }

  let session = 0
  const optionsLoading = ref(false)
  const optionsFailed = ref(false)
  async function loadOptions() {
    const device = props.device, projectId = props.projectId, owner = session
    if (!props.open || !device || optionsLoading.value || busy.value) return
    const initialGroups = resolveGroupIds(device)
    optionsFailed.value = false
    errorMessage.value = ''
    optionsLoading.value = true
    try {
      const supported = await existsDeviceSpaceAreaSupport_api()
      if (owner !== session) return
      if (supported === undefined) throw new Error()
      spaceAreaSupported.value = supported
      const [areaSettings, groups] = await Promise.all([
        supported ? queryProjectSpaceAreaSettings_api(projectId) : Promise.resolve({ areas: [] }),
        queryDeviceGroupDetailList_api(),
      ])
      if (owner !== session) return
      areaOptions.value = areaSettings.areas
      groupOptions.value = groups
      syncAreaByName()
      if (initialGroups.length === form.groupId.length && initialGroups.every((id, index) => form.groupId[index] === id)) {
        form.groupId = resolveGroupIds(device)
      }
    } catch {
      if (owner === session) optionsFailed.value = true
    } finally {
      if (owner === session) optionsLoading.value = false
    }
  }
  watch([() => props.open, () => props.device, () => props.projectId], ([open, device], _, onCleanup) => {
    session++
    onCleanup(() => { session++ })
    busy.value = optionsLoading.value = optionsFailed.value = false
    if (!open || !device) return
    areaOptions.value = []
    groupOptions.value = []
    spaceAreaSupported.value = undefined
    fillForm(device)
    void loadOptions()
  }, { immediate: true })

  function onUpdateOpen(value: boolean) {
    if (!busy.value) handlers.updateOpen(value)
  }

  function onClose() {
    onUpdateOpen(false)
  }

  const canSubmit = () => props.allowed !== false
  async function onSubmit() {
    const device = props.device
    if (!canSubmit() || !props.open || !device || busy.value || optionsLoading.value || optionsFailed.value) return
    const owner = session
    const current = () => owner === session && props.open && props.device === device
    busy.value = true
    errorMessage.value = ''
    try {
      try {
        await formRef.value?.validate?.()
      } catch {
        return
      }
      if (!canSubmit() || !current()) return
      // 两次写入属于同一设备。回执到达时弹窗可能已被外部路由替换。
      const { id, productName, status, areaId: previousAreaId } = device
      const draft = cloneDeep(form)
      const previousGroupIds = resolveGroupIds(device)
      const savedDevice = await updateDeviceBasicInfo_api({
        id,
        projectId: device.projectId || props.projectId,
        productKey: device.productId || device.productKey,
        productName: productName && productName !== '--' ? productName : undefined,
        productDeviceType: device.deviceTypeValue || undefined,
        name: draft.name,
        areaId: draft.areaId,
        area: draft.area,
        scenario: findGroupNamesByIds(draft.groupId)[0],
        description: draft.description,
        imageUrl: draft.imageUrl,
        i18nMessages: draft.i18nMessages,
      })
      await saveIotDeviceAreaGroupBindings({
        deviceId: id,
        deviceName: draft.name,
        productName: savedDevice.productName || productName,
        state: savedDevice.status || status,
        areaId: draft.areaId,
        previousAreaId: previousAreaId || '',
        groupIds: draft.groupId,
        previousGroupIds,
      })
      if (!current()) return
      handlers.updateOpen(false)
      handlers.saved(id)
    } catch (error) {
      if (current() && !isForbiddenRequest(error)) {
        errorMessage.value = error instanceof Error ? error.message : $t('IotDeviceDetail.detail.saveFailed')
      }
    } finally {
      if (owner === session) busy.value = false
    }
  }

  return {
    busy,
    optionsLoading,
    optionsFailed,
    loadOptions,
    errorMessage,
    formRef,
    form,
    formRules,
    areaTreeData,
    groupTreeData,
    spaceAreaSupported,
    onAreaChange,
    onUpdateOpen,
    onClose,
    onSubmit,
  }
}
