<template>
  <JlDrawerShell
    :open="open"
    :width="560"
    :content-wrapper-style="drawerWrapperStyle"
    @update:open="(val) => emit('update:open', val)"
  >
    <template #head>
      <div class="network-drawer__head">
        <div class="network-drawer__avatar" :class="`is-${typeMeta.toneClass}`">
          {{ typeMeta.shortCode }}
        </div>
        <div class="network-drawer__title-wrap">
          <div class="network-drawer__title-row">
            <span class="network-drawer__title">{{ displayName }}</span>
            <StatusTag
              v-if="displayStateText"
              :bordered="false"
              :status="statusTone"
              :text="displayStateText"
            />
          </div>
          <div v-if="activeRecord?.id" class="network-drawer__id">{{ activeRecord.id }}</div>
        </div>
      </div>
    </template>

    <div class="network-drawer__body">
      <a-alert
        v-if="loadError"
        type="error"
        show-icon
        :message="$t('Type.network.detailLoadFailed')"
      >
        <template #action>
          <a-button size="small" @click="loadDetail">{{ $t('Type.network.retry') }}</a-button>
        </template>
      </a-alert>

      <a-skeleton v-if="detailLoading" active :paragraph="{ rows: 8 }" />

      <CloudEmpty
        v-else-if="notFound"
        type="compact"
        :heading="$t('Type.network.notFoundTitle')"
        :description="$t('Type.network.notFoundDesc')"
      />

      <template v-else-if="activeRecord">
        <section class="network-drawer__section">
          <h4 class="network-drawer__section-title">{{ $t('Type.network.sectionBasic') }}</h4>
          <div class="network-drawer__surface">
            <KvGrid :items="basicItems" :cols="2" :gap="14" />
          </div>
        </section>

        <section class="network-drawer__section">
          <div class="network-drawer__section-head">
            <h4 class="network-drawer__section-title">{{ $t('Type.network.sectionNetwork') }}</h4>
            <a-button
              v-if="endpointSummary.all.length > 1"
              type="link"
              size="small"
              @click="handleCopyAllEndpoints"
            >
              {{ $t('Type.network.copyAll') }}
            </a-button>
          </div>

          <div v-if="activeRecord.shareCluster" class="network-drawer__surface">
            <div v-if="endpointSummary.primary" class="network-drawer__endpoint-banner">
              <span class="network-drawer__endpoint-text">{{ endpointSummary.primary.address }}</span>
              <a-button
                size="small"
                @click="emit('copy', endpointSummary.primary.address)"
              >
                {{ $t('Type.network.copyEndpoint') }}
              </a-button>
            </div>
            <KvGrid :items="sharedNetworkItems" :cols="2" :gap="14" />
          </div>

          <div v-else-if="clusterDetailGroups.length" class="network-drawer__cluster-list">
            <div
              v-for="group in clusterDetailGroups"
              :key="group.key"
              class="network-drawer__surface"
            >
              <div class="network-drawer__cluster-head">
                <span class="network-drawer__cluster-name">{{ group.title }}</span>
                <a-button
                  v-if="group.endpoint"
                  type="link"
                  size="small"
                  @click="emit('copy', group.endpoint)"
                >
                  {{ $t('Type.network.copyEndpoint') }}
                </a-button>
              </div>
              <KvGrid :items="group.items" :cols="2" :gap="12" />
            </div>
          </div>

          <div v-else class="network-drawer__surface network-drawer__empty-text">—</div>
        </section>

        <section class="network-drawer__section">
          <h4 class="network-drawer__section-title">{{ $t('Type.network.sectionSecurity') }}</h4>
          <div class="network-drawer__surface">
            <KvGrid :items="securityItems" :cols="2" :gap="14" />
          </div>
        </section>
      </template>
    </div>

    <template #foot>
      <div class="network-drawer__footer">
        <j-permission-button
          v-if="activeRecord && !notFound"
          has-permission="link/Type:action"
          :pop-confirm="{
            title: $t('Type.index.196842-15', [toggleLabel]),
            onConfirm: handleToggle,
          }"
        >
          {{ toggleLabel }}
        </j-permission-button>
        <div class="network-drawer__footer-right">
          <a-button @click="emit('update:open', false)">
            {{ $t('Type.network.close') }}
          </a-button>
          <j-permission-button
            v-if="activeRecord && !notFound"
            type="primary"
            has-permission="link/Type:update"
            @click="emit('edit', activeRecord.id)"
          >
            {{ $t('Type.index.196842-14') }}
          </j-permission-button>
        </div>
      </div>
    </template>
  </JlDrawerShell>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CloudEmpty, JlDrawerShell, KvGrid, StatusTag } from '@jetlinks-web-core/components'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import { certificates, detail } from '../../../../api/link/type'
