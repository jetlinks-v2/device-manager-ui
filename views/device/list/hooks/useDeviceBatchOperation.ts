import { computed, onScopeDispose, reactive, shallowRef } from 'vue'
import type { Subscription } from 'rxjs'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave } from 'vue-router'
import { useEventListener } from '@vueuse/core'
import { previewDeviceBatch, runDeviceBatch, type DeviceBatchTarget } from '../../../../api/deviceBatch'

export interface DeviceBatchModel {
  target: DeviceBatchTarget
  phase: 'preparing' | 'ready' | 'prepareError' | 'running' | 'completed' | 'interrupted' | 'stopped'
  expected?: number
  processed: number
  succeeded?: number
  failed?: number
  remaining: number
  error: string
  lastFailure: string
  confirmStop: boolean
}

export function useDeviceBatchOperation(
  onClose: (completed: boolean) => void,
  canExecute: (action: DeviceBatchTarget['action']) => boolean = () => true,
) {
  const { t } = useI18n()
  const model = shallowRef<DeviceBatchModel>()
  const allowed = computed(() => !!model.value && canExecute(model.value.target.action))
  let subscription: Subscription | undefined
  const running = computed(() => model.value?.phase === 'running')
  const errorText = (error: unknown) => error instanceof Error ? error.message : t('DeviceBatch.requestFailed')
  function interrupt(current: DeviceBatchModel, error: string, phase: 'interrupted' | 'stopped' = 'interrupted') {
    current.confirmStop = false
    current.error = error
    current.remaining = Math.max((current.target.ids?.length ?? current.expected ?? 0) - current.processed, 0)
    current.phase = phase
  }

  async function prepare(autoStart = false) {
    const current = model.value
    if (!current || (current.phase !== 'ready' && current.phase !== 'prepareError')) return
    current.phase = 'preparing'
    current.error = ''
    try {
      const expected = await previewDeviceBatch(current.target)
      if (model.value !== current) return
      current.expected = expected
      current.phase = 'ready'
      if (autoStart && expected > 0) start()
    } catch (error) {
      if (model.value !== current) return
      current.error = errorText(error)
      current.phase = 'prepareError'
    }
  }
  function open(target: DeviceBatchTarget, autoStart = false) {
    if (model.value || !canExecute(target.action)) return
    // 确认、统计与执行共用同一目标快照，后续列表筛选不会改变它。
    model.value = reactive<DeviceBatchModel>({ target: JSON.parse(JSON.stringify(target)) as DeviceBatchTarget, phase: 'ready', processed: 0, remaining: 0,
      error: '', lastFailure: '', confirmStop: false })
    void prepare(autoStart)
  }
  function start() {
    const current = model.value
    if (!current || current.phase !== 'ready' || !current.expected || !canExecute(current.target.action)) return
    current.phase = 'running'
    try {
      subscription = runDeviceBatch(current.target).subscribe({
        next: update => {
          if (model.value !== current) return
          current.processed += update.processed
          if (update.succeeded !== undefined) current.succeeded = (current.succeeded ?? 0) + update.succeeded
          if (update.failed !== undefined) current.failed = (current.failed ?? 0) + update.failed
          if (update.message && update.failed) current.lastFailure = update.message
        },
        error: error => { if (model.value === current) interrupt(current, errorText(error)) },
        complete: () => {
          if (model.value !== current) return
          current.remaining = Math.max((current.target.ids?.length ?? current.expected ?? 0) - current.processed, 0)
          current.confirmStop = false
          current.phase = 'completed'
        },
      })
    } catch (error) {
      interrupt(current, errorText(error))
    }
  }
  function close() {
    const current = model.value
    if (!current) return
    if (running.value) { current.confirmStop = true; return }
    subscription?.unsubscribe()
    model.value = undefined
    if (current.phase === 'completed' || current.phase === 'interrupted' || current.phase === 'stopped') {
      onClose(current.phase === 'completed' && !current.failed && !current.remaining)
    }
  }
  function stop() {
    if (!model.value || !running.value) return
    subscription?.unsubscribe()
    model.value.confirmStop = false
    interrupt(model.value, t('DeviceBatch.stoppedHint'), 'stopped')
  }
  onScopeDispose(() => { subscription?.unsubscribe(); model.value = undefined })
  onBeforeRouteLeave(() => {
    if (running.value) { close(); return false }
  })
  useEventListener('beforeunload', event => {
    if (running.value) { event.preventDefault(); event.returnValue = '' }
  })
  return { model, allowed, running, open, start, retry: () => prepare(), close, stop }
}
