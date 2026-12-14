import { ref } from 'vue'

import { queryDeviceProductDocuments_api, readDeviceDocumentFileText_api } from '../../../../api/device'
import type { IotDevice } from '../types'

export type IotDeviceAccessGuideDocumentProps = {
  device: IotDevice
}

export function useIotDeviceAccessGuideDocument(props: Readonly<IotDeviceAccessGuideDocumentProps>) {
  const accessGuideDocument = ref('')
  const accessGuideLoading = ref(false)
  const accessGuideLoadFailed = ref(false)
  let accessGuideRequestId = 0

  async function loadAccessGuideDocument() {
    const productId = props.device.productId || props.device.productKey
    const requestId = accessGuideRequestId + 1
    accessGuideRequestId = requestId
    accessGuideDocument.value = ''
    accessGuideLoadFailed.value = false
    if (!productId) {
      accessGuideLoading.value = false
      return
    }

    accessGuideLoading.value = true
    try {
      const documents = await queryDeviceProductDocuments_api(productId, 'access-guide')
      // 接入页原位展示的是标准文本指南，多份用户文件在文档页维护。
      const document = documents.find((item) => item.defaultBinding === true && (item.i18nFileId || item.fileId))
        || documents.find((item) => item.defaultBinding === undefined && item.fileId)
      const fileId = document?.i18nFileId || document?.fileId
      if (!fileId) return

      const content = await readDeviceDocumentFileText_api(fileId)
      // 设备切换时旧请求可能后返回，只允许最后一次请求写入右侧指南。
      if (requestId !== accessGuideRequestId) return
      accessGuideDocument.value = content || ''
    } catch {
      if (requestId === accessGuideRequestId) accessGuideLoadFailed.value = true
    } finally {
      if (requestId === accessGuideRequestId) accessGuideLoading.value = false
    }
  }

  function resetAccessGuideDocument() {
    accessGuideRequestId += 1
    accessGuideDocument.value = ''
    accessGuideLoadFailed.value = false
    accessGuideLoading.value = false
  }

  return {
    accessGuideDocument,
    accessGuideLoadFailed,
    accessGuideLoading,
    loadAccessGuideDocument,
    resetAccessGuideDocument,
  }
}
