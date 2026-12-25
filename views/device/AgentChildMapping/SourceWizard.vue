<template>
  <div class="wizard">
    <a-alert
      v-if="gatewayId === undefined"
      type="warning"
      show-icon
      :message="t('AgentMapping.noParent')"
    >
      <template
        v-if="property?.customMapping"
        #action
      >
        <a-button
          size="small"
          @click="cancel"
        >
          {{ t('AgentMapping.cancel') }}
        </a-button>
      </template>
    </a-alert>
    <template v-else>
      <header class="flow-head">
        <div v-if="gatewayId !== null" class="parent-scope">
          <AIcon type="GatewayOutlined" />
          <span>{{ t('AgentMapping.parentGateway') }}</span>
          <strong :title="gatewayId">{{ gatewayName || gatewayId }}</strong>
        </div>
        <a-steps
          size="small"
          :current="step"
          :items="steps"
          :responsive="false"
          class="steps"
          @change="goTo"
        />
      </header>
      <CatalogList
        v-if="step === 0 || !batch"
        :key="`${step}:${gatewayId}:${collector?.id}`"
        :kind="step === 0 ? 'collector' : 'point'"
        :gateway="gatewayId"
        :collector="collector?.id || ''"
        :selected="step === 0 ? collector?.id : point?.id"
        :current="currentId"
        :target-name="property?.metadataName"
        @pick="pick"
      />
      <BatchPreview
        v-if="batch && collector"
        v-show="step === 1"
        :key="`${gatewayId}:${collector.id}`"
        :gateway="gatewayId"
        :collector="collector.id"
        :properties="unmapped"
        :disabled="busy"
        @select="batchChanges = $event"
      />
      <PointReadings
        v-if="step === 1 && !batch && gatewayId && point?.pointRead && point.collectorId === collector?.id && point.collectorId"
        :key="JSON.stringify([gatewayId, point.collectorId, point.id])"
        :gateway="gatewayId"
        :collector="point.collectorId"
        :point="point"
      />
      <footer>
        <span
          v-if="batch"
          role="status"
        >
          {{
            step === 1
              ? t('AgentMapping.selectedCount', { count: changes.length, total: unmapped.length })
              : t('AgentMapping.chooseScope')
          }}
        </span>
        <span
          v-else
          class="summary"
        >
          <strong>{{ point?.name || point?.id || t('AgentMapping.noPoint') }}</strong>
          <AIcon type="ArrowRightOutlined" />
          <span>{{ property?.metadataName || property?.metadataId }}</span>
        </span>
        <div class="actions">
          <a-button
            v-if="!batch && (collector || property?.customMapping)"
            :disabled="busy"
            @click="cancel"
          >
            {{ t(property?.customMapping ? 'AgentMapping.cancel' : 'AgentMapping.cancelSelection') }}
          </a-button>
          <a-button
            type="primary"
            :loading="busy"
            :disabled="step !== 1 || !changes.length || busy"
            @click="submit"
          >
            {{
              batch
                ? t('AgentMapping.apply', { n: changes.length })
                : t(
                    unchanged
                      ? 'AgentMapping.unchanged'
                      : property?.customMapping
                      ? 'AgentMapping.confirmReplace'
                      : 'AgentMapping.save'
                  )
            }}
          </a-button>
        </div>
      </footer>
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import PointReadings from './PointReadings.vue'
import BatchPreview from './BatchPreview.vue'
import CatalogList from './CatalogList.vue'
import { binding, reportType, sameSource, type Binding, type CatalogItem, type PropertyRule } from './mapping'

const props = defineProps<{
  gatewayId?: string | null
  gatewayName?: string
  property?: PropertyRule
  currentCollector?: string
  batch: boolean
  unmapped: PropertyRule[]
  busy: boolean
}>()
const emit = defineEmits<{
  save: [changes: Binding[]]
  cancel: []
  dirty: [value: boolean]
  started: [value: boolean]
}>()
const { t } = useI18n()
const step = ref(0),
  collector = shallowRef<CatalogItem>(),
  point = shallowRef<CatalogItem>()
const batchChanges = shallowRef<Binding[]>([])
const currentId = computed(() => {
  const saved = props.property
  if (
    !saved?.customMapping ||
    saved.others?.mappingType !== reportType ||
    (props.gatewayId === null
      ? !saved.others.sourceCollectorId || (step.value !== 0 && saved.others.sourceCollectorId !== collector.value?.id)
      : saved.others.sourceDeviceId !== props.gatewayId)
  )
    return
  return step.value === 0 ? saved.others.sourceCollectorId || props.currentCollector : saved.originalId
})
const steps = computed(() => [
  { title: t('AgentMapping.collector'), description: collector.value?.name, disabled: props.busy },
  {
    title: t(props.batch ? 'AgentMapping.preview' : 'AgentMapping.point'),
    description: !props.batch && point.value ? point.value.name : undefined,
    disabled: props.busy || !collector.value
  }
])
const single = computed(() =>
  props.property && props.gatewayId !== undefined && collector.value && point.value?.collectorId === collector.value.id
    ? binding(props.property.metadataId, props.gatewayId, point.value.id, collector.value.id)
    : undefined
)
const unchanged = computed(() => !!single.value && sameSource(props.property, single.value))
const changes = computed(() =>
  props.batch ? batchChanges.value : single.value && !unchanged.value ? [single.value] : []
)
watch(
  () => !!single.value && !unchanged.value,
  (value) => emit('dirty', value),
  { immediate: true }
)
watch(
  () => !!collector.value,
  (value) => emit('started', value),
  { immediate: true }
)
function goTo(index: number) {
  if (steps.value[index] && !steps.value[index].disabled) step.value = index
}
function pick(item: CatalogItem) {
  if (props.busy) return
  if (step.value === 0) {
    if (collector.value?.id !== item.id) {
      point.value = undefined
      batchChanges.value = []
    }
    collector.value = item
    step.value = 1
  } else {
    point.value = item
  }
}
function cancel() {
  collector.value = point.value = undefined
  step.value = 0
  emit('cancel')
}
function submit() {
  if (!props.busy && props.gatewayId !== undefined && step.value === 1 && changes.value.length) emit('save', changes.value)
}
</script>
<style scoped>
.wizard {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}
.flow-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-5);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--line);
}
.parent-scope {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  max-width: 100%;
  color: var(--ink-2);
}
.parent-scope strong {
  color: var(--ink-1);
  overflow-wrap: anywhere;
}
.steps {
  flex: 1 1 18rem;
  min-width: 0;
}
.steps :deep(.ant-steps-item-description) {
  max-width: 18ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
}
footer,
.actions,
.summary {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
footer {
  margin-top: auto;
  justify-content: space-between;
  border-top: 1px solid var(--line);
  padding-top: 12px;
  color: var(--text-color-secondary);
}
.summary {
  min-width: 0;
  overflow-wrap: anywhere;
}
.actions {
  margin-inline-start: auto;
}
</style>
