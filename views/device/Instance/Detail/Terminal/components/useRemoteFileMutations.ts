import { ref, type Ref, type ComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import type { RemoteSystemFileInfo } from '../../../../../../api/instance'
import type { FileManagerPanelProps } from './remoteFile.types'
import { createRemoteFilePresentation } from './remoteFilePresentation'
import { Modal } from 'ant-design-vue'
import {
  createRemoteSystemDirectory,
  moveRemoteSystemFile,
  deleteRemoteSystemFile,
} from '../../../../../../api/instance'

/** 创建、重命名与确认删除保持既有远程文件协议和刷新顺序。 */
export function useRemoteFileMutations(options: {
  props: Readonly<FileManagerPanelProps>
  displayPath: ComputedRef<string>
  activePath: Ref<string>
  selectedPaths: Ref<string[]>
  selectedWritableRecords: ComputedRef<RemoteSystemFileInfo[]>
  closeContentMenu: () => void
  loadFileList: (path?: string) => Promise<void>
}) {
  const { t: $t } = useI18n()
  const { props, displayPath, activePath, selectedPaths, selectedWritableRecords, closeContentMenu, loadFileList } =
    options
  const { joinPath, getParentPath } = createRemoteFilePresentation($t)
  const submitting = ref(false)
  const createDirOpen = ref(false)
  const createDirName = ref('')
  const renameOpen = ref(false)
  const renameName = ref('')
  const renameTarget = ref<RemoteSystemFileInfo | null>(null)
  const normalizeName = (value: string) => value.trim()
  const validateName = (value: string) => {
    const name = normalizeName(value)
    if (!name) {
      onlyMessage($t('Terminal.index.remote-148') as string, 'warning')
      return ''
    }
    if (/[\\/]/.test(name)) {
      onlyMessage($t('Terminal.index.remote-134') as string, 'warning')
      return ''
    }
    return name
  }
  const openCreateDir = () => {
    createDirName.value = ''
    createDirOpen.value = true
  }
  const resetCreateDir = () => {
    createDirOpen.value = false
    createDirName.value = ''
  }
  const submitCreateDir = async () => {
    const name = validateName(createDirName.value)
    if (!name || !displayPath.value) return
    submitting.value = true
    try {
      await createRemoteSystemDirectory(props.deviceId, joinPath(displayPath.value, name))
      onlyMessage($t('Terminal.index.remote-150') as string)
      resetCreateDir()
      await loadFileList(displayPath.value)
    } catch (err: any) {
      onlyMessage(err?.message || ($t('Terminal.index.remote-131') as string), 'error')
    } finally {
      submitting.value = false
    }
  }
  const openRename = (record: RemoteSystemFileInfo) => {
    renameTarget.value = record
    renameName.value = record.name
    renameOpen.value = true
  }
  const resetRename = () => {
    renameOpen.value = false
    renameName.value = ''
    renameTarget.value = null
  }
  const submitRename = async () => {
    const name = validateName(renameName.value)
    if (!name || !renameTarget.value) return
    submitting.value = true
    try {
      await moveRemoteSystemFile(props.deviceId, {
        fromPath: renameTarget.value.path,
        toPath: joinPath(getParentPath(renameTarget.value.path), name),
        copy: false,
      })
      onlyMessage($t('Terminal.index.remote-151') as string)
      resetRename()
      await loadFileList(displayPath.value)
    } catch (err: any) {
      onlyMessage(err?.message || ($t('Terminal.index.remote-132') as string), 'error')
    } finally {
      submitting.value = false
    }
  }
  const deleteRecords = async (records: RemoteSystemFileInfo[]) => {
    let success = 0
    let lastError: any = null

    for (const record of records) {
      try {
        await deleteRemoteSystemFile(props.deviceId, record.path)
        success += 1
      } catch (err) {
        lastError = err
      }
    }

    return {
      success,
      total: records.length,
      lastError,
    }
  }
  const handleDelete = async (record: RemoteSystemFileInfo) => {
    try {
      const result = await deleteRecords([record])
      if (!result.success) {
        throw result.lastError
      }
      onlyMessage($t('Terminal.index.remote-152') as string)
      if (activePath.value === record.path) {
        activePath.value = ''
      }
      selectedPaths.value = selectedPaths.value.filter((item) => item !== record.path)
      await loadFileList(displayPath.value)
    } catch (err: any) {
      onlyMessage(err?.message || ($t('Terminal.index.remote-133') as string), 'error')
    }
  }
  const confirmDelete = (record: RemoteSystemFileInfo) => {
    Modal.confirm({
      title: $t('Terminal.index.remote-127', { name: record.name }) as string,
      okType: 'danger',
      onOk: () => handleDelete(record),
    })
  }
  const confirmDeleteSelected = () => {
    const records = [...selectedWritableRecords.value]
    if (!records.length) return

    closeContentMenu()
    Modal.confirm({
      title: $t('Terminal.index.remote-171', { count: records.length }) as string,
      okType: 'danger',
      onOk: async () => {
        const result = await deleteRecords(records)
        if (!result.success) {
          onlyMessage(result.lastError?.message || ($t('Terminal.index.remote-133') as string), 'error')
          return
        }
        selectedPaths.value = []
        if (activePath.value && records.some((item) => item.path === activePath.value)) {
          activePath.value = ''
        }
        await loadFileList(displayPath.value)
        onlyMessage(
          result.total > 1
            ? ($t('Terminal.index.remote-172', { success: result.success, total: result.total }) as string)
            : ($t('Terminal.index.remote-152') as string),
          result.success === result.total ? 'success' : 'warning',
        )
      },
    })
  }

  return {
    submitting,
    createDirOpen,
    createDirName,
    renameOpen,
    renameName,
    openCreateDir,
    resetCreateDir,
    submitCreateDir,
    openRename,
    resetRename,
    submitRename,
    confirmDelete,
    confirmDeleteSelected,
  }
}