import { getI18nText } from '../../../../utils/i18n'
import { createParserTypeOptions } from '../data'
import {
  formatClusterNodeLabel,
  formatNetworkEndpoints,
  getNetworkStatusTone,
  getNetworkTypeDisplayName,
  getNetworkTypeValue,
  getNetworkTypeVisualMeta,
  type NetworkEndpointLabels,
} from '../networkPresentation'

defineOptions({ name: 'NetworkDetailDrawer' })

const props = defineProps<{
  open: boolean
  record: Record<string, any> | null
  endpointLabels: NetworkEndpointLabels
  onToggleState?: (record: Record<string, any>) => Promise<boolean>
}>()

const emit = defineEmits<{
  (e: 'update:open', open: boolean): void
  (e: 'edit', id: string): void
  (e: 'copy', address: string): void
  (e: 'copy-all', addresses: string[]): void
}>()

const { t: $t } = useI18n()

const drawerWrapperStyle = {
  inset: '12px 12px 12px auto',
  maxWidth: 'calc(100vw - 24px)',
  borderRadius: '24px',
  overflow: 'hidden',
}

const detailData = ref<Record<string, any> | null>(null)
const detailLoading = ref(false)
const loadError = ref(false)
const notFound = ref(false)
const certNameMap = ref<Record<string, string>>({})

let generation = 0
let controller: AbortController | undefined

const activeRecord = computed(() => detailData.value || props.record)

const typeValue = computed(() => getNetworkTypeValue(activeRecord.value))
const typeMeta = computed(() => getNetworkTypeVisualMeta(typeValue.value))
const statusTone = computed(() => getNetworkStatusTone(activeRecord.value?.state?.value))
const displayStateText = computed(() => activeRecord.value?.state?.text || '')
const displayName = computed(() =>
  activeRecord.value ? getI18nText(activeRecord.value, 'name') || activeRecord.value.name || '—' : '—',
)
const toggleLabel = computed(() =>
  activeRecord.value?.state?.value === 'enabled'
    ? $t('Type.index.196842-9')
    : $t('Type.index.196842-12'),
)

const endpointSummary = computed(() =>
  formatNetworkEndpoints(activeRecord.value, props.endpointLabels),
)

const parserLabelMap = computed(() => {
  const map: Record<string, string> = {}
  createParserTypeOptions($t).forEach((item) => {
    map[item.value] = item.label
  })
  return map
})

const basicItems = computed(() => {
  const rec = activeRecord.value
  if (!rec) return []
  const items = [
    { label: $t('Type.index.196842-1'), value: getNetworkTypeDisplayName(rec) || '—' },
  ]
  if (isNoCommunity) {
    const clusterCount = Array.isArray(rec.cluster) ? rec.cluster.length : 0
    items.push({
      label: $t('Type.index.196842-6'),
      value: rec.shareCluster
        ? $t('Type.index.196842-3')
        : `${$t('Type.index.196842-4')} (${$t('Type.network.nodesCount', [clusterCount])})`,
    })
  }
  const desc = getI18nText(rec, 'description')
  items.push({
    label: $t('Type.index.196842-10'),
    value: desc || '—',
  })
  return items
})

