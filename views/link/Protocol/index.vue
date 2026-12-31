<template>
  <DefineEmptyCreate>
    <j-permission-button
      type="primary"
      has-permission="link/Protocol:add"
      @click="handleAdd"
    >
      <template #icon>
        <AIcon type="PlusOutlined" />
      </template>
      {{ $t('Protocol.list.addProtocol') }}
    </j-permission-button>
  </DefineEmptyCreate>

  <FullPage flex class="protocol-list-page">
    <div class="protocol-list-page__toolbar">
      <ResponsiveToolbar>
        <template #search>
          <ConditionFilter
            v-model="filterTerms"
            :fields="filterFields"
            @change="handleFilterChange"
          />
        </template>

        <template #actions>
          <EmptyCreateButton />
          <a-tooltip :title="$t('Protocol.list.refresh')">
            <a-button
              type="text"
              shape="circle"
              :aria-label="$t('Protocol.list.refresh')"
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
      class="protocol-list-page__alert"
      type="error"
      show-icon
      :message="$t('Protocol.list.loadFailed')"
    >
      <template #action>
        <a-button size="small" @click="retryLoad">
          {{ $t('Protocol.list.retry') }}
        </a-button>
      </template>
    </a-alert>

    <div class="protocol-list-page__results">
      <ProTable
        ref="tableRef"
        mode="TABLE"
        row-key="id"
        :columns="columns"
        :request="loadPage"
        :default-params="defaultParams"
        :params="tableParams"
        :scroll="{ x: 960 }"
        :body-style="{ padding: 0, background: 'transparent' }"
        @request-error="handleRequestError"
      >
        <template #emptyText>
          <div>
            <CloudEmpty
              v-if="loadedSuccessfully && !loadError"
              :search="submittedTerms"
              :search-name="$t('Protocol.list.objectName')"
            >
              <EmptyCreateButton />
              <template #search-action>
                <a-button @click="clearAllFilters">
                  {{ $t('Protocol.list.clearFilter') }}
                </a-button>
              </template>
            </CloudEmpty>
          </div>
        </template>

        <template #name="record">
          <div class="protocol-identity">
            <div
              class="protocol-identity__tile"
              :class="`is-${getProtocolTypeTone(normalizeProtocolType(record.type))}`"
              aria-hidden="true"
            >
              <AIcon :type="protocolTypeFontIcon(normalizeProtocolType(record.type))" />
            </div>
            <div class="protocol-identity__body">
              <div
                class="protocol-identity__name"
                :title="getI18nText(record, 'name') || record.name"
              >
                {{ getI18nText(record, 'name') || record.name || '—' }}
              </div>
              <div class="protocol-identity__sub">
                <span class="protocol-identity__id" :title="record.id">
                  {{ record.id }}
                </span>
                <a-tooltip :title="$t('Protocol.list.copyId')">
                  <button
                    type="button"
                    class="protocol-identity__copy"
                    :aria-label="$t('Protocol.list.copyId')"
                    @click.stop="copyId(record.id)"
                  >
                    <AIcon type="CopyOutlined" />
                  </button>
                </a-tooltip>
              </div>
            </div>
          </div>
        </template>

        <template #type="record">
          <span
            class="protocol-type-pill"
            :class="`is-${getProtocolTypeTone(normalizeProtocolType(record.type))}`"
          >
            <AIcon
              :type="protocolTypeFontIcon(normalizeProtocolType(record.type))"
              class="protocol-type-pill__icon"
            />
            <span>{{ typeLabel(normalizeProtocolType(record.type)) || '—' }}</span>
          </span>
        </template>

        <template #package="record">
          <span
            v-if="getProtocolPackageDisplay(record).text"
            class="protocol-package-cell"
            :title="getProtocolPackageDisplay(record).title"
          >
            {{ getProtocolPackageDisplay(record).text }}
          </span>
          <span v-else class="protocol-cell-empty">—</span>
        </template>

        <template #version="record">
          <span
            v-if="getProtocolVersionDisplay(record)"
            class="protocol-version-tag"
          >
            {{ getProtocolVersionDisplay(record) }}
          </span>
          <span v-else class="protocol-cell-empty">—</span>
        </template>

        <template #description="record">
          <span
            v-if="getI18nText(record, 'description')"
            class="protocol-desc-cell"
            :title="getI18nText(record, 'description')"
          >
            {{ getI18nText(record, 'description') }}
          </span>
          <span v-else class="protocol-cell-empty">—</span>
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
                :tooltip="placement === 'inline' ? item.tooltip : undefined"
                :size="placement === 'inline' ? 'small' : undefined"
                :type="placement === 'inline' ? 'link' : 'text'"
                :danger="item.danger"
                :has-permission="'link/Protocol:' + item.key"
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

    <Save v-if="visible" :data="current" @change="saveChange" />
  </FullPage>
</template>

<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import {
  CloudEmpty,
  ConditionFilter,
  FullPage,
  ProTable,
  TableActions,
  TableActionsItem,
} from '@jetlinks-web-core/components'
import ResponsiveToolbar from '@jetlinks-web-core/components/ResponsiveToolbar'
import { getI18nText } from '../../../utils/i18n'
import Save from './Save/index.vue'
import { protocolTypeFontIcon } from './protocolTypeAssets'
import { useProtocolList } from './hooks/useProtocolList'

defineOptions({ name: 'ProtocolListPage' })

const { t: $t } = useI18n()
const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()

const {
  tableRef,
  columns,
  filterFields,
  filterTerms,
  submittedTerms,
  defaultParams,
  tableParams,
  loadedSuccessfully,
  loadError,
  visible,
  current,
  typeLabel,
  normalizeProtocolType,
  getProtocolTypeTone,
  getProtocolPackageDisplay,
  getProtocolVersionDisplay,
  loadPage,
  handleRequestError,
  retryLoad,
  refresh,
  handleFilterChange,
  clearAllFilters,
  handleAdd,
  saveChange,
  copyId,
  getActions,
} = useProtocolList()
</script>

<style scoped lang="less" src="./protocolList.less"></style>
