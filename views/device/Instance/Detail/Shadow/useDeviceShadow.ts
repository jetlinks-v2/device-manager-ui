import { computed, watch } from 'vue'
import { useClipboard } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useDiagnosticQuery } from '@jetlinks-web-core/hooks'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { useInstanceStore } from '../../../../../store/instance'
import { getDeviceShadow } from '../../../../../api/instance'

/** 设备影子复用公共请求代次与清理能力，快速刷新和换设备不会接受旧结果。 */
export function useDeviceShadow() {
  const { t } = useI18n(), instance = useInstanceStore(), query = useDiagnosticQuery<Record<string, unknown>>()
  const clipboard = useClipboard({ legacy: true })
  const data = computed(() => query.data.value || {})
  const loading = computed(() => query.state.value.status === 'loading')
  const error = computed(() => query.state.value.status === 'error' ? query.state.value.message : '')
  const getShadows = () => {
    const id = instance.detail.id
    if (!id) { query.clear(); return }
    return query.run(async () => {
      const response = await getDeviceShadow(id)
      if (response.status !== 200) throw new Error(t('ThingModelEditor.saveFailed'))
      return response.result
    }, true, { retainData: true })
  }
  const copyText = async () => {
    try { await clipboard.copy(JSON.stringify(data.value)); onlyMessage(t('Shadow.index.897708-2')) }
    catch { onlyMessage(t('ThingModelEditor.saveFailed'), 'error') }
  }
  watch(() => instance.detail.id, getShadows, { immediate: true })
  return { data, loading, error, getShadows, copyText }
}
