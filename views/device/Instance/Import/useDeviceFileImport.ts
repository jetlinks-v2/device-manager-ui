import { computed, inject, onActivated, onDeactivated, onScopeDispose, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { FileStaticPath } from '@jetlinks-web-core/api/comm'
import { getFileDownloadUrl } from '@jetlinks-web-core/services/file-address'
import { getUploadHeaders } from '@jetlinks-web-core/utils'
import { onlyMessage, downloadFileByUrl } from '@jetlinks-web/utils'
import { deviceImport, pluginDeviceImport, templateDownload, pluginTemplateDownload } from '../../../../api/instance'
import { EventSourcePolyfill } from 'event-source-polyfill'
import type { UploadChangeParam, UploadFile, UploadProps } from 'ant-design-vue'
type ImportSource = Pick<EventSourcePolyfill, 'onmessage' | 'onerror' | 'close'>
interface ImportMessage { success: boolean; result?: { total?: number }; detailFile?: string }

/**
 * 文件页写入上传草稿、进度和向导共享的忙碌标记。点击模板才下载，当前上传成功才建立 SSE。
 * 产品、接入方式或任务更换时释放旧流和进度；停用与卸载还使在途下载失效，恢复只接受新任务。
 */
export function useDeviceFileImport(props: { product?: string; accessProvider?: string }) {
  const { t } = useI18n(), flag = inject('flag', ref(false))
  const modelRef = reactive({ product: props.product, upload: [] as UploadFile[], file: { fileType: 'xlsx', autoDeploy: false } })
  const importLoading = ref(false), count = ref(0), errCount = ref(0), errMessage = ref(''), error = ref(''), disabled = ref(false)
  const isPluginImport = computed(() => props.accessProvider === 'plugin_gateway')
  let active = true
  let source: ImportSource | undefined
  let uploadUid: string | undefined
  let generation = 0

  // 先撤销连接归属再关闭，避免 close 期间的事件解锁另一条流。
  function closeSource() {
    const previous = source
    source = undefined
    previous?.close()
    flag.value = disabled.value = false
  }

  function reset() {
    generation++
    uploadUid = undefined
    closeSource()
    modelRef.product = props.product
    modelRef.upload = []
    importLoading.value = false
    count.value = errCount.value = 0
    errMessage.value = error.value = ''
  }

  async function downFile(type: string) {
    if (!active || !props.product) return
    const version = generation
    try {
      const result = await (isPluginImport.value ? pluginTemplateDownload : templateDownload)(props.product, type)
      if (version !== generation || !result) return
      const url = URL.createObjectURL(new Blob([result], { type }))
      try { downloadFileByUrl(url, t('Import.file.677857-14'), type) }
      finally { URL.revokeObjectURL(url) }
    } catch {
      if (version === generation) error.value = t('IotDeviceList.add.templateLoadFailed')
    }
  }

  const beforeUpload: UploadProps['beforeUpload'] = file => {
    if (!active || !props.product) return false
    const valid = ['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'].includes(file.type)
    if (!valid) {
      onlyMessage(t('Import.file.677857-15'), 'warning')
      return false
    }
    // 只在真实选文件时登记 uid，旧上传的进度通知不能在重新激活后冒充新任务。
    reset()
    uploadUid = file.uid
    disabled.value = flag.value = true
    return true
  }

  function submitData(fileUrl: string) {
    if (!fileUrl || !props.product) {
      closeSource()
      onlyMessage(t('Import.file.677857-17'), 'error')
      return
    }
    const createUrl = isPluginImport.value ? pluginDeviceImport : deviceImport
    try {
      source = new EventSourcePolyfill(createUrl(props.product, fileUrl, !!modelRef.file.autoDeploy))
    } catch {
      error.value = t('Import.file.677857-17')
      closeSource()
      return
    }
    importLoading.value = true
    const connection = source
    connection.onmessage = event => {
      if (source !== connection) return
      try {
        const message: ImportMessage = JSON.parse(event.data)
        if (message.success) count.value += message.result?.total ?? 0
        else if (message.detailFile) errMessage.value = message.detailFile
        else errCount.value++
        disabled.value = false
      } catch {
        error.value = t('Import.file.677857-17')
        closeSource()
      }
    }
    connection.onerror = event => {
      if (source !== connection) return
      if (event.status === 403) error.value = t('Import.file.677857-16')
      closeSource()
    }
  }

  function uploadChange({ file }: UploadChangeParam) {
    if (!active || uploadUid === undefined || file.uid !== uploadUid || file.status === 'uploading') return
    uploadUid = undefined
    if (file.status === 'done') {
      submitData(file.response?.result?.accessUrl || '')
      return
    }
    closeSource()
    if (file.status === 'error') error.value = t('Import.Import.317604-12')
  }

  function release() {
    active = false
    reset()
  }
  watch([() => props.product, () => props.accessProvider], reset, { flush: 'sync' })
  onDeactivated(release)
  onActivated(() => { active = true })
  onScopeDispose(release)
  return { $t: t, modelRef, importLoading, flag, count, errCount, errMessage, error, disabled,
    downFile, beforeUpload, uploadChange, FileStaticPath, getUploadHeaders,
    handleDrop: () => {}, downError: () => { if (errMessage.value) window.open(getFileDownloadUrl(errMessage.value)) } }
}
