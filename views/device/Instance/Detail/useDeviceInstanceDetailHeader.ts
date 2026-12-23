import { computed, nextTick, onScopeDispose, ref, watch, type ComputedRef, type Ref } from 'vue'
import { _deploy, _disconnect, modifyByDeviceId } from '../../../../api/instance'
import { getBase64ByImg, onlyMessage } from '@jetlinks-web/utils'
import { getFileUrlById } from '@jetlinks-web-core/api/comm'
import { openEdgeUrl } from '@jetlinks-web-core/utils/utils'
import { device } from '../../../../assets'
import { TAG_PREVIEW_COUNT, formatTagLine as formatTagLinePure, formatTagTooltipValueOnly as formatTagTooltipValueOnlyPure, isTagValueEmpty, resolveDeviceAvatarSrc, type DeviceDetailTagItem, type DeviceDetailTranslateFn } from './deviceInstanceDetailPresentation'
import type { useInstanceStore } from '../../../../store/instance'
import type { useMenuStore } from '@jetlinks-web-core/store'
import type { DeviceInstanceDetailRecord } from './deviceInstanceDetailPresentation'

const copyClipboardText = async (text: string): Promise<boolean> => {
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // 浏览器权限失败时继续使用临时 textarea，finally 保证节点释放。
    }
  }
  if (typeof document === 'undefined') return false
  const input = document.createElement('textarea')
  try {
    input.value = text
    input.style.position = 'fixed'
    input.style.opacity = '0'
    document.body.appendChild(input)
    input.focus()
    input.select()
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    input.remove()
  }
}

const placeCaretAtEnd = (editor: HTMLElement) => {
  editor.focus()
  const selection = window.getSelection()
  const range = document.createRange()
  range.selectNodeContents(editor)
  range.collapse(false)
  selection?.removeAllRanges()
  selection?.addRange(range)
}
type LifecycleResponse = Awaited<ReturnType<typeof _deploy>>

export interface UseDeviceInstanceDetailHeaderOptions {
  instanceStore: ReturnType<typeof useInstanceStore>
  menuStore: ReturnType<typeof useMenuStore>
  resolvedDeviceId: ComputedRef<string>
  isActive: () => boolean
  isReadyHost: () => boolean
  getReadyDevice: () => DeviceInstanceDetailRecord | undefined
  getSessionEpoch: () => number
  getActivationEpoch: () => number
  refreshAfterWrite: (id: string) => Promise<void>
  t: DeviceDetailTranslateFn
}

/**
 * Header 独占名称、头像、标签和生命周期动作。所有公开入口先取得本页已验收设备，再固定设备 ID 与 session epoch。
 * 写请求失败仅在操作仍属于当前宿主时向上抛出，旧宿主、失权和切设备场景静默结束，避免淘汰回调污染新页。
 * 面板打开时记录 activation epoch 与设备 ID，设备失效会关闭面板并拒绝保存回读；复制成功后才提示用户。
 */
type HeaderState = {
  instanceStore: ReturnType<typeof useInstanceStore>
  menuStore: ReturnType<typeof useMenuStore>
  resolvedDeviceId: ComputedRef<string>
  isActive: () => boolean
  isReadyHost: () => boolean
  getReadyDevice: () => DeviceInstanceDetailRecord | undefined
  getSessionEpoch: () => number
  getActivationEpoch: () => number
  refreshAfterWrite: (id: string) => Promise<void>
  t: DeviceDetailTranslateFn
  isEditingName: Ref<boolean>
  savingName: Ref<boolean>
  editableName: Ref<string>
  nameEditorRef: Ref<HTMLElement | undefined>
  photoPanelVisible: Ref<boolean>
  photoTempSrc: Ref<string | undefined>
  photoFileInputRef: Ref<HTMLInputElement | null>
  avatarError: Ref<boolean>
  tagsPopoverOpen: Ref<boolean>
  tagsPanelVisible: Ref<boolean>
  nameSaveVersion: number
  photoSelectionVersion: number
  actionVersion: number
  actionBusy: boolean
  panelDeviceId: string
  panelActivationEpoch: number
}

