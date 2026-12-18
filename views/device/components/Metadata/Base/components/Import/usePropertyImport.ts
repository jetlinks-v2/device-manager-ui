import { computed, inject, onScopeDispose, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { TOKEN_KEY_URL } from '@jetlinks-web/constants'
import { getToken, onlyMessage, downloadFileByUrl } from '@jetlinks-web/utils'
import { getUploadHeaders, isFullScreen } from '@jetlinks-web-core/utils'
import { getTemplate, uploadAnalyzeMetadata } from '../../../../../../../api/instance'
import { getTemplate as getProductTemplate } from '../../../../../../../api/product'
import { useTableWrapper } from '../../../../../../../components/Metadata/context'
import { TABLE_GROUP_ACTIVE } from '../../../../../../../components/Metadata/consts'
import { useProductStore } from '../../../../../../../store/product'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { validate } from './util'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import type { UploadChangeParam, UploadProps } from 'ant-design-vue'
export interface PropertyImportProps { target?: string; metadata: MetadataItem[]; type?: string; disabled: boolean }

/** 表格文件导入只产生草稿，解析结果按当前弹层及设备身份接收。 */
export function usePropertyImport(props: PropertyImportProps, emit: (event: 'ok', rows: MetadataItem[]) => void) {
  const { t } = useI18n(), route = useRoute(), product = useProductStore(), instance = useInstanceStore()
  const current = computed(() => props.target === 'product' ? product.current : instance.current)
  const visible = ref(false), successCount = ref(0), errorCount = ref(0), showUploadList = ref(false), loading = ref(false), error = ref('')
  const groupActive = inject<{ value?: string | number; label?: string }>(TABLE_GROUP_ACTIVE, {})
  const tableWrapperRef = useTableWrapper()
  let submitMetadata: MetadataItem[] = [], generation = 0, disposed = false
  const modalContainer = () => isFullScreen() ? tableWrapperRef.value || document.body : document.body
  const init = () => { showUploadList.value = false; successCount.value = 0; errorCount.value = 0; error.value = ''; submitMetadata = [] }
  const showImport = () => { generation++; init(); visible.value = true }
  const onCancel = () => { generation++; visible.value = false; loading.value = false }
  const submitData = (source: string) => {
    successCount.value = 0; errorCount.value = 0
    if (!source) { onlyMessage(t('Import.Import.317604-8'), 'error'); showUploadList.value = false; return }
    const document: { properties?: MetadataItem[] } = JSON.parse(source)
    if (!Array.isArray(document.properties)) throw new Error(t('Import.Import.317604-12'))
    const rows = document.properties.map(item => ({ ...item, expands: { ...item.expands, groupId: groupActive.value, groupName: groupActive.label } }))
    submitMetadata = validate(rows, props.metadata.filter(item => item.id), valid => { if (valid) successCount.value++; else errorCount.value++ })
    showUploadList.value = true
  }
  const onOk = () => { if (loading.value || props.disabled) return; onlyMessage(t('Import.Import.317604-9')); emit('ok', submitMetadata); onCancel() }
  const onReject = () => { init(); onlyMessage(t('Import.Import.317604-10'), 'warning') }
  const handleError = () => { error.value = t('Import.Import.317604-12'); showUploadList.value = false }
  const downFile = (type: string) => {
    const url = props.target === 'device' ? getTemplate(current.value.id, type) : getProductTemplate(String(current.value.id || route.params.id), type)
    downloadFileByUrl(url + `?${TOKEN_KEY_URL}=${getToken()}`, t('Import.Import.317604-11'), type)
  }
  const beforeUpload: UploadProps['beforeUpload'] = file => {
    if (props.disabled) return false
    if (!['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'].includes(file.type)) { onReject(); return false }
    const version = ++generation, data = new FormData()
    data.append('file', file)
    loading.value = true
    error.value = ''
    void uploadAnalyzeMetadata(props.target === 'product' ? product.current.id : instance.current.productId, data).then((response: { success: boolean; result: string }) => {
      if (disposed || version !== generation || !visible.value) return
      if (response.success) submitData(response.result)
      else handleError()
    }).catch(() => { if (!disposed && version === generation) handleError() })
      .finally(() => { if (!disposed && version === generation) loading.value = false })
    return false
  }
  const uploadChange = (info: UploadChangeParam) => {
    if (!visible.value) return
    if (info.file.status === 'done') { try { submitData(info.file.response?.result || '') } catch { handleError() } }
    if (info.file.status === 'error') handleError()
  }
  watch(() => current.value.id, () => { generation++; init(); loading.value = false })
  onScopeDispose(() => { disposed = true; generation++ })
  return { $t: t, visible, successCount, errorCount, showUploadList, loading, error, modalContainer,
    showImport, onCancel, onOk, onReject, downFile, beforeUpload, uploadChange, getUploadHeaders, handleDrop: () => {}, handleError }
}
