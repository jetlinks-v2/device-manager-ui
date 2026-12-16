<template>
  <section
    class="mapping"
    :aria-label="t('Detail.index.957187-25')"
  >
    <header class="page-heading">
      <a-button
        v-if="mode !== 'single'"
        type="link"
        size="small"
        :disabled="busy || !!pending"
        @click="switchMode('single')"
      >
        <template #icon><AIcon type="ArrowLeftOutlined" /></template>
        {{ t('AgentMapping.backToProperties') }}
      </a-button>
      <div class="heading-line">
        <h3
          ref="heading"
          tabindex="-1"
        >
          {{
            t(
              mode === 'match' ? 'AgentMapping.batch' : mode === 'unbind' ? 'AgentMapping.unbind' : 'AgentMapping.title'
            )
          }}
        </h3>
        <span v-if="mode === 'single' && properties.length">
          {{ t('AgentMapping.progress', { n: mapped.length, total: properties.length }) }}
        </span>
        <span v-if="mode === 'single' && !editable && properties.length">{{ t('AgentMapping.readOnly') }}</span>
      </div>
      <p v-if="mode !== 'single'">{{ t(mode === 'match' ? (local ? 'AgentMapping.localBatchHint' : 'AgentMapping.batchHint') : 'AgentMapping.unbindHint') }}</p>
    </header>
    <a-alert
      v-if="loadError"
      type="warning"
      show-icon
      :message="pending ? t('AgentMapping.readbackFailed') : loadError"
    >
      <template #action>
        <a-button
          size="small"
          :loading="reading"
          @click="load"
        >
          {{ t('AgentMapping.retry') }}
        </a-button>
      </template>
    </a-alert>
    <div
      v-else-if="reading && !properties.length"
      class="initial-loading"
    >
      <a-spin />
    </div>
    <template v-else>
      <a-alert
        v-if="notice"
        :type="notice.type"
        :message="notice.text"
        show-icon
        closable
        class="notice"
        @close="notice = undefined"
      />
      <CloudEmpty
        v-if="!properties.length"
        :description="t(local ? 'AgentMapping.localNoProperties' : 'AgentMapping.noProperties')"
      />
      <BatchUnbind
        v-else-if="mode === 'unbind'"
        :properties="mapped"
        :local="local"
        :device="device"
        :busy="busy"
        @confirm="persist({ mode: 'unbind', unbind: $event })"
      />
      <div
        v-else-if="mode === 'match'"
        class="pane batch-pane"
      >
        <div class="batch-context">
          <AIcon type="ClusterOutlined" />
          <strong>{{ t('AgentMapping.scope', { n: unmapped.length }) }}</strong>
          <span>{{ t('AgentMapping.preserve', { n: mapped.length }) }}</span>
        </div>
        <SourceWizard
          :key="gatewayId"
          :gateway-id="gatewayId"
          :gateway-name="device.parentName"
          :batch="true"
          :unmapped="unmapped"
          :busy="busy"
          @save="persist({ mode: 'match', changes: $event })"
        />
      </div>
      <div
        v-else
        class="workspace pane"
        :class="{ 'show-detail': mobileDetail }"
      >
        <aside
          class="attribute-pane"
          :aria-label="t(local ? 'AgentMapping.localAttributes' : 'AgentMapping.attributes')"
        >
          <div class="attribute-tools">
            <header class="attribute-heading">
              <h4>{{ t(local ? 'AgentMapping.localAttributes' : 'AgentMapping.attributes') }}</h4>
              <BatchDropdown
                v-if="editable"
                class="list-batch"
                :actions="batchActions"
              />
            </header>
            <ConditionFilter
              v-model="editorTerms"
              :fields="propertyFields"
              :placeholder="t('AgentMapping.propertySearch')"
              @change="searchProperties"
            />
            <ChipGroup
              v-model="filter"
              :options="filters"
              style-variant="inline"
              role="group"
              :aria-label="t('AgentMapping.state')"
            />
          </div>
          <div class="attribute-rows">
            <SelectableListCard
              v-for="item in rows"
              :key="item.metadataId"
              class="attribute-row"
              :active="item.metadataId === selectedId"
              :disabled="busy"
              @click="openProperty(item.metadataId)"
            >
              <span class="property-name">
                <strong :title="item.metadataName">{{ item.metadataName || item.metadataId }}</strong>
                <code
                  v-if="item.metadataName"
                  :title="item.metadataId"
                >
                  {{ item.metadataId }}
                </code>
              </span>
              <a-tag :color="item.customMapping ? 'green' : undefined">
                {{ t(item.customMapping ? 'AgentMapping.bound' : 'AgentMapping.free') }}
              </a-tag>
            </SelectableListCard>
            <div
              v-if="!rows.length"
              class="empty-attributes"
            >
              <CloudEmpty :description="t('AgentMapping.noResults')" />
              <a-button
                type="link"
                @click="clearFilter"
              >
                {{ t('AgentMapping.clearFilter') }}
              </a-button>
            </div>
          </div>
          <CorePagination
            v-if="total > pageSize"
            :current="current"
            :page-size="pageSize"
            :total="total"
            :disabled="busy"
            :show-size-changer="false"
            size="small"
            @change="changePage"
          />
        </aside>
        <article
          class="detail-pane"
          :class="{ choosing: editable && active && (!active.customMapping || replacing) }"
        >
          <a-button
            class="back-list"
            type="link"
            size="small"
            @click="mobileDetail = false"
          >
            <AIcon type="ArrowLeftOutlined" />
            {{ t(local ? 'AgentMapping.localAttributes' : 'AgentMapping.attributes') }}
          </a-button>
          <header
            v-if="active || editable"
            class="target"
          >
            <div
              v-if="active"
              class="target-summary"
            >
              <small>{{ t('AgentMapping.target') }}</small>
              <h3
                ref="targetTitle"
                tabindex="-1"
              >
                {{ active.metadataName || active.metadataId }}
              </h3>
              <a-tag :color="active.customMapping ? 'green' : undefined">
                {{ t(active.customMapping ? 'AgentMapping.bound' : 'AgentMapping.free') }}
              </a-tag>
              <code v-if="active.metadataName">{{ active.metadataId }}</code>
            </div>
            <BatchDropdown
              v-if="editable"
              class="target-batch"
              :actions="batchActions"
            />
          </header>
          <template v-if="active">
            <CurrentSource
              v-if="active.customMapping"
              :rule="active"
              :local="local"
              :device="device"
              :compact="editable && replacing"
              @collector="savedCollector = $event"
            >
              <template
                v-if="editable"
                #actions
              >
                <TableActions :key="active.metadataId">
                  <TableActionsItem common>
                    <a-button
                      type="link"
                      size="small"
                      :disabled="busy"
                      @click="replacing = true"
                    >
                      {{ t('AgentMapping.replace') }}
                    </a-button>
                  </TableActionsItem>
                  <TableActionsItem
                    :close-on-click="false"
                    v-slot="{ close }"
                  >
                    <a-popconfirm
                      :disabled="busy"
                      :title="t('AgentMapping.unbindPropertyTitle', { name: active.metadataName || active.metadataId })"
                      :ok-text="t('AgentMapping.confirmUnbind')"
                      :ok-button-props="{ danger: true }"
                      :cancel-text="t('AgentMapping.cancel')"
                      @cancel="close()"
                      @confirm="confirmUnbind(close)"
                    >
                      <template #description>
                        <div class="unbind-confirm">
                          <strong>{{ device.name || deviceId }}</strong>
                          ·
                          <code>{{ active.metadataId }}</code>
                          <p>{{ t('AgentMapping.unbindEffect') }}</p>
                        </div>
                      </template>
                      <a-button
                        type="text"
                        danger
                        :disabled="busy"
                      >
                        <template #icon><AIcon type="DisconnectOutlined" /></template>
                        {{ t('AgentMapping.unbindProperty') }}
                      </a-button>
                    </a-popconfirm>
                  </TableActionsItem>
                </TableActions>
              </template>
            </CurrentSource>
            <SourceWizard
              v-if="editable && (!active.customMapping || replacing)"
              :key="`${gatewayId}:${active.metadataId}`"
              :gateway-id="gatewayId"
              :gateway-name="device.parentName"
              :property="active"
              :batch="false"
              :unmapped="unmapped"
              :busy="busy"
              :current-collector="savedCollector"
              @dirty="dirty = $event"
              @started="started = $event"
              @cancel="cancelSelection"
              @save="persist({ mode: 'single', changes: $event })"
            />
            <p
              v-else-if="!editable && !active.customMapping"
              class="muted"
            >
              {{ t('AgentMapping.noSource') }}
            </p>
          </template>
          <CloudEmpty
            v-else
            :description="t(local ? 'AgentMapping.localSelectProperty' : 'AgentMapping.selectProperty')"
          />
        </article>
      </div>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, ref, shallowRef, toRef, watch } from 'vue'
