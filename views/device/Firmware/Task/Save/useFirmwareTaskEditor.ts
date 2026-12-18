import { computed, onScopeDispose, ref, watch, type PropType, type ExtractPropTypes, type SetupContext } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { saveTask } from '@device-manager-ui/api/firmware'
import { getDeviceNumber } from '@device-manager-ui/api/instance'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import type { FirmwareTaskDraft, FirmwareTaskRecord } from '../firmwareTaskTypes'
export const FirmwareTaskEditorProps = { data: { type: Object as PropType<FirmwareTaskRecord>, default: () => ({}) }, firmwareId: { type: String, default: '' }, productId: { type: String, default: '' } } as const
export type FirmwareTaskEditorProps = ExtractPropTypes<typeof FirmwareTaskEditorProps>
export type FirmwareTaskEditorEvents = ['change']

/** 升级任务草稿在确认时提交，设备计数与保存结果均限制在当前产品会话。 */
export function useFirmwareTaskEditor(props: Readonly<FirmwareTaskEditorProps>, emit: SetupContext<FirmwareTaskEditorEvents>['emit']) {
  const { t: $t } = useI18n(), formRef = ref<FormInstance>(), deviceNumber = ref<number>(), loading = ref(false), failed = ref(false)
  const empty = (): FirmwareTaskDraft => ({ name: '', mode: undefined, responseTimeoutSeconds: undefined, timeoutSeconds: undefined, releaseType: 'all', terms: undefined, description: '' })
  const formData = ref(empty()), view = computed(() => !!props.data.view)
  let version = 0, countVersion = 0, disposed = false
  const rules = computed<Record<string, Rule[]>>(() => ({ name: [{ required: true, message: $t('Save.index.646914-6') }, { max: 64, message: $t('Save.index.646914-21') }], mode: [{ required: true, message: $t('Save.index.646914-10') }], responseTimeoutSeconds: [{ required: true, message: $t('Save.index.646914-12') }], timeoutSeconds: [{ required: true, message: $t('Save.index.646914-15') }], releaseType: [{ required: true }], description: [{ max: 200, message: $t('Save.index.646914-23') }] }))
  async function validatorDevice(_rule: Rule, value: unknown) { if (!value) throw new Error($t('Save.index.646914-22')) }
  function filterOption(input: string, option?: object) { return !!option && 'label' in option && typeof option.label === 'string' && option.label.toLowerCase().includes(input.toLowerCase()) }
  function changeShareCluster() { formData.value.terms = undefined }
  function handleCancel() { version++; emit('change', false) }
  async function onSubmit() {
    if (loading.value) return
    const current = version
    loading.value = true; failed.value = false
    try {
      let fields: Record<string, unknown> | undefined
      try { fields = await formRef.value?.validate() } catch { return }
      if (disposed || current !== version) return
      if (formData.value.releaseType === 'all' && !deviceNumber.value) { onlyMessage($t('Save.index.646914-25'), 'error'); return }
      const response = await saveTask({ ...fields, firmwareId: props.firmwareId, productId: props.productId })
      if (disposed || current !== version) return
      if (!response.success) throw new Error('firmware-task-save')
      emit('change', true)
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.value = false }
  }
  function handleOk() { if (view.value) emit('change', false); else return onSubmit() }
  watch(() => props.data, data => {
    version++; loading.value = false
    const selected = data.terms || (data.deviceId?.length ? [{ column: 'id', termType: 'in', value: data.deviceId }] : undefined)
    formData.value = data.id ? { ...empty(), ...data, mode: data.mode?.value, releaseType: selected ? 'part' : 'all', terms: selected, name: data.name || '', description: data.description || '' } : empty()
  }, { immediate: true })
  watch(() => props.productId, async id => {
    const current = ++countVersion
    deviceNumber.value = undefined
    if (!id) return
    try { const response = await getDeviceNumber({ terms: [{ column: 'productId', value: id }] }); if (!disposed && current === countVersion && id === props.productId && response.status === 200) deviceNumber.value = response.result }
    catch { if (!disposed && current === countVersion) failed.value = true }
  }, { immediate: true })
  onScopeDispose(() => { disposed = true; version++; countVersion++ })
  return { $t, formRef, deviceNumber, loading, failed, view, formData, rules, validatorDevice, filterOption, handleOk, handleCancel, changeShareCluster }
}
