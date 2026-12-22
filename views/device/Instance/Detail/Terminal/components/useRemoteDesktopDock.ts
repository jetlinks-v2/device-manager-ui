import { onMounted, onScopeDispose, ref } from 'vue'
import { computed } from 'vue'
import { nextTick } from 'vue'
import type { Ref } from 'vue'
import type { RemoteDesktopPanelProps } from './remoteDesktop.types'

export function useRemoteDesktopDock(
  props: Readonly<RemoteDesktopPanelProps>,
  contentRef: Ref<HTMLElement | null>,
  connected: Ref<boolean>,
) {
  const REMOTE_DESKTOP_DOCK_POS_KEY = 'device_terminal_remote_desktop_dock_pos'
  const dockRef = ref<HTMLElement | null>(null)
  const dockExpanded = ref(false)
  const dockPos = ref<{ left: number; top: number } | null>(null)
  const DOCK_DRAG_THRESHOLD = 6
  let dockPointer: {
    startX: number
    startY: number
    sl: number
    st: number
    dragging: boolean
    captureEl: HTMLElement
  } | null = null
  const dockStyle = computed(() => {
    if (!dockPos.value) {
      return { right: '16px', top: '16px', left: 'auto' as const }
    }
    return { left: `${dockPos.value.left}px`, top: `${dockPos.value.top}px`, right: 'auto' as const }
  })
  const clampDockPositionValues = (left: number, top: number, pw: number, ph: number, dw: number, dh: number) => {
    const l = Math.max(8, Math.min(left, pw - dw - 8))
    const t = Math.max(8, Math.min(top, ph - dh - 8))
    return { left: l, top: t }
  }
  const clampDockPosition = () => {
    if (!contentRef.value || !dockRef.value || !dockPos.value) return
    const pr = contentRef.value.getBoundingClientRect()
    // v-show(display:none) 时 rect 可能为 0，避免把 dock 夹到错误的 left=8 之类位置
    if (pr.width <= 0 || pr.height <= 0) return
    const dr = dockRef.value.getBoundingClientRect()
    if (dr.width <= 0 || dr.height <= 0) return
    const c = clampDockPositionValues(dockPos.value.left, dockPos.value.top, pr.width, pr.height, dr.width, dr.height)
    if (c.left !== dockPos.value.left || c.top !== dockPos.value.top) {
      dockPos.value = c
    }
  }
  const loadDockPos = () => {
    const raw = localStorage.getItem(REMOTE_DESKTOP_DOCK_POS_KEY)
    if (!raw) return
    try {
      const p = JSON.parse(raw)
      if (typeof p.left === 'number' && typeof p.top === 'number') {
        dockPos.value = { left: p.left, top: p.top }
      }
    } catch (_e) {
      /* ignore */
    }
  }
  const saveDockPos = () => {
    if (dockPos.value) {
      localStorage.setItem(REMOTE_DESKTOP_DOCK_POS_KEY, JSON.stringify(dockPos.value))
    }
  }
  const onDockPointerMove = (e: PointerEvent) => {
    if (!dockPointer || !contentRef.value || !dockRef.value) return
    const dx = e.clientX - dockPointer.startX
    const dy = e.clientY - dockPointer.startY
    if (!dockPointer.dragging && (Math.abs(dx) > DOCK_DRAG_THRESHOLD || Math.abs(dy) > DOCK_DRAG_THRESHOLD)) {
      dockPointer.dragging = true
    }
    if (!dockPointer.dragging) return
    const pr = contentRef.value.getBoundingClientRect()
    const dr = dockRef.value.getBoundingClientRect()
    const nl = dockPointer.sl + dx
    const nt = dockPointer.st + dy
    dockPos.value = clampDockPositionValues(nl, nt, pr.width, pr.height, dr.width, dr.height)
  }
  const onDockPointerEnd = (e: PointerEvent) => {
    if (!dockPointer) return
    try {
      dockPointer.captureEl.releasePointerCapture(e.pointerId)
    } catch (_e) {
      /* ignore */
    }
    const dragged = dockPointer.dragging
    window.removeEventListener('pointermove', onDockPointerMove)
    window.removeEventListener('pointerup', onDockPointerEnd)
    dockPointer = null
    if (dragged) {
      saveDockPos()
    } else {
      dockExpanded.value = !dockExpanded.value
      nextTick(() => clampDockPosition())
    }
  }
  const onDockPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    const parent = contentRef.value
    const dock = dockRef.value
    if (!parent || !dock) return
    e.preventDefault()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const pr = parent.getBoundingClientRect()
    const dr = dock.getBoundingClientRect()
    let curLeft = dockPos.value?.left
    let curTop = dockPos.value?.top
    if (curLeft == null || curTop == null) {
      curLeft = dr.left - pr.left
      curTop = dr.top - pr.top
      dockPos.value = { left: curLeft, top: curTop }
    }
    dockPointer = {
      startX: e.clientX,
      startY: e.clientY,
      sl: curLeft,
      st: curTop,
      dragging: false,
      captureEl: el,
    }
    window.addEventListener('pointermove', onDockPointerMove)
    window.addEventListener('pointerup', onDockPointerEnd)
  }
  const onDocPointerDown = (e: PointerEvent) => {
    if (!dockExpanded.value) return
    if (!props.online || !connected.value) return
    const dock = dockRef.value
    if (!dock) return
    const target = e.target as Node | null
    if (!target) return
    // 点击 dock 外，自动收起展开面板
    if (!dock.contains(target)) {
      dockExpanded.value = false
    }
  }
  onMounted(() => document.addEventListener('pointerdown', onDocPointerDown))
  onScopeDispose(() => {
    window.removeEventListener('pointermove', onDockPointerMove)
    window.removeEventListener('pointerup', onDockPointerEnd)
    document.removeEventListener('pointerdown', onDocPointerDown)
  })
  return {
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
  }
}
