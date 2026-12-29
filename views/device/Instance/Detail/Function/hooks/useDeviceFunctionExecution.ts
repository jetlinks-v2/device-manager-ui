import { computed, onDeactivated, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { cloneDeep } from 'lodash-es'
import { execute } from '../../../../../../api/instance'
import { useInstanceStore } from '../../../../../../store/instance'
import { onlyMessage } from '@jetlinks-web/utils'

export type FunctionPayload = Record<string, unknown> | unknown[] | null

/** 两种函数录入方式复用提交锁与回执隔离，表单校验也属于同一次提交。 */
export function useDeviceFunctionExecution(activeKey: Ref<string>, successKey: string) {
  const { t } = useI18n(), instance = useInstanceStore(), route = useRoute()
  const loading = ref(false), executeResult = ref<unknown>(''), error = ref('')
  const deviceId = computed(() => instance.current?.id || String(route?.params.id || ''))
  let generation = 0, disposed = false
  const invalidate = () => { generation++; loading.value = false; executeResult.value = ''; error.value = '' }
  const run = async (functionId: string, buildPayload: () => FunctionPayload | Promise<FunctionPayload>) => {
    if (loading.value || !deviceId.value || !functionId) return false
    const version = generation, id = deviceId.value
    loading.value = true; error.value = ''
    try {
      const payload = cloneDeep(await buildPayload())
      if (disposed || version !== generation || id !== deviceId.value) return false
      const response = await execute(id, functionId, payload)
      if (disposed || version !== generation || id !== deviceId.value) return false
      if (!response.success) throw new Error(t('ThingModelEditor.saveFailed'))
      executeResult.value = Array.isArray(response.result) ? response.result[0] : response.result
      onlyMessage(t(successKey)); return true
    } catch (reason) {
      if (!disposed && version === generation && !(reason && typeof reason === 'object' && 'errorFields' in reason)) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed')
      return false
    } finally { if (!disposed && version === generation) loading.value = false }
  }
  watch([deviceId, activeKey], invalidate, { flush: 'sync' })
  onDeactivated(invalidate)
  onScopeDispose(() => { disposed = true; generation++ })
  return { loading, executeResult, error, run, clearResult: () => { executeResult.value = ''; error.value = '' } }
}