type HeaderPresentation = {
  deviceTags: ComputedRef<DeviceDetailTagItem[]>
  avatarSrc: ComputedRef<string>
  visibleTags: ComputedRef<DeviceDetailTagItem[]>
  moreTags: ComputedRef<DeviceDetailTagItem[]>
  emptyTagText: () => string
  formatTagLine: (item: DeviceDetailTagItem) => string
  formatTagTooltipValueOnly: (item: DeviceDetailTagItem) => string
  isTargetValid: (id: string, epoch: number) => boolean
  syncEditableName: () => void
  resetState: () => void
}

const createHeaderState = (options: UseDeviceInstanceDetailHeaderOptions): HeaderState => ({
  ...options,
  isEditingName: ref<boolean>(false),
  savingName: ref<boolean>(false),
  editableName: ref<string>(''),
  nameEditorRef: ref<HTMLElement>(),
  photoPanelVisible: ref<boolean>(false),
  photoTempSrc: ref<string | undefined>(),
  photoFileInputRef: ref<HTMLInputElement | null>(null),
  avatarError: ref<boolean>(false),
  tagsPopoverOpen: ref<boolean>(false),
  tagsPanelVisible: ref<boolean>(false),
  nameSaveVersion: 0,
  photoSelectionVersion: 0,
  actionVersion: 0,
  actionBusy: false,
  panelDeviceId: '',
  panelActivationEpoch: -1,
})

const createHeaderPresentation = (state: HeaderState): HeaderPresentation => {
  const deviceTags = computed<DeviceDetailTagItem[]>(() => Array.isArray(state.instanceStore.current?.tags) ? state.instanceStore.current.tags as DeviceDetailTagItem[] : [])
  const avatarSrc = computed(() => resolveDeviceAvatarSrc(state.instanceStore.current, state.avatarError.value, device.deviceCard, getFileUrlById))
  const visibleTags = computed(() => deviceTags.value.slice(0, TAG_PREVIEW_COUNT))
  const moreTags = computed(() => deviceTags.value.slice(TAG_PREVIEW_COUNT))
  const emptyTagText = () => state.t('Detail.index.957187-39')
  const formatTagLine = (item: DeviceDetailTagItem) => formatTagLinePure(item, emptyTagText())
  const formatTagTooltipValueOnly = (item: DeviceDetailTagItem) => formatTagTooltipValueOnlyPure(item, emptyTagText())
  const isTargetValid = (id: string, epoch: number) => state.isActive() && state.isReadyHost()
    && id === state.resolvedDeviceId.value && state.getSessionEpoch() === epoch && state.getReadyDevice()?.id === id
  const syncEditableName = () => { state.editableName.value = state.instanceStore.current?.name || '' }
  const resetState = () => {
    state.nameSaveVersion += 1
    state.photoSelectionVersion += 1
    state.actionVersion += 1
    state.actionBusy = false
    state.savingName.value = false
    state.isEditingName.value = false
    state.editableName.value = state.instanceStore.current?.name || ''
    state.tagsPopoverOpen.value = false
    state.tagsPanelVisible.value = false
    state.photoPanelVisible.value = false
    state.photoTempSrc.value = undefined
    state.avatarError.value = false
    state.panelDeviceId = ''
    state.panelActivationEpoch = -1
  }
  return { deviceTags, avatarSrc, visibleTags, moreTags, emptyTagText, formatTagLine, formatTagTooltipValueOnly, isTargetValid, syncEditableName, resetState }
}

