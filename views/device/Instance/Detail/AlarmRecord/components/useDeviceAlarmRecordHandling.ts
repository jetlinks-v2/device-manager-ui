import { computed, onScopeDispose, reactive, ref, watch, type PropType, type ExtractPropTypes, type SetupContext } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { handleLog, handlePreconditioning } from '@device-manager-ui/api/rule-engine/log'
import { onlyMessage } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'
interface HandledAlarm { id?: string; alarmConfigId?: string; alarmTime?: string | number }
export const DeviceAlarmRecordHandlingProps = { data: Object as PropType<HandledAlarm>, solveType: { type: String, default: 'handle' }, handleDes: { type: String, default: '' }, goal: { type: String, default: '' } } as const
export type DeviceAlarmRecordHandlingProps = ExtractPropTypes<typeof DeviceAlarmRecordHandlingProps>
export type DeviceAlarmRecordHandlingEvents = ['closeSolve', 'refresh']

/** 告警处理草稿独立，提交锁覆盖验证，读取态只关闭而不写接口。 */
export function useDeviceAlarmRecordHandling(props: Readonly<DeviceAlarmRecordHandlingProps>, emit: SetupContext<DeviceAlarmRecordHandlingEvents>['emit']) {
  const { t: $t } = useI18n(), loading = ref(false), formRef = ref<FormInstance>(), failed = ref(false)
  const form = reactive({ describe: '' })
  let disposed = false, version = 0
  const rules = computed<Record<string, Rule[]>>(() => ({ describe: [{ required: true, message: $t('components.SolveComponent.037595-2') }] }))
  function handleCancel() { version++; emit('closeSolve') }
  async function handleSave() {
    if (props.solveType === 'view') { handleCancel(); return }
    const id = props.data?.id, current = version
    if (loading.value || !id) return
    loading.value = true; failed.value = false
    try {
      try { await formRef.value?.validate() } catch { return }
      if (disposed || current !== version) return
      const params = { describe: form.describe, type: 'user', state: 'normal', alarmRecordId: id, alarmConfigId: props.data?.alarmConfigId || '', alarmTime: props.data?.alarmTime ?? '' }
      const response = props.goal ? await handlePreconditioning(params) : await handleLog(params)
      if (disposed || current !== version || props.data?.id !== id) return
      if (response.status !== 200) throw new Error('alarm-handle')
      onlyMessage($t('components.SolveComponent.037595-3')); emit('refresh')
    } catch { if (!disposed && current === version) { failed.value = true; onlyMessage($t('components.SolveComponent.037595-4'), 'error') } }
    finally { if (!disposed && current === version) loading.value = false }
  }
  watch(() => [props.data?.id, props.solveType, props.handleDes], () => { version++; form.describe = props.solveType === 'view' ? props.handleDes : ''; loading.value = false }, { immediate: true })
  onScopeDispose(() => { disposed = true; version++ })
  return { $t, loading, formRef, rules, form, handleCancel, handleSave, failed }
}
