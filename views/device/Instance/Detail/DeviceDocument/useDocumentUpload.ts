import { computed, reactive, ref } from 'vue'
import type { UploadChangeParam, UploadFile } from 'ant-design-vue'
import type { DeviceDocument, DocumentDraft } from '@device-manager-ui/api/deviceDocuments'
import { documentFileId, documentName } from './useDeviceDocuments'

type UploadResult = { id?: string; name?: string; filename?: string }

export function useDocumentUpload(document?: DeviceDocument) {
  const previousFileId = document && documentFileId(document)
  const previousName = document && documentName(document)
  const form = reactive({ documentType: document?.documentType, name: previousName || '',
    fileId: previousFileId || '', sortIndex: document?.sortIndex ?? 0 })
  const fileList = ref<UploadFile[]>(previousFileId ? [{ uid: previousFileId, name: previousName || '—', status: 'done' }] : [])
  const uploadError = ref(false)
  const uploading = computed(() => fileList.value.some(file => file.status === 'uploading'))

  function handleChange(info: UploadChangeParam) {
    fileList.value = info.fileList.slice(-1)
    uploadError.value = false
    if (info.file.status === 'removed') return
    form.fileId = ''
    if (info.file.status === 'done') {
      const response = info.file.response as (UploadResult & { result?: UploadResult; success?: boolean }) | undefined
      const result = response?.result || response
      if (!result?.id || response?.success === false) {
        fileList.value = [{ ...info.file, status: 'error' }]
        uploadError.value = true
        return
      }
      form.fileId = result.id
      if (!form.name.trim()) form.name = result.name || result.filename || info.file.name
    } else if (info.file.status === 'error') uploadError.value = true
  }
  function handleRemove() {
    form.fileId = ''
    fileList.value = []
    uploadError.value = false
    return true
  }
  function draft(): DocumentDraft {
    const localized = { ...document?.i18nMessages }
    if (form.fileId !== previousFileId) delete localized.fileId
    if (form.name.trim() !== previousName) delete localized.name
    return {
      id: document?.id,
      documentType: form.documentType || '',
      name: localized.name ? document?.name : form.name.trim(),
      fileId: localized.fileId ? document?.fileId : form.fileId,
      i18nMessages: localized,
      sortIndex: Number(form.sortIndex || 0),
    }
  }
  return { form, fileList, uploading, uploadError, handleChange, handleRemove, draft }
}
