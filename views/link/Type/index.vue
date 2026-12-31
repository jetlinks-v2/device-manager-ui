<template>
  <DefineEmptyCreate>
    <j-permission-button
      type="primary"
      has-permission="link/Type:add"
      @click="handleAdd"
    >
      <template #icon>
        <AIcon type="PlusOutlined" />
      </template>
      {{ $t('Type.index.196842-0') }}
    </j-permission-button>
  </DefineEmptyCreate>

  <FullPage flex class="network-list-page">
    <div class="network-list-page__toolbar">
      <ResponsiveToolbar>
        <template #leading>
          <a-segmented
            :value="statusFilter"
            :options="statusSegmentedOptions"
            :aria-label="$t('Type.index.196842-7')"
            @change="handleStatusChange"
          >
            <template #label="{ payload }">
              <span class="network-list-page__seg-item">
                <span
                  v-if="payload.tone"
                  class="network-list-page__seg-dot"
                  :class="`is-${payload.tone}`"
                />
                <span>{{ payload.label }}</span>
                <SkeletonText
                  v-if="stateCountsLoading && payload.count === undefined"
                  :width="18"
                  :height="12"
                />
                <span
                  v-else-if="payload.count !== undefined"
                  class="network-list-page__seg-count"
                  :class="{ 'is-zero': payload.count === 0 }"
                >
                  {{ formatNumber(payload.count) }}
                </span>
                <span v-else class="network-list-page__seg-count is-zero">—</span>
              </span>
            </template>
          </a-segmented>
        </template>

        <template #search>
          <ConditionFilter
            v-model="filterTerms"
            :fields="filterFields"
            @change="handleFilterChange"
          />
        </template>

        <template #actions>
          <EmptyCreateButton />
          <a-tooltip :title="$t('Type.network.refresh')">
            <a-button
              type="text"
              shape="circle"
              :aria-label="$t('Type.network.refresh')"
              @click="refresh"
            >
              <template #icon>
                <AIcon type="ReloadOutlined" />
              </template>
            </a-button>
          </a-tooltip>
        </template>
      </ResponsiveToolbar>
    </div>

    <a-alert
      v-if="loadError"
      class="network-list-page__alert"
      type="error"
      show-icon
      :message="$t('Type.network.listLoadFailed')"
    >
      <template #action>
        <a-button size="small" @click="retryLoad">
          {{ $t('Type.network.retry') }}
        </a-button>
      </template>
    </a-alert>

    <div class="network-list-page__results">
      <ProTable
        ref="tableRef"
        mode="TABLE"
        row-key="id"
        :columns="columns"
        :request="loadPage"
        :default-params="defaultParams"
        :params="tableParams"
        :scroll="{ x: 1040 }"
        :body-style="{ padding: 0, background: 'transparent' }"
        @request-error="handleRequestError"
      >
        <template #emptyText>
          <div>
            <CloudEmpty
              v-if="loadedSuccessfully && !loadError"
              :search="submittedTerms"
              :search-name="$t('Status.index.565893-0')"
            >
              <EmptyCreateButton />
              <template #search-action>
                <a-button @click="clearAllFilters">
                  {{ $t('Type.network.clearFilter') }}
                </a-button>
              </template>
            </CloudEmpty>
          </div>
        </template>

        <template #name="record">
          <div class="network-identity">
            <div class="network-identity__avatar" :class="`is-${getTypeMeta(record).toneClass}`">
              {{ getTypeMeta(record).shortCode }}
            </div>
            <div class="network-identity__content">
              <EntityNameLink
                :text="getI18nText(record, 'name') || record.name"
                :tooltip="getI18nText(record, 'name') || record.name"
                @click="openDetailDrawer(record)"
              />
              <div class="network-identity__sub">
                <span class="network-identity__type">{{ getTypeDisplayName(record) }}</span>
                <span
                  v-if="getEndpointSummary(record).secure"
                  class="network-identity__tls"
                >
                  TLS
                </span>
              </div>
            </div>
          </div>
        </template>

        <template #state="record">
          <StatusTag
            :bordered="false"
            :status="getStatusTone(record)"
            :text="record.state?.text || '—'"
          />
        </template>

        <template #shareCluster="record">
          <div class="network-cluster-cell">
            <span>
              {{
                record.shareCluster === true
                  ? $t('Type.index.196842-3')
                  : $t('Type.index.196842-4')
              }}
            </span>
            <span
              v-if="record.shareCluster === false && Array.isArray(record.cluster)"
              class="network-cluster-cell__count"
            >
              {{ $t('Type.network.nodesCount', [record.cluster.length]) }}
            </span>
          </div>
        </template>

        <template #details="record">
          <NetworkEndpointsCell
            :summary="getEndpointSummary(record)"
            @copy="(addr) => copyText(addr)"
            @copy-all="(addrs) => copyText(addrs.join('\n'), $t('Type.network.copiedAll'))"
          />
        </template>

        <template #description="record">
          <span
            v-if="getI18nText(record, 'description')"
            class="network-desc-cell"
            :title="getI18nText(record, 'description')"
          >
            {{ getI18nText(record, 'description') }}
          </span>
          <span v-else class="network-desc-cell is-empty">—</span>
        </template>

        <template #action="record">
          <TableActions>
            <TableActionsItem
              v-for="item in getActions(record)"
              :key="item.key"
              :common="item.common"
              :separated="item.separated"
              v-slot="{ placement }"
            >
              <j-permission-button
                :disabled="item.disabled"
                :pop-confirm="item.popConfirm"
                :tooltip="item.tooltip"
                :size="placement === 'inline' ? 'small' : undefined"
                :type="placement === 'inline' ? 'link' : 'text'"
                :danger="item.danger"
                :has-permission="'link/Type:' + item.key"
                :aria-label="item.text"
                @click="item.onClick"
              >
                <template #icon>
                  <AIcon :type="item.icon" />
                </template>
                <span v-if="placement === 'more'">{{ item.text }}</span>
              </j-permission-button>
            </TableActionsItem>
          </TableActions>
        </template>
      </ProTable>
    </div>

    <NetworkDetailDrawer
      v-model:open="drawerOpen"
      :record="drawerRecord"
      :endpoint-labels="endpointLabels"
      :on-toggle-state="handleToggleState"
      @edit="handleEdit"
      @copy="(addr) => copyText(addr)"
      @copy-all="(addrs) => copyText(addrs.join('\n'), $t('Type.network.copiedAll'))"
    />
  </FullPage>
