import type { TagsFilterType } from './type'

export type NetworkStatusTone = 'success' | 'disabled' | 'default'

export interface NetworkTypeVisualMeta {
  shortCode: string
  toneClass: 'mqtt' | 'tcp' | 'http' | 'ws' | 'udp' | 'default'
  scheme: (secure: boolean) => string
}

export interface NetworkEndpointEntry {
  nodeLabel: string
  prefix: string
  address: string
  secure: boolean
  localHost?: string
  localPort?: string | number
}

export interface NetworkEndpointSummary {
  primary: NetworkEndpointEntry | null
  all: NetworkEndpointEntry[]
  extraCount: number
  secure: boolean
}

export interface NetworkEndpointLabels {
  publicPrefix: string
  remotePrefix: string
  sharedCluster: string
}

const NETWORK_TYPE_META: Record<string, NetworkTypeVisualMeta> = {
  MQTT_SERVER: {
    shortCode: 'MQTT',
    toneClass: 'mqtt',
    scheme: (secure) => (secure ? 'mqtts://' : 'mqtt://'),
  },
  MQTT_CLIENT: {
    shortCode: 'MQ-C',
    toneClass: 'mqtt',
    scheme: (secure) => (secure ? 'mqtts://' : 'mqtt://'),
  },
  TCP_SERVER: {
    shortCode: 'TCP',
    toneClass: 'tcp',
    scheme: () => 'tcp://',
  },
  TCP_CLIENT: {
    shortCode: 'TCP',
    toneClass: 'tcp',
    scheme: () => 'tcp://',
  },
  HTTP_SERVER: {
    shortCode: 'HTTP',
    toneClass: 'http',
    scheme: (secure) => (secure ? 'https://' : 'http://'),
  },
  HTTP_CLIENT: {
    shortCode: 'HTTP',
    toneClass: 'http',
    scheme: (secure) => (secure ? 'https://' : 'http://'),
  },
  WEB_SOCKET_SERVER: {
    shortCode: 'WS',
    toneClass: 'ws',
    scheme: (secure) => (secure ? 'wss://' : 'ws://'),
  },
  WEB_SOCKET_CLIENT: {
    shortCode: 'WS',
    toneClass: 'ws',
    scheme: (secure) => (secure ? 'wss://' : 'ws://'),
  },
  UDP: {
    shortCode: 'UDP',
    toneClass: 'udp',
    scheme: () => 'udp://',
  },
  COAP_SERVER: {
    shortCode: 'CoAP',
    toneClass: 'udp',
    scheme: (secure) => (secure ? 'coaps://' : 'coap://'),
  },
  COAP_CLIENT: {
    shortCode: 'CoAP',
    toneClass: 'udp',
    scheme: (secure) => (secure ? 'coaps://' : 'coap://'),
  },
}

const DEFAULT_TYPE_META: NetworkTypeVisualMeta = {
  shortCode: 'NET',
  toneClass: 'default',
  scheme: () => '',
}

export function getNetworkTypeValue(record?: Record<string, any> | null): string {
  if (!record) return ''
  if (typeof record.typeObject?.value === 'string' && record.typeObject.value) {
    return record.typeObject.value
  }
  if (typeof record.type === 'string' && record.type) {
    return record.type
  }
  return ''
}

export function getNetworkTypeDisplayName(record?: Record<string, any> | null): string {
  if (!record) return ''
  return record.typeObject?.name || record.typeObject?.text || record.type || ''
}

export function getNetworkTypeVisualMeta(typeValue?: string): NetworkTypeVisualMeta {
  if (!typeValue) return DEFAULT_TYPE_META
  const matched = NETWORK_TYPE_META[typeValue]
  if (matched) return matched
  const normalized = typeValue.replace(/[^A-Za-z0-9]/g, '').toLowerCase()
  return {
    shortCode: (normalized.slice(0, 4) || 'NET').toUpperCase(),
    toneClass: 'default',
    scheme: () => (normalized ? `${normalized}://` : ''),
  }
}

export function getNetworkStatusTone(stateValue?: string | null): NetworkStatusTone {
  if (stateValue === 'enabled') return 'success'
  if (stateValue === 'disabled') return 'disabled'
  return 'default'
}

export function formatClusterNodeLabel(
  tagsFilter: TagsFilterType[] | Record<string, any>[] | undefined | null,
  fallbackServerId?: string,
  index = 0,
): string {
  if (Array.isArray(tagsFilter)) {
    const parts = tagsFilter
      .filter((item) => item && item.column && item.value !== undefined && item.value !== null && item.value !== '')
      .map((item) => `${item.column}=${item.value}`)
    if (parts.length) return parts.join(' · ')
  }
  if (fallbackServerId) return fallbackServerId
  return `#${index + 1}`
}

function buildEndpointEntry(
  typeValue: string,
  configuration: Record<string, any> | undefined | null,
  nodeLabel: string,
  labels: NetworkEndpointLabels,
): NetworkEndpointEntry | null {
  if (!configuration || typeof configuration !== 'object') return null
  const secure = Boolean(configuration.secure)
  const meta = getNetworkTypeVisualMeta(typeValue)
  const scheme = meta.scheme(secure)
  const hasPublic = configuration.publicHost !== undefined && configuration.publicHost !== null && configuration.publicHost !== ''
  const host = hasPublic ? configuration.publicHost : configuration.remoteHost
  const port = hasPublic
    ? (configuration.publicPort ?? configuration.remotePort)
    : (configuration.remotePort ?? configuration.publicPort)
  const hasHost = host !== undefined && host !== null && String(host).trim() !== ''
  const hasPort = port !== undefined && port !== null && String(port).trim() !== ''

  if (!hasHost && !hasPort) return null

  const hostPort = hasHost && hasPort ? `${host}:${port}` : String(host || port)
  return {
    nodeLabel,
    prefix: hasPublic ? labels.publicPrefix : labels.remotePrefix,
    address: `${scheme}${hostPort}`,
    secure,
    localHost: configuration.host,
    localPort: configuration.port,
  }
}

export function formatNetworkEndpoints(
  record: Record<string, any> | undefined | null,
  labels: NetworkEndpointLabels,
): NetworkEndpointSummary {
  if (!record || typeof record !== 'object') {
    return { primary: null, all: [], extraCount: 0, secure: false }
  }
  const typeValue = getNetworkTypeValue(record)

  if (record.shareCluster) {
    const entry = buildEndpointEntry(typeValue, record.configuration, labels.sharedCluster, labels)
    return {
      primary: entry,
      all: entry ? [entry] : [],
      extraCount: 0,
      secure: Boolean(entry?.secure),
    }
  }

  const clusters = Array.isArray(record.cluster) ? record.cluster : []
  const all: NetworkEndpointEntry[] = []
  clusters.forEach((item: Record<string, any>, index: number) => {
    if (!item || typeof item !== 'object') return
    const nodeLabel = formatClusterNodeLabel(item.tagsFilter, item.serverId, index)
    const entry = buildEndpointEntry(typeValue, item.configuration, nodeLabel, labels)
    if (entry) all.push(entry)
  })

  return {
    primary: all[0] ?? null,
    all,
    extraCount: all.length > 1 ? all.length - 1 : 0,
    secure: all.some((entry) => entry.secure),
  }
}