import { Modal } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { CorePagination, SelectableListCard, TableActions, TableActionsItem } from '@jetlinks-web-core/components'
import type { BatchActionsType } from '@jetlinks-web-core/components/BatchDropdown/types'
import ConditionFilter, {
  type ConditionFilterChangePayload,
  type ConditionFilterTerm
} from '@jetlinks-web-core/components/ConditionFilter'
import { useLocalPagination } from '@jetlinks-web-core/components/CorePagination/useLocalPagination'
import { useDeviceDetailPermissions } from '../list/hooks/useDeviceDetailPermissions'
import type { IotDevice } from '../list/types'
import { propertyPredicate, searchFields } from './search'
import CurrentSource from './CurrentSource.vue'
import SourceWizard from './SourceWizard.vue'
import BatchUnbind from './BatchUnbind.vue'
import {
  readProperties,
  sameSource,
  saveBindings,
  unbinding,
  type Binding,
  type PropertyRule,
  type Unbinding
} from './mapping'

const props = defineProps<{ deviceId: string; device: IotDevice; local?: boolean }>()
const gatewayId = computed(() => props.local ? null : props.device.parentId || undefined)
const can = useDeviceDetailPermissions(toRef(props, 'device')),
  editable = computed(() => can('update'))
const { t } = useI18n()
type BindMode = 'single' | 'match'
type Mode = BindMode | 'unbind'
type WriteRequest = { mode: BindMode; changes: Binding[] } | { mode: 'single' | 'unbind'; unbind: PropertyRule[] }
type PendingWrite = { kind: BindMode; changes: Binding[] } | { kind: 'unbind'; changes: Unbinding[] }
const properties = shallowRef<PropertyRule[]>([]),
  pending = shallowRef<PendingWrite>()
