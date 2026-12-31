<template>
  <DefineCreateButton>
    <j-permission-button
      type="primary"
      :has-permission="`${permissionKey}:add`"
      @click="add"
    >
      <template #icon><AIcon type="PlusOutlined" /></template>
      {{ t('pluginRuntime.addDriver') }}
    </j-permission-button>
  </DefineCreateButton>

  <FullPage
    flex
    class="plugin-list"
    :padding="16"
    :style="{ '--plugin-card-row-height': `${list.rowHeight.value}px` }"
  >
    <div class="plugin-list__toolbar">
      <ResponsiveToolbar>
        <template v-if="$slots.headerLeftRender" #leading>
          <div class="plugin-list__context">
            <slot name="headerLeftRender" />
          </div>
        </template>

        <template #search>
          <ConditionFilter
            class="plugin-list__filter"
            :columns="filterFields"
            @change="onSearchChange"
          />
        </template>

        <template #actions>
          <span class="plugin-list__count">
            {{ t('pluginRuntime.loaded', { count: list.items.value.length }) }}
          </span>
          <a-tooltip :title="t('pluginRuntime.refresh')">
            <a-button
              shape="circle"
              class="plugin-list__refresh"
              :loading="list.loading.value"
              :aria-label="t('pluginRuntime.refresh')"
              @click="list.refresh()"
            >
              <template #icon><AIcon type="ReloadOutlined" /></template>
            </a-button>
          </a-tooltip>
          <ReuseCreateButton />
        </template>
      </ResponsiveToolbar>
    </div>

    <div ref="viewport" class="plugin-list__body">
      <StreamList
        ref="scroll"
        class="plugin-list__scroll"
        tabindex="0"
        role="region"
        :aria-label="t('AccessComponent.listTitle.plugin')"
        :data="list.rows.value"
        :item-height="list.rowHeight.value"
        :loading="list.loading.value"
        :error="list.error.value"
        :has-more="list.more.value"
        @range-change="list.setRange"
        @load-more="list.loadMore"
        @retry="list.loadMore"
      >
        <template #renderItem="{ plugins }">
          <div
            class="plugin-list__row"
            :style="{ gridTemplateColumns: `repeat(${list.columns.value}, minmax(0, 1fr))` }"
          >
            <PluginCard
              v-for="plugin in plugins"
              :key="plugin.id"
              :data="plugin"
              :status="statusFor(plugin.id)"
              :metadata="runtime.descriptions.value[plugin.id]"
              :loading="runtime.loading.value.has(plugin.id)"
              :permission="permissionKey"
              :type-label="runtime.rows.value.find(node => node.driverId === plugin.id && node.typeName)?.typeName"
              :actions="actions(plugin)"
              :inspection-open="inspectionId === plugin.id"
              :inspection="inspectionId === plugin.id ? inspectionView : undefined"
              :can-view-logs="diagnostics.logs"
              @inspect="inspect(plugin.id, $event)"
              @refresh="refreshInspection"
              @retry="retryNode"
              @logs="openLogs"
            />
          </div>
        </template>

        <template #initial>
          <div class="plugin-list__skeleton" aria-hidden="true">
            <CardSummary
              v-for="n in 6"
              :key="n"
              class="plugin-list__placeholder"
              :data="{ title: '' }"
              :background-opacity="100"
              disabled
            >
              <template #title>
                <a-skeleton-input active size="small" />
              </template>
              <template #description>
                <a-skeleton active :title="false" :paragraph="{ rows: 2 }" />
              </template>
            </CardSummary>
          </div>
        </template>

        <template #error="{ retry }">
          <a-alert
            class="plugin-list__error"
            type="error"
            show-icon
            :message="list.errorMessage.value || t('pluginRuntime.loadFailed')"
          >
            <template #action>
              <a-button size="small" @click="retry">
                {{ t('pluginRuntime.retry') }}
              </a-button>
            </template>
          </a-alert>
        </template>

        <template #empty>
          <CloudEmpty
            :search="list.query.value.terms"
            :search-name="t('components.SecondKind.311605-0')"
          >
            <ReuseCreateButton />
          </CloudEmpty>
        </template>
      </StreamList>
    </div>
  </FullPage>

  <SaveModal
    v-if="visible"
    :data="editData || {}"
    @cancel="visible = false"
    @ok="save"
  />
</template>

