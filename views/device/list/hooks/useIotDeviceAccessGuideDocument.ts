/**
 * 本 Hook 独占右侧指南正文和加载反馈。接入页批量加载时先查产品目录，再读默认文件。
 * 即使产品相同，切设备和重查也会让旧链路停止。停用由接入 Hook 触发重置，卸载由本作用域自行失效。
 */
import { onScopeDispose, ref } from 'vue'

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
  let disposed = false

  onScopeDispose(() => {
    disposed = true
    accessGuideRequestId++
    accessGuideLoading.value = false
  })

  async function loadAccessGuideDocument() {
    if (disposed) return
    const deviceId = props.device.id
    const productId = props.device.productId || props.device.productKey
    const requestId = ++accessGuideRequestId
    const current = () => !disposed && requestId === accessGuideRequestId && deviceId === props.device.id
    accessGuideDocument.value = ''
    accessGuideLoadFailed.value = false
    if (!deviceId || !productId) {
      accessGuideLoading.value = false
      return
    }

    accessGuideLoading.value = true
    try {
      const documents = await queryDeviceProductDocuments_api(productId, 'access-guide')
      if (!current()) return
      // 接入页原位展示的是标准文本指南，多份用户文件在文档页维护。
      const document = documents.find((item) => item.defaultBinding === true && (item.i18nFileId || item.fileId))
        || documents.find((item) => item.defaultBinding === undefined && item.fileId)
      const fileId = document?.i18nFileId || document?.fileId
      if (!fileId) return

      const content = await readDeviceDocumentFileText_api(fileId)
      if (!current()) return
      accessGuideDocument.value = content || ''
    } catch {
      if (current()) accessGuideLoadFailed.value = true
    } finally {
      if (current()) accessGuideLoading.value = false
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
