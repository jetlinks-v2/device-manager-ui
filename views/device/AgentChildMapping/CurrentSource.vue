<template>
  <section
    class="saved-source"
    :aria-busy="loading"
  >
    <header class="source-heading">
      <h4>{{ t(compact ? 'AgentMapping.previous' : 'AgentMapping.current') }}</h4>
      <slot
        v-if="!compact"
        name="actions"
      />
    </header>
    <a-alert
      v-if="!isReport"
      type="info"
      show-icon
      :message="t('AgentMapping.otherMapping', { id: rule.originalId })"
    />
    <template v-else>
      <div
        v-if="compact || (!local && !fromParent)"
        class="source-summary"
      >
        {{ summary }}
      </div>
      <template v-else>
        <div v-if="!local" class="gateway">
          <AIcon
            type="GatewayOutlined"
            aria-hidden="true"
          />
          <span>{{ t('AgentMapping.gateway') }}</span>
          <strong v-if="gatewayName && gatewayName !== sourceId">{{ gatewayName }}</strong>
          <code>ID: {{ sourceId }}</code>
        </div>
        <ol class="source-route">
          <li
            v-for="node in route"
            :key="node.kind"
          >
            <div class="identity">
              <span class="node-icon">
                <AIcon
                  :type="node.icon"
                  aria-hidden="true"
                />
              </span>
              <div>
                <span class="node-kind">{{ t(`AgentMapping.${node.kind}`) }}</span>
                <strong v-if="node.name && node.name !== node.id">{{ node.name }}</strong>
                <code v-if="node.id">ID: {{ node.id }}</code>
              </div>
            </div>
            <dl class="facts">
              <template
                v-for="[label, value] in node.fields"
                :key="label"
              >
                <div v-if="value != null && value !== ''">
                  <dt>{{ label }}</dt>
                  <dd>{{ value }}</dd>
                </div>
              </template>
            </dl>
          </li>
        </ol>
      </template>
      <PointReadings
        v-if="!compact && fromParent && sourceId && point?.pointRead && point.collectorId && point.id === rule.originalId"
        :key="JSON.stringify([sourceId, point.collectorId, point.id])"
        :gateway="sourceId"
        :collector="point.collectorId"
        :point="point"
      />
      <a-spin
        v-if="loading"
        size="small"
      />
      <a-alert
        v-else-if="failed"
        type="warning"
        show-icon
        :message="t('AgentMapping.sourceUnavailable')"
      >
        <template #action>
          <a-button
            size="small"
            @click="revision++"
          >
            {{ t('AgentMapping.retry') }}
          </a-button>
        </template>
      </a-alert>
      <a-alert
        v-else-if="!point"
        type="warning"
        show-icon
        :message="t('AgentMapping.pointMissing', { id: rule.originalId })"
      />
      <p
        v-else-if="!compact && !local && !fromParent"
        class="source-summary"
      >
        {{ t('AgentMapping.historicalSource') }}
      </p>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import PointReadings from './PointReadings.vue'
import type { IotDevice } from '../list/types'
import { catalog, reportType, type CatalogItem, type CatalogKind, type PropertyRule } from './mapping'
const props = defineProps<{ rule: PropertyRule; compact: boolean; device: IotDevice; local?: boolean }>()
const emit = defineEmits<{ collector: [id?: string] }>()
const { t } = useI18n()
const gateway = shallowRef<CatalogItem>(),
  channel = shallowRef<CatalogItem>(),
  collector = shallowRef<CatalogItem>(),
  point = shallowRef<CatalogItem>()
const revision = ref(0),
  loading = ref(false),
  failed = ref(false)