const createHeaderPanelActions = (state: HeaderState, presentation: HeaderPresentation) => {
  const handleCopyTagValue = async (item: DeviceDetailTagItem) => {
    const target = state.getReadyDevice()
    if (!target?.id) return
    const epoch = state.getSessionEpoch()
    if (await copyClipboardText(presentation.formatTagTooltipValueOnly(item)) && presentation.isTargetValid(target.id, epoch)) {
      onlyMessage(state.t('Detail.index.957187-36'))
    }
  }
  const handleEditInstance = () => {
    const target = state.getReadyDevice()
    if (!target?.id) return
    state.panelDeviceId = target.id
    state.panelActivationEpoch = state.getActivationEpoch()
    state.tagsPopoverOpen.value = false
    state.tagsPanelVisible.value = false
    state.photoTempSrc.value = undefined
    state.photoFileInputRef.value?.click()
  }
  const handlePhotoPanelSaved = async () => {
    const target = state.getReadyDevice()
    const id = state.panelDeviceId || target?.id || ''
    const panelEpoch = state.panelActivationEpoch >= 0 ? state.panelActivationEpoch : state.getActivationEpoch()
    state.photoPanelVisible.value = false
    state.photoTempSrc.value = undefined
    if (id && panelEpoch === state.getActivationEpoch() && presentation.isTargetValid(id, state.getSessionEpoch())) {
      state.avatarError.value = false
      await state.refreshAfterWrite(id)
    }
  }
  const handlePhotoFileSelected = (event: Event) => {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    const target = state.getReadyDevice()
    if (!file || !target?.id) return
    const version = ++state.photoSelectionVersion
    const id = target.id
    const epoch = state.getSessionEpoch()
    state.panelDeviceId = id
    state.panelActivationEpoch = state.getActivationEpoch()
    getBase64ByImg(file, (base64Url: string) => {
      if (version !== state.photoSelectionVersion || state.panelDeviceId !== id || state.panelActivationEpoch !== state.getActivationEpoch()
        || !presentation.isTargetValid(id, epoch)) return
      state.avatarError.value = false
      state.photoTempSrc.value = base64Url
      state.photoPanelVisible.value = true
    })
  }
  const handleTagsPanelSave = async () => {
    const id = state.panelDeviceId || state.getReadyDevice()?.id || ''
    const panelEpoch = state.panelActivationEpoch >= 0 ? state.panelActivationEpoch : state.getActivationEpoch()
    state.tagsPanelVisible.value = false
    if (id && panelEpoch === state.getActivationEpoch() && presentation.isTargetValid(id, state.getSessionEpoch())) await state.refreshAfterWrite(id)
  }
  return { handleCopyTagValue, handleEditInstance, handlePhotoPanelSaved, handlePhotoFileSelected, handleTagsPanelSave }
}

