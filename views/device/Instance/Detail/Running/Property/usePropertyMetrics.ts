import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { queryMetric, saveMetric } from '../../../../../../api/instance'
import { useInstanceStore } from '../../../../../../store/instance'
import { propertyMetricDrafts, serializePropertyMetrics, type PropertyMetric } from './propertyMetricDrafts'
import type { HistoryProperty } from './Detail/propertyHistoryModel'
interface MetricForm { validate(): Promise<unknown> }

/** 指标编辑保持 0/false 与日期格式，查询失败可重试，保存阶段禁止重复提交。 */
export function usePropertyMetrics(props: { data: HistoryProperty }, close: () => void) {
  const { t } = useI18n(), device = useInstanceStore(), formRef = ref<MetricForm>()
  const fetching = ref(false), saving = ref(false), failed = ref(false), error = ref('')
  const modelRef = reactive<{ metrics: PropertyMetric[] }>({ metrics: [] })
  let generation = 0, disposed = false
  const reload = async () => {
    const version = ++generation, id = device.current.id, propertyId = props.data.id
    fetching.value = false; saving.value = false; failed.value = false; error.value = ''; modelRef.metrics = []
    if (!id || !propertyId) return
    fetching.value = true
    try {
      const response = await queryMetric(id, propertyId)
      if (disposed || version !== generation) return
      if (!response.success) throw new Error()
      modelRef.metrics = propertyMetricDrafts(Array.isArray(response.result) && response.result.length ? response.result : props.data.expands?.metrics, props.data.valueType?.type)
    } catch { if (!disposed && version === generation) failed.value = true }
    finally { if (!disposed && version === generation) fetching.value = false }
  }
  const handleCancel = () => { generation++; close() }
  const handleSave = async () => {
    if (saving.value || fetching.value || failed.value || !device.current.id || !props.data.id) return
    const version = generation, id = device.current.id, propertyId = props.data.id
    saving.value = true; error.value = ''
    try {
      await formRef.value?.validate()
      if (disposed || version !== generation) return
      const response = await saveMetric(id, propertyId, serializePropertyMetrics(modelRef.metrics, props.data.valueType?.type))
      if (disposed || version !== generation) return
      if (response.status !== 200 || response.success === false) throw new Error(t('ThingModelEditor.saveFailed'))
      onlyMessage(t('Property.Indicators.505585-5')); close()
    } catch (reason) {
      if (!disposed && version === generation && !(reason && typeof reason === 'object' && 'errorFields' in reason)) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed')
    } finally { if (!disposed && version === generation) saving.value = false }
  }
  watch([() => device.current.id, () => props.data.id], reload, { immediate: true, flush: 'sync' })
  onScopeDispose(() => { disposed = true; generation++ })
  return { formRef, modelRef, handleSave, handleCancel, reload, failed, fetching, loading: computed(() => saving.value || fetching.value),
    error: computed(() => error.value || (failed.value ? t('DeviceDataCapability.error.loadFailed') : '')) }
}