</template>

<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import {
  CloudEmpty,
  ConditionFilter,
  EntityNameLink,
  FullPage,
  ProTable,
  StatusTag,
  TableActions,
  TableActionsItem,
} from '@jetlinks-web-core/components'
import ResponsiveToolbar from '@jetlinks-web-core/components/ResponsiveToolbar'
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import { getI18nText } from '../../../utils/i18n'
import NetworkDetailDrawer from './components/NetworkDetailDrawer.vue'
import NetworkEndpointsCell from './components/NetworkEndpointsCell.vue'
import { useNetworkListPage } from './hooks/useNetworkListPage'

defineOptions({ name: 'TypePage' })

const { t: $t } = useI18n()
const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()

const {
  tableRef,
  columns,
  defaultParams,
  filterFields,
  filterTerms,
  submittedTerms,
  tableParams,
  statusFilter,
  statusSegmentedOptions,
  stateCountsLoading,
  loadedSuccessfully,
  loadError,
  drawerOpen,
  drawerRecord,
  endpointLabels,
  formatNumber,
  loadPage,
  handleRequestError,
  retryLoad,
  refresh,
  handleFilterChange,
  handleStatusChange,
  clearAllFilters,
  handleAdd,
  handleEdit,
  openDetailDrawer,
  handleToggleState,
  getActions,
  copyText,
  getEndpointSummary,
  getTypeMeta,
  getTypeDisplayName,
  getStatusTone,
} = useNetworkListPage()
</script>

<style scoped lang="less">
.network-list-page {
  min-width: 0;
}

.network-list-page__toolbar {
  flex: none;
  padding: var(--space-4) var(--space-6) var(--space-3);
}

.network-list-page__alert {
  flex: none;
  margin: 0 var(--space-6) var(--space-3);
}

.network-list-page__results {
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  padding: 0 var(--space-6) var(--space-3);
}

.network-list-page__seg-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.network-list-page__seg-dot {
  width: 6px;
  height: 6px;
  border-radius: var(--r-pill);
  flex: none;

  &.is-success {
    background: var(--success);
  }
  &.is-disabled {
    background: var(--text-color-muted);
  }
}

.network-list-page__seg-count {
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
  color: var(--text-color-muted);

  &.is-zero {
    color: var(--text-color-disabled);
  }
}

.network-identity {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.network-identity__avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: var(--r-4);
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

.network-identity__content {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.network-identity__sub {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
}

.network-identity__type {
  font-size: var(--fs-12);
  color: var(--text-color-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.network-identity__tls {
  display: inline-flex;
  align-items: center;
  flex: none;
  padding: 0 var(--space-2);
  border-radius: var(--r-2);
  background: var(--success-bg);
  color: var(--success);
  font-size: var(--fs-12);
  font-weight: 500;
  line-height: 1.5;
}

.network-cluster-cell {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: nowrap;
  white-space: nowrap;
  color: var(--text-color);
}

.network-cluster-cell__count {
  padding: 0 var(--space-2);
  border-radius: var(--r-2);
  background: var(--bg-control);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.network-desc-cell {
  color: var(--text-color-secondary);

  &.is-empty {
    color: var(--text-color-disabled);
  }
}

@media (max-width: 1120px) {
  .network-list-page__toolbar {
    padding: var(--space-4) var(--space-4) var(--space-3);
  }

  .network-list-page__alert {
    margin: 0 var(--space-4) var(--space-3);
  }

  .network-list-page__results {
    padding: 0 var(--space-4) var(--space-3);
  }
}
</style>
