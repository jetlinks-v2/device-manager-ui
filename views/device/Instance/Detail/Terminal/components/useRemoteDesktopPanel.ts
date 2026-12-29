import { useRemoteDesktopViewport } from './useRemoteDesktopViewport'
import { useRemoteDesktopCredentials } from './useRemoteDesktopCredentials'
import { useRemoteDesktopDock } from './useRemoteDesktopDock'
import { getToken, onlyMessage } from '@jetlinks-web/utils'
import { getBaseApi } from '@jetlinks-web-core/utils'
import { TOKEN_KEY_URL } from '@jetlinks-web/constants'
import RFB from '@novnc/novnc/lib/rfb'
import { useI18n } from 'vue-i18n'
import { ref } from 'vue'
import { computed } from 'vue'
import { watch } from 'vue'
import { onMounted } from 'vue'
import { onBeforeUnmount } from 'vue'
import { nextTick } from 'vue'
import type { RemoteDesktopPanelProps } from './remoteDesktop.types'
export type { RemoteDesktopPanelProps } from './remoteDesktop.types'
/**
 * 远程桌面会话拥有目标地址、RFB 实例、连接锁和视口停靠状态，连接与断开由本 Hook 统一写入。
 * 设备/目标变化时使旧连接回调失效，连接超时和 RFB 实例在断开或卸载时释放。当前消费树未包
 * KeepAlive，若后续引入停用/恢复需补充 onDeactivated/onActivated 会话边界；组件仅绑定状态与事件。
 */
