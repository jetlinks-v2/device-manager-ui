import type { ExtractPropTypes } from 'vue'
import { computed, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import type { IotDevice, IotDeviceLog } from '../../types'

type ConnectionTone = 'online' | 'warning' | 'offline'
interface FactItem {
  label: string
  value: string | number
  mono?: boolean
}
interface QualityMetric {
  label: string
  value: string
  detail: string
  tone: ConnectionTone
}
interface LifecycleItem {
  id: string
  title: string
  time: string
  detail: string
  status: 'online' | 'offline' | 'warning'
}
export const IotDeviceConnectionTabProps = {
  device: {
    type: Object as PropType<IotDevice>,
    required: true,
  },
} as const
export type IotDeviceConnectionTabProps = ExtractPropTypes<typeof IotDeviceConnectionTabProps>

/** 管理设备ConnectionTab的响应式展示状态与交互。 */
export function useIotDeviceConnectionTab(props: Readonly<IotDeviceConnectionTabProps>) {
  const { t: $t } = useI18n()
  const isOnline = computed(() => props.device.status === 'online' || props.device.status === 'alarm')
  const isOffline = computed(() => props.device.status === 'offline' || props.device.status === 'no-data')
  const isDisabled = computed(() => props.device.status === 'disabled' || props.device.connectionStatus === 'disabled')
  const connectionTone = computed<ConnectionTone>(() => {
    if (isDisabled.value) return 'offline'
    if (isOnline.value && props.device.risk === 'normal') return 'online'
    if (isOffline.value) return 'offline'
    return 'warning'
  })
  const connectionIcon = computed(() => {
    if (connectionTone.value === 'online') return 'WifiOutlined'
    if (connectionTone.value === 'offline') return 'WifiOutlined'
    return 'WarningOutlined'
  })
  const connectionTitle = computed(() => {
    if (isDisabled.value) return $t('IotDeviceDetail.connection.title.disabled')
    if (isOnline.value)
      return props.device.status === 'alarm'
        ? $t('IotDeviceDetail.connection.title.onlineWatch')
        : $t('IotDeviceDetail.connection.title.online')
    return $t('IotDeviceDetail.connection.title.offline')
  })
  const connectionSubtitle = computed(() => {
    if (isDisabled.value) return $t('IotDeviceDetail.connection.subtitle.disabled')
    if (props.device.status === 'no-data') return $t('IotDeviceDetail.connection.subtitle.noData')
    if (props.device.status === 'offline') return $t('IotDeviceDetail.connection.subtitle.offline')
    if (props.device.risk !== 'normal') return $t('IotDeviceDetail.connection.subtitle.watch')
    return $t('IotDeviceDetail.connection.subtitle.normal')
  })
  const primaryFacts = computed<FactItem[]>(() => [
    { label: $t('IotDeviceDetail.connection.field.address'), value: connectionAddress.value, mono: true },
    { label: $t('IotDeviceDetail.connection.field.accessMode'), value: primaryAccessMode.value },
    { label: $t('IotDeviceDetail.connection.field.lastCommunication'), value: props.device.lastSeen },
    {
      label: $t('IotDeviceDetail.connection.field.status'),
      value: isDisabled.value
        ? $t('IotDeviceDetail.connection.status.disabled')
        : isOnline.value
          ? $t('IotDeviceDetail.connection.status.online')
          : $t('IotDeviceDetail.connection.status.offline'),
    },
    {
      label: isOnline.value
        ? $t('IotDeviceDetail.connection.field.currentOnline')
        : $t('IotDeviceDetail.connection.field.lastOffline'),
      value: lifecycleTime.value,
    },
    { label: $t('IotDeviceDetail.connection.field.accessNode'), value: accessNode.value },
    {
      label: $t('IotDeviceDetail.connection.field.gateway'),
      value: props.device.gatewayName ?? $t('IotDeviceDetail.connection.directPlatform'),
    },
  ])
  const identityFacts = computed<FactItem[]>(() => [
    {
      label: $t('IotDeviceDetail.connection.field.identifier'),
      value: maskIdentifier(props.device.identifier),
      mono: true,
    },
    { label: $t('IotDeviceDetail.connection.field.credentialType'), value: credentialType.value },
    { label: $t('IotDeviceDetail.connection.field.endpoint'), value: endpoint.value, mono: true },
    { label: $t('IotDeviceDetail.connection.field.topicPath'), value: topicPrefix.value, mono: true },
    { label: $t('IotDeviceDetail.connection.field.productProtocol'), value: props.device.productName },
    {
      label: $t('IotDeviceDetail.connection.field.identityStatus'),
      value: isDisabled.value
        ? $t('IotDeviceDetail.connection.identityStatus.disabled')
        : $t('IotDeviceDetail.connection.identityStatus.generated'),
    },
  ])
  const technicalFacts = computed<FactItem[]>(() => [
    { label: 'Client ID', value: props.device.identifier },
    { label: 'Session ID', value: `${props.device.id}-session` },
    { label: 'Keep-Alive', value: keepAlive.value },
    { label: $t('IotDeviceDetail.connection.field.protocolVersion'), value: protocolVersion.value },
    { label: $t('IotDeviceDetail.connection.field.accessService'), value: accessNode.value },
    { label: $t('IotDeviceDetail.connection.field.lastClientAddress'), value: connectionAddress.value },
  ])
  const primaryAccessMode = computed(
    () => props.device.accessMode.split('/')[0]?.trim() || props.device.accessMode || '-',
  )
  const protocolVersion = computed(() =>
    primaryAccessMode.value.toLowerCase().includes('mqtt')
      ? 'MQTT 3.1.1'
      : $t('IotDeviceDetail.connection.defaultProductProtocol'),
  )
  const keepAlive = computed(() =>
    primaryAccessMode.value.toLowerCase().includes('mqtt')
      ? $t('IotDeviceDetail.connection.keepAliveSeconds', { count: 60 })
      : $t('IotDeviceDetail.connection.keepAliveByReportWindow'),
  )
  const qualityWindow = computed(() =>
    props.device.risk === 'normal'
      ? $t('IotDeviceDetail.connection.qualityWindow.stable')
      : $t('IotDeviceDetail.connection.qualityWindow.fluctuation'),
  )
  const credentialType = computed(() =>
    primaryAccessMode.value.toLowerCase().includes('mqtt')
      ? $t('IotDeviceDetail.connection.credential.usernameToken')
      : $t('IotDeviceDetail.connection.credential.deviceSecret'),
  )
  const endpoint = computed(() => {
    const slug = props.device.projectId || 'project'
    if (primaryAccessMode.value.toLowerCase().includes('mqtt')) return `mqtts://${slug}.iot.jetlinks.local:8883`
    if (primaryAccessMode.value.toLowerCase().includes('tcp')) return `${slug}.iot.jetlinks.local:1883`
    return `https://${slug}.iot.jetlinks.local/device`
  })
  const topicPrefix = computed(() => {
    const deviceId = props.device.identifier || props.device.id
    if (primaryAccessMode.value.toLowerCase().includes('mqtt')) return `/device/${deviceId}/**`
    return `/device/${deviceId}`
  })
  const accessNode = computed(() => {
    const seed = props.device.id.split('').reduce((total, char) => total + char.charCodeAt(0), 0)
    return $t('IotDeviceDetail.connection.accessNodeName', {
      area: props.device.area.split(' · ')[0] || $t('IotDeviceDetail.connection.defaultProject'),
      index: (seed % 3) + 1,
    })
  })
  const connectionAddress = computed(() => {
    if (isDisabled.value) return '-'
    if (!isOnline.value && props.device.status !== 'no-data') return '-'
    const seed = props.device.id.split('').reduce((total, char) => total + char.charCodeAt(0), 0)
    return `/${10 + (seed % 120)}.${18 + (seed % 80)}.${30 + (seed % 70)}.${80 + (seed % 90)}:${44000 + (seed % 900)}`
  })
  const lifecycleTime = computed(() => {
    if (isDisabled.value) return $t('IotDeviceDetail.connection.identityStatus.disabled')
    if (isOnline.value)
      return props.device.lastSeen.includes('前')
        ? $t('IotDeviceDetail.connection.recentCommunicationWithTime', { time: props.device.lastSeen })
        : props.device.lastSeen
    return props.device.lastSeen
  })
  const qualityMetrics = computed<QualityMetric[]>(() => {
    if (isDisabled.value) {
      return [
        {
          label: $t('IotDeviceDetail.connection.metric.onlineStability'),
          value: $t('IotDeviceDetail.connection.metricValue.stopped'),
          detail: $t('IotDeviceDetail.connection.metricDetail.disabledOnline'),
          tone: 'offline',
        },
        {
          label: $t('IotDeviceDetail.connection.metric.disconnectRecords'),
          value: $t('IotDeviceDetail.connection.metricValue.notApplicable'),
          detail: $t('IotDeviceDetail.connection.metricDetail.disabledDisconnect'),
          tone: 'offline',
        },
        {
          label: $t('IotDeviceDetail.connection.metric.reportInterval'),
          value: $t('IotDeviceDetail.connection.metricValue.notApplicable'),
          detail: $t('IotDeviceDetail.connection.metricDetail.disabledReport'),
          tone: 'offline',
        },
      ]
    }
    if (props.device.status === 'offline') {
      return [
        {
          label: $t('IotDeviceDetail.connection.metric.onlineStability'),
          value: $t('IotDeviceDetail.connection.metricValue.low'),
          detail: $t('IotDeviceDetail.connection.metricDetail.offlineStability'),
          tone: 'offline',
        },
        {
          label: $t('IotDeviceDetail.connection.metric.disconnectRecords'),
          value: $t('IotDeviceDetail.connection.metricValue.frequent'),
          detail: $t('IotDeviceDetail.connection.metricDetail.offlineDisconnect'),
          tone: 'offline',
        },
        {
          label: $t('IotDeviceDetail.connection.metric.reportInterval'),
          value: $t('IotDeviceDetail.connection.metricValue.timeout'),
          detail: $t('IotDeviceDetail.connection.metricDetail.offlineReport'),
          tone: 'offline',
        },
      ]
    }
    if (props.device.status === 'no-data') {
      return [
        {
          label: $t('IotDeviceDetail.connection.metric.onlineStability'),
          value: $t('IotDeviceDetail.connection.metricValue.pendingConfirm'),
          detail: $t('IotDeviceDetail.connection.metricDetail.noDataStability'),
          tone: 'warning',
        },
        {
          label: $t('IotDeviceDetail.connection.metric.disconnectRecords'),
          value: $t('IotDeviceDetail.connection.metricValue.fluctuation'),
          detail: $t('IotDeviceDetail.connection.metricDetail.noDataDisconnect'),
          tone: 'warning',
        },
        {
          label: $t('IotDeviceDetail.connection.metric.reportInterval'),
          value: $t('IotDeviceDetail.connection.metricValue.exception'),
          detail: $t('IotDeviceDetail.connection.metricDetail.recentReport', { time: props.device.lastSeen }),
          tone: 'warning',
        },
      ]
    }
    if (props.device.risk !== 'normal') {
      return [
        {
          label: $t('IotDeviceDetail.connection.metric.onlineStability'),
          value: $t('IotDeviceDetail.connection.metricValue.available'),
          detail: $t('IotDeviceDetail.connection.metricDetail.watchStability'),
          tone: 'warning',
        },
        {
          label: $t('IotDeviceDetail.connection.metric.disconnectRecords'),
          value: $t('IotDeviceDetail.connection.metricValue.few'),
          detail: $t('IotDeviceDetail.connection.metricDetail.watchDisconnect'),
          tone: 'warning',
        },
        {
          label: $t('IotDeviceDetail.connection.metric.reportInterval'),
          value: $t('IotDeviceDetail.connection.metricValue.normal'),
          detail: $t('IotDeviceDetail.connection.metricDetail.recentReport', { time: props.device.lastSeen }),
          tone: 'online',
        },
      ]
    }
    return [
      {
        label: $t('IotDeviceDetail.connection.metric.onlineStability'),
        value: $t('IotDeviceDetail.connection.metricValue.stable'),
        detail: $t('IotDeviceDetail.connection.metricDetail.normalStability'),
        tone: 'online',
      },
      {
        label: $t('IotDeviceDetail.connection.metric.disconnectRecords'),
        value: $t('IotDeviceDetail.connection.metricValue.noException'),
        detail: $t('IotDeviceDetail.connection.metricDetail.normalDisconnect'),
        tone: 'online',
      },
      {
        label: $t('IotDeviceDetail.connection.metric.reportInterval'),
        value: $t('IotDeviceDetail.connection.metricValue.normal'),
        detail: $t('IotDeviceDetail.connection.metricDetail.recentReport', { time: props.device.lastSeen }),
        tone: 'online',
      },
    ]
  })
  const lifecycle = computed<LifecycleItem[]>(() => {
    const base: LifecycleItem[] = [
      {
        id: `${props.device.id}-current`,
        title: isDisabled.value
          ? $t('IotDeviceDetail.connection.lifecycle.currentDisabled')
          : isOnline.value
            ? $t('IotDeviceDetail.connection.lifecycle.currentOnline')
            : $t('IotDeviceDetail.connection.lifecycle.currentOffline'),
        time: props.device.lastSeen,
        detail: isDisabled.value
          ? $t('IotDeviceDetail.connection.lifecycleDetail.currentDisabled')
          : isOnline.value
            ? $t('IotDeviceDetail.connection.lifecycleDetail.currentOnline')
            : $t('IotDeviceDetail.connection.lifecycleDetail.currentOffline'),
        status: isOnline.value ? 'online' : 'offline',
      },
    ]

    if (props.device.status === 'no-data') {
      base.push({
        id: `${props.device.id}-silent`,
        title: $t('IotDeviceDetail.connection.lifecycle.businessTimeout'),
        time: props.device.lastSeen,
        detail: $t('IotDeviceDetail.connection.lifecycleDetail.businessTimeout'),
        status: 'warning',
      })
    }

    if (props.device.risk !== 'normal') {
      base.push({
        id: `${props.device.id}-watch`,
        title: $t('IotDeviceDetail.connection.lifecycle.watch'),
        time: $t('IotDeviceDetail.connection.currentShift'),
        detail: props.device.aiSummary.reasons[0] ?? $t('IotDeviceDetail.connection.lifecycleDetail.watch'),
        status: 'warning',
      })
    }

    base.push({
      id: `${props.device.id}-first`,
      title: $t('IotDeviceDetail.connection.lifecycle.accessEffective'),
      time: $t('IotDeviceDetail.connection.afterDeviceCreated'),
      detail: $t('IotDeviceDetail.connection.lifecycleDetail.accessEffective', { product: props.device.productName }),
      status: 'online',
    })

    return base
  })
  const communicationLogs = computed<IotDeviceLog[]>(() => {
    const logs = props.device.logs.slice(0, 4)
    if (logs.length) return logs
    return [
      {
        id: `${props.device.id}-connection-log`,
        level: isOnline.value ? 'info' : 'warning',
        title: isOnline.value
          ? $t('IotDeviceDetail.connection.log.propertyReport')
          : $t('IotDeviceDetail.connection.log.statusChanged'),
        message: isOnline.value
          ? $t('IotDeviceDetail.connection.log.propertyReportMessage')
          : $t('IotDeviceDetail.connection.log.statusChangedMessage'),
        happenedAt: props.device.lastSeen,
      },
    ]
  })
  function maskIdentifier(value: string): string {
    if (value.length <= 6) return value
    return `${value.slice(0, 3)}••••${value.slice(-3)}`
  }
  return {
    $t,
    connectionTone,
    connectionIcon,
    connectionTitle,
    connectionSubtitle,
    primaryFacts,
    identityFacts,
    technicalFacts,
    qualityWindow,
    qualityMetrics,
    lifecycle,
    communicationLogs,
  }
}