const sourceId = computed(() => props.local ? props.rule.others?.sourceCollectorId : props.rule.others?.sourceDeviceId)
const fromParent = computed(() => !props.local && !!sourceId.value && sourceId.value === props.device.parentId)
const gatewayName = computed(() => (fromParent.value && props.device.parentName) || gateway.value?.name)
const isReport = computed(() => props.rule.others?.mappingType === reportType && !!sourceId.value)
type SourceNode = {
  kind: string
  icon: string
  id?: string
  name?: string
  fields: [string, string | number | undefined][]
}
const route = computed(() => {
  const ch = channel.value,
    c = collector.value,
    p = point.value
  const period = p?.interval == null ? undefined : p.interval > 0 ? `${p.interval} ms` : t('AgentMapping.noPolling')
  const access = p?.accessModes?.map((mode) => (typeof mode === 'string' ? mode : mode.text || mode.value)).join(' / ')
  const protocol = t('AgentMapping.protocol')
  const nodes: SourceNode[] = [
    {
      kind: 'channel',
      icon: 'ApiOutlined',
      id: p?.channelId || c?.channelId,
      name: ch?.name || p?.channelName || c?.channelName,
      fields: [
        [protocol, ch?.provider],
        [t('AgentMapping.collectorCount'), ch?.collectorNumber]
      ]
    },
    {
      kind: 'collector',
      icon: 'ClusterOutlined',
      id: props.local ? sourceId.value : p?.collectorId,
      name: c?.name || p?.collectorName,
      fields: [
        [t('AgentMapping.pointCount'), c?.pointNumber],
        [protocol, c?.provider !== ch?.provider ? c?.provider : undefined]
      ]
    },
    {
      kind: 'point',
      icon: 'AimOutlined',
      id: props.rule.originalId,
      name: p?.name,
      fields: [
        [t('AgentMapping.pointKey'), p?.pointKey],
        [t('AgentMapping.interval'), period],
        [t('AgentMapping.accessModes'), access],
        [protocol, p?.provider !== c?.provider && p?.provider !== ch?.provider ? p?.provider : undefined]
      ]
    }
  ]
  return nodes.filter((node) => node.id || node.name)
})
const summary = computed(() =>
  [!props.local && (gatewayName.value || sourceId.value), ...route.value.map((node) => node.name || node.id)].filter(Boolean).join(' / ')
)
watch(
  [sourceId, () => props.rule.originalId, isReport, fromParent, revision],
  async ([id, address, report, parent], _, onCleanup) => {
    let active = true
    onCleanup(() => {
      active = false
    })
    gateway.value = channel.value = collector.value = point.value = undefined
    emit('collector', undefined)
    loading.value = !!report
    failed.value = false
    if (!id || !report) return
    const gatewayId = props.local ? null : id
    async function read(kind: CatalogKind, entryId?: string, includes?: string[]) {
      if (!entryId) return
      try {
        return (await catalog(kind, gatewayId, props.local && kind === 'point' ? id : '', 0, 1, [{ column: 'id', value: entryId }], includes)).data[0]
      } catch {
        if (active) failed.value = true
      }
    }
    const [gw, p] = await Promise.all([
      props.local || (parent && props.device.parentName) ? undefined : read('gateway', id),
      read('point', address, [
        'id',
        'name',
        'pointKey',
        'collectorId',
        'collectorName',
        'channelId',
        'channelName',
        'provider',
        'interval',
        'accessModes'
      ])
    ])
    if (!active) return
    gateway.value = gw
    point.value = p
    emit('collector', props.local ? id : p?.collectorId)
    // 按所选来源读取目录，不靠点位名称、列表页或排序定位来源。
    const [c, ch] = await Promise.all([
      read('collector', props.local ? id : p?.collectorId),
      props.local || parent ? read('channel', p?.channelId) : undefined
    ])
    if (!active) return
    collector.value = c
    channel.value = ch
    loading.value = false
  },
  { immediate: true }
)
</script>
<style scoped>
.saved-source {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
  container: mapping-source / inline-size;
}
h4,
.source-summary,
.facts,
.facts dd {
  margin: 0;
}
h4 {
  font-size: 15px;
}
.source-heading,
.gateway {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.gateway,
.source-summary,
.node-kind,
.facts dt,
code {
  color: var(--text-color-secondary);
}
.gateway strong,
.identity strong {
  color: var(--text-color);
  font-weight: 600;
}
.gateway,
.source-summary,
.identity,
.facts dd {
  overflow-wrap: anywhere;
}
.source-route {
  list-style: none;
  margin: 0;
  padding: 0;
  border-block: 1px solid var(--line);
}
.source-route li {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-3) 0;
}
.source-route li + li {
  border-top: 1px solid var(--line);
}
.identity {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  min-width: 0;
}
.node-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: var(--r-2);
  color: var(--primary-color);
  background: var(--jet-theme-color-primary-bg, var(--info-bg));
}
.identity strong,
.identity code {
  display: block;
}
.node-kind,
code,
.facts dt {
  font-size: 12px;
}
.facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(7.5rem, 100%), 1fr));
  gap: var(--space-2) var(--space-3);
}
.facts dd {
  color: var(--text-color);
}
@container mapping-source (max-width: 34rem) {
  .source-route li {
    grid-template-columns: 1fr;
    gap: var(--space-2);
  }
  .facts:not(:empty) {
    padding-inline-start: calc(30px + var(--space-2));
  }
  .facts:empty {
    display: none;
  }
}
</style>
