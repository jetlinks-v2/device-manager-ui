import { computed, inject, onDeactivated, onScopeDispose, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { FileStaticPath } from '@jetlinks-web-core/api/comm'
import { getUploadHeaders } from '@jetlinks-web-core/utils'
import { onlyMessage, downloadFileByUrl } from '@jetlinks-web/utils'
import { deviceImport, pluginDeviceImport, templateDownload, pluginTemplateDownload } from '../../../../api/instance'
import { EventSourcePolyfill } from 'event-source-polyfill'
import type { UploadChangeParam, UploadFile, UploadProps } from 'ant-design-vue'
type ImportSource = Pick<EventSourcePolyfill, 'onmessage' | 'onerror' | 'close'>
interface ImportMessage { success: boolean; result?: { total?: number }; detailFile?: string }

/** 文件导入拥有唯一流连接，产品切换、停用与卸载都会关闭连接并隔离旧消息。 */
export function useDeviceFileImport(props: { product?: string; accessProvider?: string }) {
  const { t } = useI18n(), flag = inject('flag', ref(false))
  const modelRef = reactive({ product: props.product, upload: [] as UploadFile[], file: { fileType: 'xlsx', autoDeploy: false } })
  const importLoading = ref(false), count = ref(0), errCount = ref(0), errMessage = ref(''), error = ref(''), disabled = ref(false)
  const isPluginImport = computed(() => props.accessProvider === 'plugin_gateway')
  let source: ImportSource | undefined, generation = 0, disposed = false
  const closeSource = () => { generation++; source?.close(); source = undefined; flag.value = false; disabled.value = false }
  const downFile = async (type: string) => {
    if (!props.product) return
    const result = await (isPluginImport.value ? pluginTemplateDownload : templateDownload)(props.product, type)
    if (disposed || !result) return
    const url = URL.createObjectURL(new Blob([result], { type }))
    try { downloadFileByUrl(url, t('Import.file.677857-14'), type) }
    finally { URL.revokeObjectURL(url) }
  }
  const beforeUpload: UploadProps['beforeUpload'] = file => {
    const valid = ['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'].includes(file.type)
    if (!valid) onlyMessage(t('Import.file.677857-15'), 'warning')
    return valid
  }
  const submitData = (fileUrl: string) => {
    if (!fileUrl || !props.product) { onlyMessage(t('Import.file.677857-17'), 'error'); return }
    closeSource()
    const version = generation
    count.value = 0; errCount.value = 0; errMessage.value = ''; error.value = ''
    importLoading.value = true; flag.value = true; disabled.value = true
    const createUrl = isPluginImport.value ? pluginDeviceImport : deviceImport
    const connection: ImportSource = new EventSourcePolyfill(createUrl(props.product, fileUrl, !!modelRef.file.autoDeploy))
    source = connection
    connection.onmessage = event => {
      if (disposed || version !== generation) return
      try {
        const message: ImportMessage = JSON.parse(event.data)
        if (message.success) count.value += message.result?.total ?? 0
        else if (message.detailFile) errMessage.value = message.detailFile
        else errCount.value++
        disabled.value = false
      } catch { error.value = t('Import.file.677857-17'); closeSource() }
    }
    connection.onerror = event => {
      if (disposed || version !== generation) return
      if (event.status === 403) error.value = t('Import.file.677857-16')
      closeSource()
    }
  }
  const uploadChange = (info: UploadChangeParam) => {
    disabled.value = info.file.status === 'uploading'
    if (info.file.status === 'done') submitData(info.file.response?.result?.accessUrl || '')
    if (info.file.status === 'error') error.value = t('Import.file.677857-17')
  }
  watch(() => props.product, product => { closeSource(); modelRef.product = product; importLoading.value = false; count.value = 0; errCount.value = 0 })
  onDeactivated(closeSource)
  onScopeDispose(() => { disposed = true; closeSource() })
  return { $t: t, modelRef, importLoading, flag, count, errCount, errMessage, error, disabled,
    downFile, beforeUpload, uploadChange, FileStaticPath, getUploadHeaders,
    handleDrop: () => {}, downError: () => { if (errMessage.value) window.open(errMessage.value) } }
}