const reading = ref(true),
  saving = ref(false),
  busy = computed(() => reading.value || saving.value)
const loadError = ref(''),
  notice = shallowRef<{ type: 'success' | 'warning' | 'error'; text: string }>()
const mode = ref<Mode>('single'),
  selectedId = ref(''),
  filter = ref('all'),
  mobileDetail = ref(false)
const replacing = ref(false),
  dirty = ref(false),
  started = ref(false),
  savedCollector = ref<string>()
const heading = ref<HTMLElement>(),
  targetTitle = ref<HTMLElement>()
const active = computed(() => properties.value.find((row) => row.metadataId === selectedId.value))
const unmapped = computed(() => properties.value.filter((row) => !row.customMapping))
const mapped = computed(() => properties.value.filter((row) => row.customMapping))
const batchActions = computed<BatchActionsType[]>(() => [
  {
    key: 'match',
    text: t('AgentMapping.batch'),
    icon: 'ClusterOutlined',
    disabled: busy.value || gatewayId.value === undefined || !unmapped.value.length,
    onClick: () => switchMode('match')
  },
  {
    key: 'unbind',
    text: t('AgentMapping.unbind'),
    icon: 'DisconnectOutlined',
    disabled: busy.value || !mapped.value.length,
    onClick: () => switchMode('unbind')
  }
])
const filters = computed(() => [
  { key: 'all', label: t('AgentMapping.all'), count: properties.value.length },
  { key: 'free', label: t('AgentMapping.free'), count: unmapped.value.length },
  { key: 'bound', label: t('AgentMapping.bound'), count: mapped.value.length }
])
const propertyFields = computed(() => searchFields('property', t))
const editorTerms = ref<ConditionFilterTerm[]>([]),
  terms = shallowRef<ConditionFilterTerm[]>([])
