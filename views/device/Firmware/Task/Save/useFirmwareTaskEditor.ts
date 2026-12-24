import { computed, onScopeDispose, ref, watch, type PropType, type ExtractPropTypes, type SetupContext } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { useAuthStore } from '@jetlinks-web-core/store'
import { saveTask } from '@device-manager-ui/api/firmware'
import { getDeviceNumber } from '@device-manager-ui/api/instance'
import { isFirmwareApiSuccess } from '../../firmwareShared'
import type { FirmwareTaskDraft, FirmwareTaskRecord } from '../firmwareTaskTypes'

export const FirmwareTaskEditorProps = {
  data: { type: Object as PropType<FirmwareTaskRecord>, default: () => ({}) },
  firmwareId: { type: String, default: '' },
  productId: { type: String, default: '' },
} as const
export type FirmwareTaskEditorProps = ExtractPropTypes<typeof FirmwareTaskEditorProps>
export type FirmwareTaskEditorEvents = ['change']

/** 升级任务草稿在确认时提交，设备计数与保存结果均限制在当前产品会话。 */
export function useFirmwareTaskEditor(props: Readonly<FirmwareTaskEditorProps>, emit: SetupContext<FirmwareTaskEditorEvents>['emit']) {
  const { t: $t } = useI18n()
  const authStore = useAuthStore()
  const formRef = ref<FormInstance>()
  const deviceNumber = ref<number>()
  const countLoading = ref(false)
  const countFailed = ref(false)
  const loading = ref(false)
  const failed = ref(false)

  const empty = (): FirmwareTaskDraft => ({
    name: '',
    mode: undefined,
    responseTimeoutSeconds: undefined,
    timeoutSeconds: undefined,
    releaseType: 'all',
    terms: undefined,
    description: '',
  })
  const formData = ref(empty())
  const view = computed(() => !!props.data.view)
  let version = 0
  let countVersion = 0
  let disposed = false

  const rules = computed<Record<string, Rule[]>>(() => ({
    name: [
      { required: true, message: $t('Save.index.646914-6') },
      { max: 64, message: $t('Save.index.646914-21') },
    ],
    mode: [{ required: true, message: $t('Save.index.646914-10') }],
    responseTimeoutSeconds: [{ required: true, message: $t('Save.index.646914-12') }],
    timeoutSeconds: [{ required: true, message: $t('Save.index.646914-15') }],
    releaseType: [{ required: true }],
    description: [{ max: 200, message: $t('Save.index.646914-23') }],
  }))

  async function validatorDevice(_rule: Rule, value: unknown) {
    if (!value) throw new Error($t('Save.index.646914-22'))
  }

  function filterOption(input: string, option?: object) {
    return !!option && 'label' in option && typeof option.label === 'string' && option.label.toLowerCase().includes(input.toLowerCase())
  }

  function changeShareCluster() {
    formData.value.terms = undefined
  }

  function handleCancel() {
    version++
    emit('change', false)
  }

  async function loadDeviceCount() {
    const id = props.productId
    const current = ++countVersion
    deviceNumber.value = undefined
    countFailed.value = false
    if (!id) {
      countLoading.value = false
      return
    }
    countLoading.value = true
    try {
      const response = (await getDeviceNumber({
        terms: [{ column: 'productId', value: id }],
      })) as { status?: number; success?: boolean; result?: number }
      if (disposed || current !== countVersion || id !== props.productId) return
      if (!isFirmwareApiSuccess(response)) throw new Error('firmware-device-count')
      deviceNumber.value = typeof response.result === 'number' ? response.result : 0
    } catch {
      if (!disposed && current === countVersion) countFailed.value = true
    } finally {
      if (!disposed && current === countVersion) countLoading.value = false
    }
  }

  async function onSubmit() {
    if (loading.value) return
    if (!authStore.hasPermission('device/Firmware:add')) {
      onlyMessage($t('Firmware.common.noPermission'), 'error')
      return
    }
    const current = version
    loading.value = true
    failed.value = false
    try {
      let fields: Record<string, unknown> | undefined
      try {
        fields = await formRef.value?.validate()
      } catch {
        return
      }
      if (disposed || current !== version) return
      if (!authStore.hasPermission('device/Firmware:add')) {
        onlyMessage($t('Firmware.common.noPermission'), 'error')
        return
      }
      if (formData.value.releaseType === 'all') {
        if (countLoading.value) {
          onlyMessage($t('Firmware.device.loadingCount'), 'info')
          return
        }
        if (countFailed.value) {
          onlyMessage($t('Firmware.device.loadFailed'), 'error')
          return
        }
        if (!deviceNumber.value) {
          onlyMessage($t('Save.index.646914-25'), 'error')
          return
        }
      }
      const response = (await saveTask({
        ...fields,
        firmwareId: props.firmwareId,
        productId: props.productId,
      })) as { status?: number; success?: boolean; message?: string }
      if (disposed || current !== version) return
      if (!isFirmwareApiSuccess(response)) {
        throw new Error(response?.message || 'firmware-task-save')
      }
      emit('change', true)
    } catch (error) {
      if (!disposed && current === version) {
        failed.value = true
        const message = error instanceof Error && error.message !== 'firmware-task-save' ? error.message : ''
        if (message) onlyMessage(message, 'error')
      }
    } finally {
      if (!disposed && current === version) loading.value = false
    }
  }

  function handleOk() {
    if (view.value) emit('change', false)
    else return onSubmit()
  }

  watch(() => props.data, (data) => {
    version++
    loading.value = false
    const selected = data.terms || (data.deviceId?.length ? [{ column: 'id', termType: 'in', value: data.deviceId }] : undefined)
    formData.value = data.id
      ? {
        ...empty(),
        ...data,
        mode: data.mode?.value,
        releaseType: selected ? 'part' : 'all',
        terms: selected,
        name: data.name || '',
        description: data.description || '',
      }
      : empty()
  }, { immediate: true })

  watch(() => props.productId, () => {
    void loadDeviceCount()
  }, { immediate: true })

  onScopeDispose(() => {
    disposed = true
    version++
    countVersion++
  })

  return {
    $t,
    formRef,
    deviceNumber,
    countLoading,
    countFailed,
    loadDeviceCount,
    loading,
    failed,
    view,
    formData,
    rules,
    validatorDevice,
    filterOption,
    handleOk,
    handleCancel,
    changeShareCluster,
  }
}
