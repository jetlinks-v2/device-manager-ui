import { reactive, ref, onMounted, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'

/** 文件空白区域右键菜单只处理定位与用户操作意图。 */
export function useRemoteFileContextMenu() {
  const { t: $t } = useI18n()

  const contentRef = ref<HTMLElement>()
  const contentMenuVisible = ref(false)
  const contentMenuPosition = reactive({
    x: 0,
    y: 0,
  })
  const closeContentMenu = () => {
    contentMenuVisible.value = false
  }
  const handleContentContextMenu = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null
    if (target?.closest('.file-manager-panel__row')) {
      closeContentMenu()
      return
    }

    const container = contentRef.value
    if (!container) return

    const rect = container.getBoundingClientRect()
    contentMenuPosition.x = Math.max(8, Math.min(event.clientX - rect.left, rect.width - 180))
    contentMenuPosition.y = Math.max(8, Math.min(event.clientY - rect.top, rect.height - 180))
    contentMenuVisible.value = true
  }
  const runContentMenuAction = (handler: () => void) => {
    closeContentMenu()
    handler()
  }
  onMounted(() => window.addEventListener('click', closeContentMenu))
  onScopeDispose(() => window.removeEventListener('click', closeContentMenu))
  return {
    contentRef,
    contentMenuVisible,
    contentMenuPosition,
    closeContentMenu,
    handleContentContextMenu,
    runContentMenuAction,
  }
}