const sharedNetworkItems = computed(() => {
  const cfg = activeRecord.value?.configuration || {}
  if (typeValue.value === 'MQTT_CLIENT') {
    return [
      { label: $t('Detail.index.258513-24'), value: cfg.remoteHost || '—', mono: true },
      { label: $t('Detail.index.258513-26'), value: cfg.remotePort ?? '—', mono: true },
      { label: 'Client ID', value: cfg.clientId || '—', mono: true },
      { label: $t('Detail.index.258513-33'), value: cfg.topicPrefix || '—', mono: true },
    ]
  }
  return [
    { label: $t('Detail.index.258513-13'), value: cfg.host || '—', mono: true },
    { label: $t('Detail.index.258513-15'), value: cfg.port ?? '—', mono: true },
    { label: $t('Detail.index.258513-18'), value: cfg.publicHost || '—', mono: true },
    { label: $t('Detail.index.258513-21'), value: cfg.publicPort ?? '—', mono: true },
  ]
})

const clusterDetailGroups = computed(() => {
  const rec = activeRecord.value
  const clusters = Array.isArray(rec?.cluster) ? rec.cluster : []
  return clusters.map((item: Record<string, any>, index: number) => {
    const cfg = item?.configuration || {}
    const entry = endpointSummary.value.all[index]
    const items =
      typeValue.value === 'MQTT_CLIENT'
        ? [
            { label: $t('Detail.index.258513-24'), value: cfg.remoteHost || '—', mono: true },
            { label: $t('Detail.index.258513-26'), value: cfg.remotePort ?? '—', mono: true },
            { label: 'Client ID', value: cfg.clientId || '—', mono: true },
            { label: $t('Detail.index.258513-33'), value: cfg.topicPrefix || '—', mono: true },
          ]
        : [
            { label: $t('Detail.index.258513-13'), value: cfg.host || '—', mono: true },
            { label: $t('Detail.index.258513-15'), value: cfg.port ?? '—', mono: true },
            { label: $t('Detail.index.258513-18'), value: cfg.publicHost || '—', mono: true },
            { label: $t('Detail.index.258513-21'), value: cfg.publicPort ?? '—', mono: true },
          ]
    return {
      key: `${item?.id ?? index}`,
      title: `#${index + 1} · ${formatClusterNodeLabel(item?.tagsFilter, item?.serverId, index)}`,
      endpoint: entry?.address || '',
      items,
    }
  })
})

const securityItems = computed(() => {
  const rec = activeRecord.value
  if (!rec) return []
  const cfg = rec.shareCluster ? rec.configuration || {} : rec.cluster?.[0]?.configuration || {}
  const secure = Boolean(cfg.secure)
  const items = [
    {
      label: $t('Detail.index.258513-40'),
      value: secure ? $t('Detail.index.258513-41') : $t('Detail.index.258513-42'),
    },
    {
      label: $t('Detail.index.258513-43'),
      value: secure ? certNameMap.value[cfg.certId] || cfg.certId || '—' : '—',
    },
  ]
  if (typeValue.value === 'TCP_SERVER' && cfg.parserType) {
    items.push({
      label: $t('Detail.index.258513-47'),
      value: parserLabelMap.value[cfg.parserType] || cfg.parserType,
    })
  }
  if (['MQTT_SERVER', 'MQTT_CLIENT'].includes(typeValue.value) && cfg.maxMessageSize !== undefined) {
    items.push({
      label: $t('Detail.index.258513-36'),
      value: `${cfg.maxMessageSize}`,
      mono: true,
    })
  }
  return items
})

