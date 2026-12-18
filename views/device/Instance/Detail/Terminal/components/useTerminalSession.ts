import { nextTick, onActivated, onDeactivated, onMounted, onScopeDispose, ref, watch } from 'vue'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { FitAddon } from '@xterm/addon-fit'
import { debounce } from 'lodash-es'
import { randomString, onlyMessage } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'
import type { Subscription } from 'rxjs'
import { getWebSocket, sendWebSocketMessage } from '../websocket'
export interface TerminalSessionProps {
  deviceId: string
  online: boolean
  active?: boolean
}

/** xterm 实例与建立会话的定时器归属当前标签，停用时释放并在重新激活后恢复。 */
export function useTerminalSession(props: Readonly<TerminalSessionProps>) {
  const { t: $t } = useI18n(),
    terminalRef = ref<HTMLElement>(),
    started = ref(false),
    starting = ref(false),
    sessionId = ref<string>()
  const fitAddon = new FitAddon(),
    setupRequestId = `terminal_setup_${randomString(8)}`
  let term: Terminal | undefined,
    subscription: Subscription | undefined,
    fitTimer: ReturnType<typeof setTimeout> | undefined,
    setupTimer: ReturnType<typeof setTimeout> | undefined
  let disposed = false,
    active = true,
    version = 0,
    resume = false
  function sendData(input = '') {
    if (!active || !sessionId.value) return
    sendWebSocketMessage(
      `terminal_data_${randomString(8)}`,
      '/xterm/data',
      { sessionId: sessionId.value, _ignore_complete: true, input },
      props.deviceId,
    )
  }
  function sendResize() {
    if (!active || !sessionId.value || !term) return
    sendWebSocketMessage(
      `terminal_resize_${randomString(8)}`,
      '/xterm/resize',
      { sessionId: sessionId.value, columns: term.cols, rows: term.rows },
      props.deviceId,
    )
  }
  function initTerm() {
    const host = terminalRef.value
    if (!host) return
    // 旧配置中 rendererType、bellStyle、LogLevel 和 theme.lineHeight 已不属于当前 xterm 契约。
    term = new Terminal({
      convertEol: true,
      disableStdin: false,
      cursorStyle: 'underline',
      cursorBlink: true,
      cols: 100,
      rows: 45,
      theme: { foreground: '#14e264', cursor: 'help' },
      rightClickSelectsWord: true,
      screenReaderMode: true,
      allowProposedApi: true,
    })
    term.loadAddon(fitAddon)
    term.open(host)
    fitTimer = setTimeout(() => {
      if (!disposed && active) fitAddon.fit()
    }, 5)
    term.onData(sendData)
  }
  function initSession(identity: number, id: string) {
    if (disposed || !active || identity !== version || id !== props.deviceId || !terminalRef.value) return
    const style = window.getComputedStyle(terminalRef.value),
      columns = Math.max(40, Math.floor(parseInt(style.width || '0', 10) / 14)),
      rows = Math.max(10, Math.floor(parseInt(style.height || '0', 10) / 14 - 1))
    subscription = getWebSocket(setupRequestId, '/xterm/setup', { columns, rows }, id).subscribe((response) => {
      if (disposed || !active || identity !== version || id !== props.deviceId) return
      if (!response.payload?.sessionId) {
        onlyMessage($t('Terminal.index.488144-0'))
        starting.value = false
        return
      }
      sessionId.value = response.payload.sessionId
      term?.write(typeof response.payload.output === 'string' ? response.payload.output : '')
      started.value = true
      starting.value = false
      if (props.active) fitTerminal()
    })
  }
  async function startTerminal() {
    if (disposed || !active || started.value || starting.value) return
    if (!props.online) {
      onlyMessage($t('Terminal.index.remote-16'))
      return
    }
    starting.value = true
    const identity = ++version,
      id = props.deviceId
    await nextTick()
    if (disposed || !active || identity !== version) return
    if (!term) initTerm()
    setupTimer = setTimeout(() => initSession(identity, id), 300)
  }
  const resizeTerm = debounce(() => {
    if (active && started.value) {
      fitAddon.fit()
      sendResize()
    }
  }, 300)
  function fitTerminal() {
    void nextTick(() => {
      if (!disposed && active && started.value) {
        fitAddon.fit()
        sendResize()
      }
    })
  }
  function pause() {
    version++
    clearTimeout(fitTimer)
    clearTimeout(setupTimer)
    resizeTerm.cancel()
    subscription?.unsubscribe()
    subscription = undefined
    sessionId.value = undefined
    started.value = false
    starting.value = false
  }
  watch(
    () => props.active,
    (value) => {
      if (value) fitTerminal()
    },
  )
  watch(
    () => props.deviceId,
    () => {
      pause()
      resume = false
    },
  )
  watch(
    () => props.online,
    (online) => {
      if (!online) {
        resume = started.value || starting.value
        pause()
      } else if (active && resume) {
        resume = false
        void startTerminal()
      }
    },
  )
  onMounted(() => window.addEventListener('resize', resizeTerm))
  onDeactivated(() => {
    resume = started.value || starting.value
    active = false
    pause()
  })
  onActivated(() => {
    active = true
    if (resume) {
      resume = false
      void startTerminal()
    }
  })
  onScopeDispose(() => {
    disposed = true
    active = false
    pause()
    window.removeEventListener('resize', resizeTerm)
    term?.dispose()
    term = undefined
  })
  return { $t, terminalRef, started, starting, startTerminal, fitTerminal }
}