export function useRemoteDesktopPanel(props: Readonly<RemoteDesktopPanelProps>) {
  const { t: $t } = useI18n()
  const REMOTE_DESKTOP_TARGET_KEY = 'device_terminal_remote_desktop_target'
  const vncHost = ref('127.0.0.1')
  const vncPort = ref<number>(5900)
  const connecting = ref(false)
  const disconnecting = ref(false)
  const connected = ref(false)
  const connectionError = ref('')
  let rfb: InstanceType<typeof RFB> | null = null
  const viewport = useRemoteDesktopViewport({
    client: {
      get current() {
        return rfb
      },
    },
    connected,
    connecting,
    clampDockPosition: () => clampDockPosition(),
  })
  const {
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
  } = viewport
  const {
    dockRef,
    dockExpanded,
    dockStyle,
    clampDockPositionValues,
    clampDockPosition,
    loadDockPos,
    saveDockPos,
    onDockPointerMove,
    onDockPointerEnd,
    onDockPointerDown,
    onDocPointerDown,
  } = useRemoteDesktopDock(props, contentRef, connected)
  let suppressDisconnectError = false
  const CONNECT_TIMEOUT_MS = 20000
  let connectTimeoutId: ReturnType<typeof setTimeout> | null = null
  const clearConnectTimeout = () => {
    if (connectTimeoutId) {
      clearTimeout(connectTimeoutId)
      connectTimeoutId = null
    }
  }
  const scheduleConnectTimeout = () => {
    clearConnectTimeout()
    connectTimeoutId = setTimeout(() => {
      connectTimeoutId = null
      if (!connecting.value || connected.value) return
      const msg = $t('Terminal.index.remote-58') as string
      connectionError.value = msg
      onlyMessage(msg, 'error')
      if (rfb) {
        suppressDisconnectError = true
        try {
          rfb.disconnect()
        } catch (_e) {
          rfb = null
          clearScreen()
          connecting.value = false
        }
      } else {
        connecting.value = false
      }
    }, CONNECT_TIMEOUT_MS)
  }
  const {
    authModalVisible,
    authSubmitting,
    authUsername,
    authPassword,
    credentialTypes,
    authPasswordInputRef,
    needUsername,
    needPassword,
    onCredentialsRequired,
    focusPasswordOrSubmit,
    submitCredentials,
    cancelCredentials,
  } = useRemoteDesktopCredentials({
    client: () => rfb,
    contentRef,
    connecting,
    clearConnectTimeout,
    handleDisconnect: () => handleDisconnect(),
  })
  const saveTarget = () => {
    const host = vncHost.value.trim()
    const port = Number(vncPort.value)
    if (!host || !Number.isFinite(port) || port < 1 || port > 65535) return
    localStorage.setItem(
      REMOTE_DESKTOP_TARGET_KEY,
      JSON.stringify({
        host,
        port,
      }),
    )
  }
  const loadTarget = () => {
    const raw = localStorage.getItem(REMOTE_DESKTOP_TARGET_KEY)
    if (!raw) return
    try {
      const target = JSON.parse(raw)
      const host = String(target?.host || '').trim()
      const port = Number(target?.port)
      if (host) {
        vncHost.value = host
      }
      if (Number.isFinite(port) && port >= 1 && port <= 65535) {
        vncPort.value = port
      }
    } catch (_e) {
      /* ignore invalid cache */
    }
  }
  const buildTcpProxyWsUrl = (): string => {
    const token = getToken()
    if (!token) return ''
    const protocol = document.location.protocol.replace('http', 'ws')
    const host = encodeURIComponent(vncHost.value.trim())
    const port = Number(vncPort.value)
    return `${protocol}//${document.location.host}${getBaseApi()}/edge/device/${props.deviceId}/_ws/tcp-proxy?host=${host}&port=${port}&${TOKEN_KEY_URL}=${token}`
  }
  const canConnect = computed(
    () =>
      !!props.deviceId &&
      props.online &&
      !!vncHost.value.trim() &&
      Number.isFinite(Number(vncPort.value)) &&
      Number(vncPort.value) >= 1 &&
      Number(vncPort.value) <= 65535,
  )
  const onRfbDisconnect = (e: CustomEvent<{ clean: boolean }>) => {
    clearConnectTimeout()
    rfb = null
    clearScreen()
    connected.value = false
    connecting.value = false
    authModalVisible.value = false
    authSubmitting.value = false
    authUsername.value = ''
    authPassword.value = ''
    credentialTypes.value = []
    const skipMsg = suppressDisconnectError
    suppressDisconnectError = false
    // noVNC：服务端/网络导致 WebSocket 关闭时，connected 分支可能不会走 _fail，detail.clean 仍为 true，
    // 仅靠 !clean 会漏提示。除主动断开（suppressDisconnectError）外，一律按连接失败提示。
    if (!skipMsg) {
      const msg = $t('Terminal.index.remote-33') as string
      connectionError.value = msg
      onlyMessage(msg, 'error')
    }
  }
  const onRfbSecurityFailure = () => {
    clearConnectTimeout()
    const msg = $t('Terminal.index.remote-33') as string
    connectionError.value = msg
    onlyMessage(msg, 'error')
    suppressDisconnectError = true
    connecting.value = false
    if (rfb) {
      try {
        rfb.disconnect()
      } catch (_e) {
        rfb = null
        clearScreen()
      }
    }
  }
  const handleConnect = () => {
    if (!canConnect.value || rfb) return
    connectionError.value = ''
    if (!getToken()) {
      const msg = $t('Terminal.index.remote-34') as string
      connectionError.value = msg
      onlyMessage(msg, 'error')
      return
    }
    const wsUrl = buildTcpProxyWsUrl()
    if (!wsUrl) {
      const msg = $t('Terminal.index.remote-34') as string
      connectionError.value = msg
      onlyMessage(msg, 'error')
      return
    }
    const el = screenContainerRef.value
    if (!el) return

    connecting.value = true
    try {
      rfb = new RFB(el, wsUrl)
      rfb.scaleViewport = true
      rfb.resizeSession = true
      rfb.clipViewport = false

      scheduleConnectTimeout()
      rfb.addEventListener('connect', () => {
        clearConnectTimeout()
        connectionError.value = ''
        connecting.value = false
        connected.value = true
        applyViewMode()
      })
      rfb.addEventListener('credentialsrequired', onCredentialsRequired as EventListener)
      rfb.addEventListener('securityfailure', onRfbSecurityFailure as EventListener)
      rfb.addEventListener('disconnect', onRfbDisconnect as EventListener)
    } catch (_e) {
      clearConnectTimeout()
      connecting.value = false
      rfb = null
      clearScreen()
      const msg = $t('Terminal.index.remote-33') as string
      connectionError.value = msg
      onlyMessage(msg, 'error')
    }
  }
  const handleDisconnect = () => {
    authModalVisible.value = false
    authSubmitting.value = false
    if (!rfb) return
    disconnecting.value = true
    try {
      suppressDisconnectError = true
      connectionError.value = ''
      rfb.disconnect()
    } catch (_e) {
      rfb = null
      clearScreen()
      connected.value = false
    } finally {
      disconnecting.value = false
    }
  }
  watch(
    () => props.deviceId,
    () => {
      if (rfb) {
        suppressDisconnectError = true
        rfb.disconnect()
      } else {
        clearScreen()
        connected.value = false
      }
    },
  )
  watch(
    () => props.online,
    (v) => {
      if (!v && rfb) {
        suppressDisconnectError = true
        rfb.disconnect()
      }
    },
  )
  watch(viewMode, () => {
    saveViewMode()
    applyViewMode()
  })
  watch(dockExpanded, () => {
    nextTick(() => clampDockPosition())
  })
  watch(connected, (v) => {
    if (!v) {
      dockExpanded.value = false
    }
  })
  watch([vncHost, vncPort], () => {
    saveTarget()
    connectionError.value = ''
  })
  onBeforeUnmount(() => {
    clearConnectTimeout()
    window.removeEventListener('pointermove', onDockPointerMove)
    window.removeEventListener('pointerup', onDockPointerEnd)
    document.removeEventListener('pointerdown', onDocPointerDown)
    if (rfb) {
      suppressDisconnectError = true
      try {
        rfb.disconnect()
      } catch (_e) {
        /* ignore */
      }
      rfb = null
    }
    clearScreen()
  })
  onMounted(() => {
    loadTarget()
    loadDockPos()
  })
  return {
    $t,
    dockRef,
    dockExpanded,
    dockStyle,
    vncHost,
    vncPort,
    connecting,
    disconnecting,
    connected,
    connectionError,
    authModalVisible,
    authSubmitting,
    authUsername,
    authPassword,
    screenContainerRef,
    contentRef,
    authPasswordInputRef,
    isFullscreen,
    viewMode,
    needUsername,
    needPassword,
    onDockPointerDown,
    canConnect,
    focusPasswordOrSubmit,
    submitCredentials,
    cancelCredentials,
    handleConnect,
    handleDisconnect,
    toggleFullscreen,
  }
}