const loadCertificatesIfNeeded = async (rec: Record<string, any>, signal: AbortSignal) => {
  const cfg = rec.shareCluster ? rec.configuration : rec.cluster?.[0]?.configuration
  if (!cfg?.secure || !cfg?.certId || certNameMap.value[cfg.certId]) return
  try {
    const resp: any = await certificates(
      { paging: false, sorts: [{ name: 'createTime', order: 'desc' }] },
      { signal },
    )
    if (resp?.success && Array.isArray(resp.result)) {
      const next: Record<string, string> = { ...certNameMap.value }
      resp.result.forEach((item: any) => {
        if (item?.id) next[item.id] = item.name || item.id
      })
      certNameMap.value = next
    }
  } catch {
    // 证书名称读取失败降级展示 certId
  }
}

const loadDetail = async () => {
  const targetId = props.record?.id
  if (!props.open || !targetId) return

  const currentGen = ++generation
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller

  detailLoading.value = true
  loadError.value = false
  notFound.value = false

  try {
    const resp: any = await detail(targetId, { signal })
    if (currentGen !== generation || signal.aborted) return
    if (resp?.success && resp?.result) {
      detailData.value = resp.result
      void loadCertificatesIfNeeded(resp.result, signal)
    } else if (resp?.status === 404 || resp?.code === 'not_found' || !resp?.result) {
      notFound.value = true
      detailData.value = null
    } else {
      loadError.value = true
    }
  } catch (error: any) {
    if (currentGen !== generation || signal.aborted) return
    if (error?.response?.status === 404 || error?.status === 404) {
      notFound.value = true
      detailData.value = null
    } else {
      loadError.value = true
    }
  } finally {
    if (currentGen === generation && !signal.aborted) {
      detailLoading.value = false
    }
  }
}

const handleCopyAllEndpoints = () => {
  const addresses = endpointSummary.value.all.map((entry) => entry.address).filter(Boolean)
  if (addresses.length) {
    emit('copy-all', addresses)
  }
}

const handleToggle = async () => {
  if (!activeRecord.value || !props.onToggleState) return
  const ok = await props.onToggleState(activeRecord.value)
  if (ok) {
    void loadDetail()
  }
}

watch(
  () => [props.open, props.record?.id],
  ([isOpen, id]) => {
    if (!isOpen) {
      generation++
      controller?.abort()
      return
    }
    detailData.value = null
    if (id) {
      void loadDetail()
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  generation++
  controller?.abort()
})
</script>

<style scoped lang="less">
.network-drawer__head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.network-drawer__avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: var(--r-5);
  background: var(--bg-control);
  color: var(--text-color);
  font-family: var(--font-mono);
  font-size: var(--fs-12);
  font-weight: 700;

  &.is-mqtt {
    background: var(--color-link-soft);
    color: var(--color-link-hover);
  }
  &.is-http {
    background: var(--success-bg);
    color: var(--success);
  }
  &.is-ws {
    background: var(--warning-bg);
    color: var(--warning);
  }
}

.network-drawer__title-wrap {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.network-drawer__title-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.network-drawer__title {
  font-size: var(--fs-16);
  font-weight: 600;
  color: var(--text-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.network-drawer__id {
  font-family: var(--font-mono);
  font-size: var(--fs-12);
  color: var(--text-color-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.network-drawer__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  overscroll-behavior: contain;
}

.network-drawer__section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.network-drawer__section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.network-drawer__section-title {
  margin: 0;
  font-size: var(--fs-13);
  font-weight: 600;
  color: var(--text-color);
}

.network-drawer__surface {
  padding: var(--space-4);
  border-radius: var(--r-5);
  background: var(--bg-subtle);
}

.network-drawer__endpoint-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--line);
}

.network-drawer__endpoint-text {
  font-family: var(--font-mono);
  font-size: var(--fs-13);
  font-weight: 500;
  color: var(--text-color);
  word-break: break-all;
}

.network-drawer__cluster-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.network-drawer__cluster-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--line);
}

.network-drawer__cluster-name {
  font-family: var(--font-mono);
  font-size: var(--fs-12);
  font-weight: 600;
  color: var(--text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.network-drawer__empty-text {
  color: var(--text-color-disabled);
}

.network-drawer__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  width: 100%;
}

.network-drawer__footer-right {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-left: auto;
}
</style>
