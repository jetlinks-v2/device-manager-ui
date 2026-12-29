import { computed, ref } from 'vue'
import { createTagDraft, getTagKey, hasTagValue, serializeTagDraft, type DeviceTag } from './tagEditor'

interface TagActions {
  thingModelTags: DeviceTag[]
  savingTags: boolean
  canDeviceAction: (action: 'update') => boolean
  saveTags: (tags: DeviceTag[]) => Promise<boolean>
  removeTag: (tag: DeviceTag) => Promise<boolean>
}

export interface DeviceDetailTagsState extends TagActions {
  $t: (key: string, params?: Record<string, unknown>) => string
  tagsListRef: HTMLElement | null
  tagsExpanded: boolean
  tagsOverflow: boolean
  canRemoveTag: (tag: DeviceTag) => boolean
  formatTagTooltipValueOnly: (tag: DeviceTag) => string
  toggleTagsExpanded: () => void
}

/** 单项编辑只维护草稿和弹层；持久化及设备切换保护交给详情宿主。 */
export function useTagEditor(state: () => TagActions) {
  const activeKey = ref('')
  const draft = ref<DeviceTag>()
  const failed = ref(false)
  const adding = ref(false)
  const menuOpen = ref(false)
  const visibleTags = computed(() => state().thingModelTags.filter(tag => hasTagValue(tag.value ?? tag.formatValue)))
  // 与已展示标签使用同一判空规则，0 和 false 都属于已填写值。
  const availableTags = computed(() => state().thingModelTags.filter(tag => !hasTagValue(tag.value ?? tag.formatValue)))
  const allowed = () => state().canDeviceAction('update') && !state().savingTags

  function edit(tag: DeviceTag) {
    if (!allowed()) return
    menuOpen.value = false
    adding.value = false
    draft.value = createTagDraft(tag)
    activeKey.value = getTagKey(tag)
    failed.value = false
  }

  // 停用时即使保存未完成也要收起浮层，旧请求不能在恢复后污染新草稿。
  let editorVersion = 0
  function reset() {
    editorVersion++
    menuOpen.value = false
    adding.value = false
    activeKey.value = ''
    draft.value = undefined
    failed.value = false
  }

  function close() {
    if (!state().savingTags) reset()
  }

  function setMenuOpen(open: boolean) {
    if (open && (!allowed() || !availableTags.value.length)) return
    if (open) close()
    menuOpen.value = open
  }

  function add(tag: DeviceTag) {
    if (!allowed() || !availableTags.value.some(item => getTagKey(item) === getTagKey(tag))) return
    edit(tag)
    adding.value = true
  }

  async function save() {
    if (!draft.value || !allowed()) return
    failed.value = false
    const version = editorVersion
    try {
      const success = await state().saveTags([serializeTagDraft(draft.value)])
      if (version !== editorVersion) return
      if (success) close()
      else failed.value = true
    } catch {
      // 保存失败保持弹层和草稿，允许再次保存。
      if (version === editorVersion) failed.value = true
    }
  }

  async function remove(tag: DeviceTag) {
    if (!allowed()) return
    failed.value = false
    const version = editorVersion
    try {
      const success = await state().removeTag(tag)
      if (version !== editorVersion) return
      if (success) close()
      else failed.value = true
    } catch {
      if (version === editorVersion) failed.value = true
    }
  }

  return { activeKey, draft, failed, adding, menuOpen, visibleTags, availableTags, setMenuOpen, add, edit, close, reset, save, remove }
}
