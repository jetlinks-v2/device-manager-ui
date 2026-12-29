import { speedTestByEdge } from '../../../../../../api/instance'
import { onlyMessage } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'
import { ref } from 'vue'
import { reactive } from 'vue'
import { computed } from 'vue'
import { watch } from 'vue'
import { onBeforeUnmount } from 'vue'

type SpeedSample = {
  index: number
  count: number
  bytes: number
  bytesText: string
  throughput: number
  throughputText: string
  timeText: string
}
export type NetworkDebugPanelProps = {
  deviceId: string
  online: boolean
}

/** 管理NetworkDebugPanel的响应式展示状态与交互。 */
export function useNetworkDebugPanel(props: Readonly<NetworkDebugPanelProps>) {
  const { t: $t } = useI18n()
  const formState = reactive({
    byteLength: 1024,
    duration: 1,
    concurrency: 1,
    duplex: true,
    random: false,
  })
  const running = ref(false)
  const errorMessage = ref('')
  const samples = ref<SpeedSample[]>([])
  let sampleIndex = 0
  let speedTestSubscription: { unsubscribe: () => void } | null = null
  const durationSeconds = computed(() => Math.max(Number(formState.duration) || 1, 1))
  const displaySamples = computed(() => samples.value.slice(-20).reverse())
  const currentThroughput = computed(() => {
    return samples.value.length ? samples.value[samples.value.length - 1].throughputText : '-'
  })
  const peakThroughput = computed(() => {
    if (!samples.value.length) return '-'
    const value = Math.max(...samples.value.map((item) => item.throughput))
    return formatThroughput(value)
  })
  const totalTraffic = computed(() => {
    const value = samples.value.reduce((total, item) => total + item.bytes, 0)
    return samples.value.length ? formatBytes(value) : '-'
  })
  const totalCount = computed(() => {
    const value = samples.value.reduce((total, item) => total + item.count, 0)
    return samples.value.length ? `${value}` : '-'
  })
  const formatBytes = (value?: number | string) => {
    const num = Number(value)
    if (!Number.isFinite(num) || num < 0) return '-'
    if (num < 1024) return `${Math.round(num)} B`
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(2)} KB`
    if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`
    return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`
  }
  const formatThroughput = (value?: number | string) => {
    const text = formatBytes(value)
    return text === '-' ? text : `${text}/s`
  }
  const buildErrorMessage = (err: any) => {
    return err?.message || err?.response?.message || err?.error || `${err || ''}` || ''
  }
  const appendSample = (payload: Record<string, any>) => {
    const bytes = Number(payload?.bytes) || 0
    const count = Number(payload?.count) || 0
    const throughput = bytes / durationSeconds.value

    sampleIndex += 1
    samples.value.push({
      index: sampleIndex,
      count,
      bytes,
      bytesText: payload?.formatBytes || formatBytes(bytes),
      throughput,
      throughputText: formatThroughput(throughput),
      timeText: new Date().toLocaleTimeString(),
    })

    if (samples.value.length > 200) {
      samples.value = samples.value.slice(-200)
    }
  }
  const stopTest = (showTip = false) => {
    speedTestSubscription?.unsubscribe()
    speedTestSubscription = null
    if (running.value && showTip) {
      onlyMessage($t('Terminal.index.remote-81') as string)
    }
    running.value = false
  }
  const clearSamples = () => {
    errorMessage.value = ''
    samples.value = []
    sampleIndex = 0
  }
  const startTest = () => {
    if (!props.deviceId) {
      onlyMessage($t('Terminal.index.remote-90') as string, 'warning')
      return
    }

    stopTest()
    clearSamples()
    running.value = true

    speedTestSubscription = speedTestByEdge(props.deviceId, {
      byteLength: formState.byteLength,
      random: formState.random,
      duration: durationSeconds.value,
      duplex: formState.duplex,
      concurrency: formState.concurrency,
    }).subscribe({
      next: (payload: unknown) => {
        errorMessage.value = ''
        if (payload && typeof payload === 'object' && !Array.isArray(payload))
          appendSample(payload as Record<string, unknown>)
      },
      error: (err: any) => {
        running.value = false
        speedTestSubscription = null
        errorMessage.value = buildErrorMessage(err)
        onlyMessage($t('Terminal.index.remote-89') as string, 'error')
      },
      complete: () => {
        running.value = false
        speedTestSubscription = null
      },
    })
  }
  watch(
    () => props.online,
    (value) => {
      if (!value) {
        stopTest()
      }
    },
  )
  watch(
    () => props.deviceId,
    () => {
      stopTest()
      clearSamples()
    },
  )
  onBeforeUnmount(() => {
    stopTest()
  })
  return {
    $t,
    formState,
    running,
    errorMessage,
    samples,
    displaySamples,
    currentThroughput,
    peakThroughput,
    totalTraffic,
    totalCount,
    stopTest,
    clearSamples,
    startTest,
  }
}
