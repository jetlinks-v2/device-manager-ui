import { randomString } from '@jetlinks-web/utils'
import { closeWs } from '../websocket'
import { useI18n } from 'vue-i18n'
import { ref } from 'vue'
import { watch } from 'vue'
import { onScopeDispose, onActivated, onDeactivated } from 'vue'
import { nextTick } from 'vue'

export type TerminalPanelProps = {
  deviceId: string
  online: boolean
}

/** 管理TerminalPanel的响应式展示状态与交互。 */
export function useTerminalPanel(props: Readonly<TerminalPanelProps>) {
  let disposed = false,
    active = true
  let fitFrame: number | undefined, fitTimer: ReturnType<typeof setTimeout> | undefined
  const { t: $t } = useI18n()
  const tabs = ref([{ key: randomString(8), title: `${$t('Terminal.index.remote-0')} 1` }])
  const activeKey = ref(tabs.value[0].key)
  const sessionRefs = ref<Record<string, any>>({})
  const setSessionRef = (el: any, key: string) => {
    if (el) {
      sessionRefs.value[key] = el
    } else {
      delete sessionRefs.value[key]
    }
  }
  const fitActiveSession = () => {
    const ref = sessionRefs.value[activeKey.value]
    ref?.fitTerminal?.()
  }
  const fitAfterVisible = () => {
    nextTick(() => {
      if (disposed || !active) return
      fitActiveSession()
      if (fitFrame !== undefined) cancelAnimationFrame(fitFrame)
      clearTimeout(fitTimer)
      fitFrame = requestAnimationFrame(() => {
        if (!disposed) fitActiveSession()
      })
      fitTimer = setTimeout(() => {
        if (!disposed) fitActiveSession()
      }, 80)
    })
  }
  const addTab = () => {
    const nextIndex = tabs.value.length + 1
    const item = { key: randomString(8), title: `${$t('Terminal.index.remote-0')} ${nextIndex}` }
    tabs.value.push(item)
    activeKey.value = item.key
    fitAfterVisible()
  }
  const removeTab = (targetKey: string) => {
    if (tabs.value.length === 1) return
    const idx = tabs.value.findIndex((tab) => tab.key === targetKey)
    tabs.value = tabs.value.filter((tab) => tab.key !== targetKey)
    if (activeKey.value === targetKey) {
      const next = tabs.value[Math.max(0, idx - 1)] || tabs.value[0]
      activeKey.value = next.key
    }
    fitAfterVisible()
  }
  const onEdit = (targetKey: string | number | MouseEvent | KeyboardEvent, action: 'add' | 'remove') => {
    if (action === 'add') {
      addTab()
      return
    }
    if (typeof targetKey === 'string') {
      removeTab(targetKey)
    }
  }
  onScopeDispose(() => {
    // 终端 websocket 使用共享连接，离开组件时统一关闭。
    disposed = true
    if (fitFrame !== undefined) cancelAnimationFrame(fitFrame)
    clearTimeout(fitTimer)
    closeWs(props.deviceId)
  })
  watch(activeKey, () => {
    fitAfterVisible()
  })
  function cancelFit() {
    if (fitFrame !== undefined) cancelAnimationFrame(fitFrame)
    clearTimeout(fitTimer)
  }
  onDeactivated(() => {
    active = false
    cancelFit()
    closeWs(props.deviceId)
  })
  onActivated(() => {
    active = true
    fitAfterVisible()
  })
  watch(
    () => props.deviceId,
    (_id, previous) => closeWs(previous),
  )
  watch(
    () => props.online,
    (value) => {
      if (!value) closeWs(props.deviceId)
    },
  )
  return { fitActiveSession, fitAfterVisible, tabs, activeKey, setSessionRef, onEdit }
}