<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { createReusableTemplate } from '@vueuse/core'
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import type { ConditionFilterChangePayload } from '@jetlinks-web-core/components/ConditionFilter'
import ResponsiveToolbar from '@jetlinks-web-core/components/ResponsiveToolbar'
import StreamList from '@jetlinks-web-core/components/StreamList/index.vue'
import { CardSummary } from '@jetlinks-web-core/components/CardBox'
import { useAuthStore } from '@jetlinks-web-core/store'
import { getTypes } from '../../../api/link/plugin'
import { usePluginPermission } from '../../../hooks/usePermission'
import { usePluginRuntime } from './usePluginRuntime'
import { usePluginList } from './usePluginList'
import { usePluginActions } from './usePluginActions'
import { pluginAvailability } from './runtimeState'
import type { PluginRuntimeInfo } from '../../../api/link/pluginRuntime'
import { useDiagnosticsAccess } from '../diagnostics/useDiagnosticsAccess'
import PluginCard from './PluginCard.vue'
import SaveModal from './Save.vue'

defineOptions({ name: 'PluginContent' })

const [DefineCreateButton, ReuseCreateButton] = createReusableTemplate()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const diagnostics = useDiagnosticsAccess()
const permissionKey = usePluginPermission()
const list = usePluginList()
const { viewport, scroll } = list
const { visible, editData, add, save, actions } = usePluginActions(() => list.refresh())
const inspectionId = ref<string>()

function inspect(id: string, open: boolean) {
  if (open) inspectionId.value = id
  else if (inspectionId.value === id) inspectionId.value = undefined
}

function onSearchChange(payload: ConditionFilterChangePayload) {
  list.refresh({ terms: payload?.filter?.terms || [] })
}

const demand = computed(() => (list.enabled.value ? list.visibleItems.value : []))
watch(demand, drivers => {
  if (!drivers.some(driver => driver.id === inspectionId.value)) {
    inspectionId.value = undefined
  }
})

const runtime = usePluginRuntime(() => demand.value)
const inspection = usePluginRuntime(
  () => demand.value.filter(driver => driver.id === inspectionId.value),
  true,
)
const inspectionView = computed(() => ({
  nodes: runtime.rows.value.filter(node => node.driverId === inspectionId.value),
  instances: inspection.rows.value,
  nodeError: runtime.error.value,
  instanceError: inspection.error.value,
  pending: inspection.pending.value,
  limitReached: inspection.limitReached.value,
  busy: inspection.busy.value,
}))

function refreshInspection() {
  runtime.refresh()
  inspection.refresh()
}

async function retryNode(node: PluginRuntimeInfo) {
  await inspection.retry(node.driverId, node)
  runtime.refresh()
}

function openLogs(serverId: string) {
  inspectionId.value = undefined
  void router.push({
    path: '/infrastructure/runtime-monitor',
    query: { view: 'cluster', nodeId: serverId, tool: 'logs' },
  })
}

const statusFor = (id: string) => runtime.status.value[id] || pluginAvailability([])

const filterFields = computed(() => [
  { title: t('plugin.index.293829-1'), dataIndex: 'id', search: { type: 'string' } },
  { title: t('plugin.index.293829-3'), dataIndex: 'name', search: { type: 'string' } },
  {
    title: t('plugin.index.293829-2'),
    dataIndex: 'type',
    search: {
      type: 'select',
      options: async () => {
        const response = await getTypes()
        return response.result?.map((item: { text: string; id: string }) => ({ ...item, label: item.text })) || []
      },
    },
  },
  { title: t('plugin.index.293829-6'), dataIndex: 'description', search: { type: 'string' } },
])

const parentTable = inject<{ initTableRef?: (table: { reload: () => void }) => void }>('tableRef', {})

onMounted(() => {
  list.refresh()
  parentTable.initTableRef?.({ reload: () => list.refresh() })
  if (route.query.save && authStore.hasPermission(`${permissionKey}:add`)) {
    add()
  }
})
</script>

<style scoped lang="less">
.plugin-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.plugin-list__toolbar {
  flex: none;
  min-width: 0;
}

.plugin-list__context {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.plugin-list__filter {
  width: 100%;
  min-width: 0;
}

.plugin-list__count {
  color: var(--text-color-muted);
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.plugin-list__refresh {
  flex: none;
}

.plugin-list__body {
  flex: 1 1 0;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.plugin-list__scroll {
  flex: 1 1 0;
  min-height: 0;
  scrollbar-gutter: stable;
}

.plugin-list__row {
  display: grid;
  gap: var(--space-4);
  padding-bottom: var(--space-4);
}

.plugin-list__skeleton {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(18.5rem, 100%), 1fr));
  gap: var(--space-4);
}

.plugin-list__placeholder {
  --panel-radius: var(--r-6);
  height: calc(var(--plugin-card-row-height, 192px) - var(--space-4));
  border-color: var(--line);
}

.plugin-list__error {
  text-align: left;
}
</style>
