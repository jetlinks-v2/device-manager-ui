import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { useAuthStore } from '@jetlinks-web-core/store'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import { useDeviceRequestSession } from '../../hooks/useDeviceRequestSession'
import type { DeviceAlarmRecord, DevicePageResponse } from './deviceDetailRecords'

export interface IotDeviceAlarmHandleModalProps {
  open: boolean
  record?: DeviceAlarmRecord | null
  readonly?: boolean
}
export interface IotDeviceAlarmHandleModalEvents {
  (event: 'update:open', value: boolean): void
  (event: 'success'): void
}

/** 处理说明草稿归属弹窗，查询和提交使用独立会话，关闭后不再回写或通知父页面。 */
export function useIotDeviceAlarmHandleModal(
  props: Readonly<IotDeviceAlarmHandleModalProps>,
  emit: IotDeviceAlarmHandleModalEvents,
) {
  const { t: $t } = useI18n()
  const authStore = useAuthStore()
  const history = useDeviceRequestSession(() => $t('UnifiedDeviceList.loadFailed'))
  const submission = useDeviceRequestSession(() => $t('UnifiedDeviceList.loadFailed'))
  const loading = computed(() => history.loading.value || submission.loading.value)
  const error = computed(() => history.error.value || submission.error.value)
  const formRef = ref<{ validate?: () => Promise<void> }>()
  const form = reactive({ describe: '' })
  const title = computed(() => (props.readonly ? $t('DeviceAlarm.record.detail') : $t('DeviceAlarm.record.handle')))
  const rules = computed(() => ({
    describe: [{ required: !props.readonly, message: $t('DeviceAlarm.record.handleDescriptionPlaceholder') }],
  }))

  async function loadLatestHandleDescription() {
    const id = String(props.record?.id ?? '')
    if (!id) return
    await history.run<DevicePageResponse<{ description?: string; describe?: string }>>(
      async () => {
        const response = await iotDeviceDetailRealApi.queryAlarmHandleHistory(id, {
          sorts: [{ name: 'handleTime', order: 'desc' }],
          terms: [{ column: 'alarmRecordId', termType: 'eq', value: id }],
        })
        if (response?.success === false || (response?.status !== undefined && response.status !== 200)) {
          throw new Error(response?.message || $t('UnifiedDeviceList.loadFailed'))
        }
        return response
      },
      (response) => {
        const result = response.result
        const row = Array.isArray(result) ? result[0] : result?.data?.[0]
        form.describe = row?.description || row?.describe || ''
      },
    )
  }

  async function handleSubmit() {
    if (!props.open || loading.value) return
    if (props.readonly) {
      close()
      return
    }
    if (!authStore.hasPermission('rule-engine/Alarm/Log:action')) return
    // 在校验前占用提交会话，连续点击只会执行一次验证和处理接口。
    await submission.run(
      async (signal) => {
        await formRef.value?.validate?.()
        if (!props.open || signal.aborted) return false
        const record = props.record ?? {}
        const res = await iotDeviceDetailRealApi.handleAlarmByDevice({
          describe: form.describe,
          type: 'user',
          state: 'normal',
          alarmRecordId: record.id || '',
          alarmConfigId: record.alarmConfigId || '',
          alarmTime: record.alarmTime || '',
        })
        if (res && (res.success === false || (res.status !== undefined && res.status !== 200))) {
          throw new Error(res.message || $t('UnifiedDeviceList.loadFailed'))
        }
        return true
      },
      (accepted) => {
        if (!accepted) return
        message.success($t('DeviceAlarm.record.handleSuccess'))
        emit('success')
        emit('update:open', false)
      },
    )
  }
  function retryHistory() {
    if (!props.open || !props.readonly || loading.value) return
    void loadLatestHandleDescription()
  }
  function close() {
    if (loading.value && !props.readonly) return
    emit('update:open', false)
  }
  watch(
    [() => props.open, () => props.record?.id, () => props.readonly],
    ([open]) => {
      history.invalidate()
      submission.invalidate()
      form.describe = ''
      if (open && props.readonly) void loadLatestHandleDescription()
    },
    { immediate: true, flush: 'sync' },
  )
  return { $t, loading, error, formRef, form, title, rules, handleSubmit, retryHistory, close }
}
