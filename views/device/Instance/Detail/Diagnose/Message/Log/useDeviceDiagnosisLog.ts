import dayjs from 'dayjs'
import { ref } from 'vue'
import type { ExtractPropTypes } from 'vue'
import { useI18n } from 'vue-i18n'
import { watch } from 'vue'

export const DeviceLogsProps = {
  data: {
    type: Object,
    default: () => {},
  },
  isCollapse: {
    type: Boolean,
    default: false,
  },
} as const
export type DeviceLogsProps = ExtractPropTypes<typeof DeviceLogsProps>

/** 管理DeviceLogs的响应式展示状态与交互。 */
export function useDeviceDiagnosisLog(props: Readonly<DeviceLogsProps>) {
  const { t: $t } = useI18n()
  const operationMap = new Map()
  operationMap.set('connection', $t('Dialog.index.786817-0'))
  operationMap.set('disconnect', $t('Dialog.index.786817-10'))
  operationMap.set('sessionCreated', $t('Dialog.index.786817-11'))
  operationMap.set('sessionClosed', $t('Dialog.index.786817-12'))
  operationMap.set('auth', $t('Dialog.index.786817-1'))
  operationMap.set('principal', $t('Dialog.index.786817-9'))
  operationMap.set('decode', $t('Dialog.index.786817-2'))
  operationMap.set('encode', $t('Dialog.index.786817-3'))
  operationMap.set('request', $t('Dialog.index.786817-4'))
  operationMap.set('response', $t('Dialog.index.786817-5'))
  operationMap.set('downstream', $t('Dialog.index.786817-6'))
  operationMap.set('upstream', $t('Dialog.index.786817-7'))
  operationMap.set('handle', $t('Dialog.index.786817-8'))
  const visible = ref<boolean>(false)
  watch(
    () => props.isCollapse,
    (val) => {
      visible.value = !val
    },
  )
  return { dayjs, operationMap, visible }
}
