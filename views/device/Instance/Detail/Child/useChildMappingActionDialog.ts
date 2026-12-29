import { computed, onScopeDispose, reactive, ref } from 'vue'
import { onlyMessage } from '@jetlinks-web/utils'
import { diagnose } from '../../../../../assets'
import { useI18n } from 'vue-i18n'
import { useChildDeviceContext } from './useChildDeviceContext'
import { executeChildMappingAction } from './childMappingActions'
import type { ChildMappingAction, ChildMappingResult } from './childMappingTypes'
export interface ChildMappingActionDialogProps { type?: ChildMappingAction; rows?: string[]; batch?: boolean; isMap?: boolean }

/** 动作弹窗只持有当前命令的执行与结果状态，关闭后忽略旧响应。 */
export function useChildMappingActionDialog(props: ChildMappingActionDialogProps, close: () => void) {
  const { t: $t } = useI18n(), { detail, edgeMapping } = useChildDeviceContext()
  const form = reactive({ way: 'cloud' }), result = ref<ChildMappingResult[]>([]), loading = ref(false), failed = ref(false)
  const cloud = reactive({ successCount: 0, errorMessage: [] as string[] }), edge = reactive({ successCount: 0, errorMessage: [] as string[] })
  let disposed = false
  const typeMap = computed(() => new Map<ChildMappingAction, { title: string; label: string; batchLabel: string }>([
    ['unbind', { title: $t('Child.actionModal.664579-10'), label: $t(edgeMapping.value ? 'Child.actionModal.664579-11' : 'IotDeviceChildren.unbind.confirmOne'), batchLabel: $t(edgeMapping.value ? 'Child.actionModal.664579-12' : 'IotDeviceChildren.unbind.confirmBatch') }],
    ['undeploy', { title: $t('Child.actionModal.664579-13'), label: $t('Child.actionModal.664579-14'), batchLabel: $t('Child.actionModal.664579-15') }],
    ['deploy', { title: $t('Child.actionModal.664579-16'), label: $t('Child.actionModal.664579-17'), batchLabel: $t('Child.actionModal.664579-18') }],
    ['delete', { title: $t('Child.actionModal.664579-19'), label: $t('Child.actionModal.664579-20'), batchLabel: $t('Child.actionModal.664579-21') }],
  ]))
  const title = computed(() => { const name = typeMap.value.get(props.type || 'unbind')?.title || ''; return props.batch ? $t('Child.actionModal.664579-22', [name]) : name })
  const options = computed(() => [{ label: $t('Child.actionModal.664579-23', [title.value]), value: 'cloud' }, { label: $t('Child.actionModal.664579-24', [title.value]), value: 'edge' }])
  async function onSave() {
    const withMapping = edgeMapping.value
    const parentId = detail.value.id, rows = [...(props.rows || [])]
    if (loading.value || !parentId || !rows.length) return
    loading.value = true; failed.value = false
    try {
      const response = await executeChildMappingAction({ type: props.type || 'unbind', parentId, rows, batch: !!props.batch, way: form.way, edgeMapping: withMapping })
      if (disposed || parentId !== detail.value.id || withMapping !== edgeMapping.value) return
      if (!response.success) throw new Error('child-action')
      // 平台接口返回删除数量或解绑结果，不能按云边批量执行明细遍历。
      if (!withMapping && (props.type === 'unbind' || props.type === 'delete')) {
        if (props.type === 'delete' && response.result !== rows.length) onlyMessage($t('IotDeviceList.message.deleteFailed'), 'error')
        else onlyMessage($t('Child.actionModal.664579-25'))
        close()
        return
      }
      if (!props.batch) { onlyMessage($t('Child.actionModal.664579-25')); close(); return }
      result.value = response.result || []
      for (const item of result.value) {
        const target = item.type === 'cloud' ? cloud : edge
        if (item.success) target.successCount = item.successCount
        else target.errorMessage.push(item.errorMessage || $t('Save.index.912481-23'))
      }
    } catch { if (!disposed) failed.value = true }
    finally { if (!disposed) loading.value = false }
  }
  onScopeDispose(() => { disposed = true })
  return { $t, diagnose, typeMap, title, options, form, result, loading, failed, cloud, edge, onSave }
}
