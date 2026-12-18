import { onlyMessage } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'
import { ref, nextTick, onMounted, onScopeDispose, type Ref } from 'vue'
import type RFB from '@novnc/novnc/lib/rfb'
/** 远程桌面画布、全屏和可见性观察独占 DOM 生命周期。 */
export function useRemoteDesktopViewport(options: {
  client: { readonly current: InstanceType<typeof RFB> | null }
  connected: Ref<boolean>
  connecting: Ref<boolean>
  clampDockPosition: () => void
}) {
  let disposed = false
  const { connected, connecting, clampDockPosition } = options
  const { t: $t } = useI18n()
  const VIEW_MODE_KEY = 'device_terminal_remote_desktop_view_mode'
  const screenContainerRef = ref<HTMLElement | null>(null)
  const contentRef = ref<HTMLElement | null>(null)
  const isFullscreen = ref(false)
  const viewMode = ref<'fit' | 'scroll'>('fit')
  let resizeObserver: ResizeObserver | null = null
  let contentResizeObserver: ResizeObserver | null = null
  let visibilityObserver: IntersectionObserver | null = null
  const loadViewMode = () => {
    const v = localStorage.getItem(VIEW_MODE_KEY)
    if (v === 'scroll' || v === 'fit') {
      viewMode.value = v
    }
  }
  const saveViewMode = () => {
    localStorage.setItem(VIEW_MODE_KEY, viewMode.value)
  }
  const applyViewMode = () => {
    if (!options.client.current) return
    if (viewMode.value === 'fit') {
      options.client.current.scaleViewport = true
      options.client.current.clipViewport = false
      options.client.current.resizeSession = true
    } else {
      options.client.current.scaleViewport = false
      options.client.current.clipViewport = false
      options.client.current.resizeSession = true
    }
    nextTick(() => onContainerResize())
  }
  const clearScreen = () => {
    if (screenContainerRef.value) {
      screenContainerRef.value.innerHTML = ''
    }
  }
  const onFullscreenChange = () => {
    isFullscreen.value = document.fullscreenElement === contentRef.value
    nextTick(() => onContainerResize())
  }
  const toggleFullscreen = async () => {
    const el = contentRef.value
    if (!el) return
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen()
      } else if (document.fullscreenElement === el) {
        await document.exitFullscreen()
      } else {
        await document.exitFullscreen()
        await el.requestFullscreen()
      }
    } catch (_e) {
      onlyMessage($t('Terminal.index.remote-45') as string, 'warning')
    }
  }
  const onContainerResize = () => {
    if (!options.client.current || !screenContainerRef.value) return
    try {
      window.dispatchEvent(new Event('resize'))
    } catch (_e) {
      /* ignore */
    }
  }
  onMounted(() => {
    loadViewMode()

    document.addEventListener('fullscreenchange', onFullscreenChange)

    nextTick(() => {
      if (disposed) return
      const el = screenContainerRef.value
      if (el) {
        resizeObserver = new ResizeObserver(() => onContainerResize())
        resizeObserver.observe(el)
      }
      if (contentRef.value) {
        contentResizeObserver = new ResizeObserver(() => {
          clampDockPosition()
        })
        contentResizeObserver.observe(contentRef.value)
      }

      if (contentRef.value) {
        visibilityObserver = new IntersectionObserver(
          (entries) => {
            // 切换 accessMode 时组件会被 v-show 隐藏/显示
            // 重新可见时重算 noVNC 画布尺寸，避免“回来屏幕没了”
            const hit = entries.some((e) => e.isIntersecting)
            if (!hit) return
            nextTick(() => {
              if (connected.value && !options.client.current) {
                // 理论上 connected=true 时 options.client.current 必须存在；若出现不一致，回退到未连接态
                connected.value = false
                connecting.value = false
              }
              if (options.client.current) {
                applyViewMode()
              }
            })
          },
          { threshold: 0.01 },
        )
        visibilityObserver.observe(contentRef.value)
      }

      clampDockPosition()
    })
  })
  onScopeDispose(() => {
    disposed = true
    document.removeEventListener('fullscreenchange', onFullscreenChange)
    if (document.fullscreenElement === contentRef.value) void document.exitFullscreen().catch(() => {})
    resizeObserver?.disconnect()
    contentResizeObserver?.disconnect()
    visibilityObserver?.disconnect()
  })
  return {
    screenContainerRef,
    contentRef,
    isFullscreen,
    viewMode,
    loadViewMode,
    saveViewMode,
    applyViewMode,
    clearScreen,
    onFullscreenChange,
    toggleFullscreen,
    onContainerResize,
  }
}