const createHeaderDeviceActions = (state: HeaderState, presentation: HeaderPresentation) => {
  const runLifecycleAction = async (requestFn: (id: string) => Promise<LifecycleResponse>) => {
    if (state.actionBusy || !state.isReadyHost()) return undefined
    const target = state.getReadyDevice()
    if (!target?.id) return undefined
    const id = target.id
    const epoch = state.getSessionEpoch()
    const version = ++state.actionVersion
    state.actionBusy = true
    try {
      const response = await requestFn(id)
      if (!presentation.isTargetValid(id, epoch) || version !== state.actionVersion) return response
      if (response?.status === 200) {
        onlyMessage(state.t('Detail.index.957187-27'))
        await state.refreshAfterWrite(id)
      }
      return response
    } catch (reason) {
      if (presentation.isTargetValid(id, epoch) && version === state.actionVersion) throw reason
      return undefined
    } finally {
      if (version === state.actionVersion) state.actionBusy = false
    }
  }
  const handleAction = () => runLifecycleAction(_deploy)
  const handleDisconnect = () => runLifecycleAction(_disconnect)
  const jumpProduct = () => {
    const target = state.getReadyDevice()
    if (!target?.productId || !state.isReadyHost()) return
    state.menuStore.jumpPage('device/Product/Detail', { params: { id: target.productId } })
  }
  const handleEditName = () => {
    const target = state.getReadyDevice()
    if (!target?.id) return
    const id = target.id
    const epoch = state.getSessionEpoch()
    presentation.syncEditableName()
    state.isEditingName.value = true
    void nextTick(() => {
      if (!presentation.isTargetValid(id, epoch) || !state.isEditingName.value) return
      const editor = state.nameEditorRef.value
      if (!editor) return
      editor.innerText = state.editableName.value
      placeCaretAtEnd(editor)
    })
  }
  const onNameInput = (event: Event) => {
    if (state.isReadyHost()) state.editableName.value = ((event.target as HTMLElement)?.innerText || '').replace(/\n/g, '')
  }
  const handleCopyId = async () => {
    const target = state.getReadyDevice()
    if (!target?.id) return
    const epoch = state.getSessionEpoch()
    if (await copyClipboardText(target.id) && presentation.isTargetValid(target.id, epoch)) onlyMessage(state.t('Detail.index.957187-36'))
  }
  const handleSaveName = async () => {
    if (state.savingName.value || !state.isReadyHost()) return
    const target = state.getReadyDevice()
    if (!target?.id) return
    const id = target.id
    const epoch = state.getSessionEpoch()
    const nextName = (state.editableName.value || '').trim()
    if (!nextName) { onlyMessage(state.t('Save.index.902471-7'), 'error'); return }
    if (nextName.length > 64) { onlyMessage(state.t('Save.index.902471-3'), 'error'); return }
    if (nextName === target.name) { state.isEditingName.value = false; return }
    const version = ++state.nameSaveVersion
    state.savingName.value = true
    try {
      const resp = await modifyByDeviceId(id, { name: nextName })
      if (!presentation.isTargetValid(id, epoch) || version !== state.nameSaveVersion) return
      if (resp?.success) {
        state.isEditingName.value = false
        onlyMessage(state.t('Save.index.902471-16'))
        await state.refreshAfterWrite(id)
      }
    } catch (reason) {
      if (presentation.isTargetValid(id, epoch) && version === state.nameSaveVersion) throw reason
    } finally {
      if (version === state.nameSaveVersion) state.savingName.value = false
    }
  }
  const onClick = async () => {
    const target = state.getReadyDevice()
    if (target?.id && state.isReadyHost()) await openEdgeUrl(target.id)
  }
  return { handleAction, handleDisconnect, jumpProduct, handleEditName, onNameInput, handleCopyId, handleSaveName, onClick }
}

export function useDeviceInstanceDetailHeader(options: UseDeviceInstanceDetailHeaderOptions) {
  const state = createHeaderState(options)
  const presentation = createHeaderPresentation(state)
  const panels = createHeaderPanelActions(state, presentation)
  const actions = createHeaderDeviceActions(state, presentation)
  const resetForDeviceChange = () => presentation.resetState()
  const resetOnDeactivate = () => presentation.resetState()
  watch([state.photoPanelVisible, state.tagsPanelVisible, () => state.instanceStore.current], ([photoOpen, tagsOpen]) => {
    const target = state.getReadyDevice()
    if (!target?.id) {
      state.photoPanelVisible.value = false
      state.tagsPanelVisible.value = false
      state.tagsPopoverOpen.value = false
      state.panelDeviceId = ''
      state.panelActivationEpoch = -1
      return
    }
    if (photoOpen || tagsOpen) {
      state.panelDeviceId = target.id
      state.panelActivationEpoch = state.getActivationEpoch()
    }
  })
  onScopeDispose(() => resetOnDeactivate())
  return {
    view: {
      isEditingName: state.isEditingName,
      savingName: state.savingName,
      nameEditorRef: state.nameEditorRef,
      photoPanelVisible: state.photoPanelVisible,
      photoTempSrc: state.photoTempSrc,
      photoFileInputRef: state.photoFileInputRef,
      avatarError: state.avatarError,
      tagsPopoverOpen: state.tagsPopoverOpen,
      tagsPanelVisible: state.tagsPanelVisible,
      deviceTags: presentation.deviceTags,
      avatarSrc: presentation.avatarSrc,
      visibleTags: presentation.visibleTags,
      moreTags: presentation.moreTags,
      isTagValueEmpty,
      formatTagLine: presentation.formatTagLine,
      formatTagTooltipValueOnly: presentation.formatTagTooltipValueOnly,
      ...panels,
      ...actions,
    },
    syncEditableName: presentation.syncEditableName,
    resetForDeviceChange,
    resetOnDeactivate,
  }
}