const filtered = computed(() => {
  const matches = propertyPredicate(terms.value)
  return properties.value.filter(
    (row) => (filter.value === 'all' || (filter.value === 'bound') === row.customMapping) && matches(row)
  )
})
const { rows, current, pageSize, total, changePage, reset } = useLocalPagination(filtered)
let alive = true
onScopeDispose(() => {
  alive = false
})
function finishEditing() {
  replacing.value = false
  dirty.value = false
  started.value = false
}
function selectProperty(id = '') {
  if (id === selectedId.value) return
  finishEditing()
  selectedId.value = id
  if (!id) mobileDetail.value = false
}
function alignSelection() {
  // 搜索和翻页只改变左侧列表；有未完成的选点时，显式切换属性才离开当前编辑。
  if (active.value && (dirty.value || started.value || replacing.value)) return
  if (!rows.value.some((row) => row.metadataId === selectedId.value)) selectProperty(rows.value[0]?.metadataId)
}
function reveal(id: string) {
  const pos = filtered.value.findIndex((row) => row.metadataId === id)
  if (pos < 0) {
    alignSelection()
    return
  }
  current.value = Math.floor(pos / pageSize.value) + 1
  selectProperty(id)
}
function searchProperties(query: ConditionFilterChangePayload) {
  terms.value = query.terms
}
function clearFilter() {
  editorTerms.value = []
  terms.value = []
  filter.value = 'all'
}
watch([terms, filter], reset, { flush: 'sync' })
watch(rows, alignSelection, { immediate: true })
function cancelSelection() {
  finishEditing()
  alignSelection()
}
function guarded(next: () => void) {
  if (busy.value || pending.value) return
  if (!dirty.value) {
    next()
    return
  }
  Modal.confirm({
    title: t('AgentMapping.discardTitle'),
    content: t('AgentMapping.discardHint'),
    okText: t('AgentMapping.discard'),
    cancelText: t('AgentMapping.keep'),
    onOk: () => {
      if (alive && !busy.value) next()
    }
  })
}
function openProperty(id: string) {
  const show = () => {
    selectProperty(id)
    mobileDetail.value = true
    nextTick(() => targetTitle.value?.focus())
  }
  if (id === selectedId.value) show()
  else guarded(show)
}
function switchMode(next: Mode) {
  if (next !== 'single' && !editable.value) return
  guarded(() => {
    finishEditing()
    mode.value = next
    notice.value = undefined
    alignSelection()
    nextTick(() => heading.value?.focus())
  })
}
async function load() {
  reading.value = true
  try {
    const rows = await readProperties(props.deviceId)
    if (!alive) return
    properties.value = rows
    loadError.value = ''
    const written = pending.value
    if (!written) return

    const byId = new Map(rows.map((row) => [row.metadataId, row]))
    if (written.kind === 'unbind') {
      // 设备级映射解除后，读回结果仍可能包含产品级映射，不能把 HTTP 成功当成全部未映射。
      const cleared = written.changes.filter((change) => byId.get(change.metadataId)?.customMapping === false).length
      notice.value =
        cleared === written.changes.length
          ? { type: 'success', text: t('AgentMapping.unbound', { n: cleared }) }
          : {
              type: 'warning',
              text: t('AgentMapping.unbindReadback', { n: cleared, remaining: written.changes.length - cleared })
            }
    } else {
      const confirmed = written.changes.every((change) => sameSource(byId.get(change.metadataId), change))
      notice.value = confirmed
        ? {
            type: 'success',
            text: t(written.kind === 'match' ? 'AgentMapping.applied' : 'AgentMapping.saved', {
              n: written.changes.length
            })
          }
        : { type: 'warning', text: t('AgentMapping.readbackMismatch') }
    }
    if (mode.value !== 'single') clearFilter()
    pending.value = undefined
    mode.value = 'single'
    finishEditing()
    reveal(written.changes[0].metadataId)
  } catch (error) {
    if (alive) loadError.value = (error instanceof Error && error.message) || t(props.local ? 'AgentMapping.localLoadFailed' : 'AgentMapping.loadFailed')
  } finally {
    if (alive) reading.value = false
  }
}
async function persist(request: WriteRequest) {
  if (!alive || !editable.value || busy.value || pending.value || request.mode !== mode.value) return
  saving.value = true
  notice.value = undefined
  try {
    let write: PendingWrite
    if ('unbind' in request) {
      if (!request.unbind.length) return
      const latest = await readProperties(props.deviceId)
      if (!alive) return
      const byId = new Map(latest.map((row) => [row.metadataId, row]))
      if (request.unbind.some((row) => !sameSource(byId.get(row.metadataId), row))) {
        properties.value = latest
        if (request.mode === 'single') reveal(request.unbind[0].metadataId)
        notice.value = { type: 'warning', text: t('AgentMapping.unbindChanged') }
        return
      }
      write = { kind: 'unbind', changes: request.unbind.map((row) => unbinding(row.metadataId)) }
    } else {
      let changes = request.changes
      if (!changes.length) return
      if (request.mode === 'match') {
        // 不覆盖预览期间别人新建的映射。
        const latest = await readProperties(props.deviceId)
        if (!alive) return
        const free = new Set(latest.filter((row) => !row.customMapping).map((row) => row.metadataId))
        changes = changes.filter((change) => free.has(change.metadataId))
        if (!changes.length) {
          properties.value = latest
          mode.value = 'single'
          notice.value = { type: 'warning', text: t('AgentMapping.nothingToApply') }
          return
        }
      }
      if (!props.local && (!props.device.parentId || changes.some((change) => change.others.sourceDeviceId !== props.device.parentId))) {
        notice.value = { type: 'warning', text: t('AgentMapping.parentChanged') }
        return
      }
      write = { kind: request.mode, changes }
    }
    await saveBindings(props.deviceId, write.changes)
    if (!alive) return
    pending.value = write
    await load()
  } catch (error) {
    if (alive)
      notice.value = { type: 'error', text: (error instanceof Error && error.message) || t('AgentMapping.saveFailed') }
  } finally {
    if (alive) saving.value = false
  }
}
function confirmUnbind(close: () => void) {
  close()
  if (active.value) persist({ mode: 'single', unbind: [active.value] })
}
onMounted(load)
</script>
<style scoped>
.mapping {
  container: mapping / inline-size;
  min-width: 0;
  padding: var(--space-4);
  color: var(--text-color);
}
.page-heading {
  display: grid;
  justify-items: start;
  gap: var(--space-1);
  margin-bottom: var(--space-3);
}
.heading-line,
.batch-context,
.target-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}
h3,
h4 {
  margin: 0;
}
h3 {
  font-size: 18px;
  line-height: 1.45;
}
h4 {
  font-size: 15px;
}
.heading-line span,
.target small,
.target code,
.property-name code,
.muted {
  font-size: 12px;
  color: var(--text-color-secondary);
}
.page-heading p,
.batch-context span {
  margin: 0;
  color: var(--text-color-secondary);
}
.pane {
  border: 1px solid var(--line);
  border-radius: var(--r-3);
  background: var(--bg);
}
.workspace {
  --pane-limit: clamp(450px, calc(100dvh - 300px), 740px);
  display: grid;
  grid-template-columns: clamp(252px, 26%, 316px) minmax(0, 1fr);
}
.attribute-pane {
  contain: size;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  min-height: 0;
  padding: var(--space-3);
  border-inline-end: 1px solid var(--line);
}
.list-batch {
  display: none;
}
.attribute-heading {
  min-height: 32px;
}
.attribute-tools {
  display: grid;
  gap: var(--space-2);
}
.attribute-heading,
.attribute-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.attribute-rows {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
}
.attribute-row {
  margin-block: 2px;
}
.attribute-row[aria-pressed='false']:not([aria-disabled]):hover {
  background: var(--bg-hover);
}
.attribute-row[aria-pressed='true'] {
  color: var(--primary-color);
  background: var(--jet-theme-color-primary-bg, var(--info-bg));
  border-color: transparent;
}
.attribute-row :deep(.ant-tag),
.target :deep(.ant-tag) {
  margin: 0;
}
.property-name {
  display: grid;
  min-width: 0;
}
.property-name > * {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.detail-pane,
.batch-pane {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
}
.detail-pane {
  min-height: 22rem;
  max-height: var(--pane-limit);
  overflow-y: auto;
}
.detail-pane.choosing {
  height: var(--pane-limit);
}
.target-summary {
  min-width: 0;
}
.target-batch {
  flex: none;
  margin-inline-start: auto;
}
.target {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  border-bottom: 1px solid var(--line);
  padding-bottom: var(--space-3);
  overflow-wrap: anywhere;
}
.unbind-confirm {
  max-inline-size: min(19rem, calc(100vw - 5rem));
  overflow-wrap: anywhere;
}
.unbind-confirm p {
  margin: var(--space-1) 0 0;
}
.back-list {
  display: none;
}
.batch-pane {
  min-height: 0;
  height: clamp(425px, calc(100dvh - 310px), 760px);
  overflow: auto;
}
.batch-context {
  border-bottom: 1px solid var(--line);
  padding-bottom: var(--space-3);
}
.batch-context span {
  margin-inline-start: auto;
}
.initial-loading,
.empty-attributes {
  padding: var(--space-4);
  text-align: center;
}
.notice {
  margin-bottom: var(--space-3);
}
@container mapping (max-width: 700px) {
  .workspace {
    display: block;
  }
  .list-batch {
    display: block;
  }
  .attribute-pane {
    contain: none;
    border: 0;
  }
  .attribute-rows {
    flex: auto;
    max-height: 54dvh;
  }
  .workspace:not(.show-detail) .detail-pane,
  .workspace.show-detail .attribute-pane {
    display: none;
  }
  .detail-pane,
  .detail-pane.choosing,
  .batch-pane {
    min-height: 0;
    max-height: none;
    height: auto;
  }
  .back-list {
    display: inline-flex;
    align-self: flex-start;
    padding-inline: 0;
  }
}
</style>
