<template>
  <DefineEmptyCreate>
    <j-permission-button
      type="primary"
      :has-permission="`${permission}:add`"
      @click="table.openDialog()"
    >
      <template #icon><AIcon type="PlusOutlined" /></template>
      {{ $t('Relationship.index.710824-0') }}
    </j-permission-button>
  </DefineEmptyCreate>

  <FullPage flex transparent-background>
    <div class="relationship-page__toolbar">
      <ResponsiveToolbar>
        <template #search>
          <ConditionFilter :columns="columns" @change="handleSearch" />
        </template>
        <template #actions>
          <EmptyCreateButton />
          <a-tooltip :title="$t('Relationship.refresh')">
            <a-button
              type="text"
              :loading="tableLoading"
              :aria-label="$t('Relationship.refresh')"
              @click="table.refresh()"
            >
              <template #icon><AIcon type="ReloadOutlined" /></template>
            </a-button>
          </a-tooltip>
        </template>
      </ResponsiveToolbar>
    </div>

    <a-alert
      v-if="loadError"
      class="relationship-page__alert"
      type="error"
      show-icon
      :message="$t('Relationship.loadFailed')"
    >
      <template #action>
        <a-button size="small" @click="table.refresh()">
          {{ $t('Relationship.retry') }}
        </a-button>
      </template>
    </a-alert>

    <a-alert v-if="typesError" class="relationship-page__alert" type="error" show-icon :message="$t('Relationship.typesFailed')">
      <template #action>
        <a-button size="small" @click="retryTypes">{{ $t('Relationship.retry') }}</a-button>
      </template>
    </a-alert>

    <div class="relationship-page__results">
      <j-pro-table
        ref="tableRef"
        mode="TABLE"
        row-key="id"
        :columns="columns"
        :request="loadPage"
        :params="queryParams"
        :default-params="defaultParams"
        :scroll="{ x: 960 }"
        :alert-show="false"
        :body-style="{ padding: 0, background: 'transparent' }"
        @request-error="handleRequestError"
      >
        <template #emptyText>
          <div>
            <CloudEmpty
              v-if="loadedSuccessfully && !loadError"
              :search="submittedTerms"
              :search-name="$t('EmptyCreate.names.relationships')"
            >
              <EmptyCreateButton />
            </CloudEmpty>
          </div>
        </template>
        <template #action="slotProps">
          <TableActions>
            <TableActionsItem common>
              <j-permission-button
                type="link"
                :has-permission="`${permission}:update`"
                :tooltip="{ title: $t('Relationship.index.710824-1') }"
                :aria-label="$t('Relationship.index.710824-1')"
                @click="table.openDialog(slotProps)"
              >
                <template #icon><AIcon type="EditOutlined" /></template>
              </j-permission-button>
            </TableActionsItem>
            <TableActionsItem separated>
              <j-permission-button
                type="text"
                danger
                :has-permission="`${permission}:delete`"
                :disabled="Boolean(slotProps.status)"
                :tooltip="slotProps.status ? { title: $t('Relationship.deleteDisabled') } : undefined"
                :pop-confirm="{
                  title: $t('Relationship.index.710824-3'),
                  onConfirm: () => table.clickDel(slotProps),
                }"
              >
                <template #icon><AIcon type="DeleteOutlined" /></template>
                {{ $t('Relationship.index.710824-2') }}
              </j-permission-button>
            </TableActionsItem>
          </TableActions>
        </template>
      </j-pro-table>
    </div>

    <EditDialog
      v-if="dialog.visible"
      v-model:visible="dialog.visible"
      :data="dialog.selectRow"
      :relation-types="relationTypes"
      :be-relation-types="beRelationTypes"
      :types-loading="typesLoading"
      :types-error="typesError"
      @retry-types="retryTypes"
      @refresh="table.refresh"
    />
  </FullPage>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import ResponsiveToolbar from '@jetlinks-web-core/components/ResponsiveToolbar'
import { TableActions, TableActionsItem } from '@jetlinks-web-core/components'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { usePermission } from '@jetlinks-web-core/hooks'
import type { RelationDraft } from './typing'
import { getRelationshipList_api, delRelation_api } from '@device-manager-ui/api/system/relationship'
import EditDialog from './components/EditDialog.vue'
import { useRelationTypes } from './hooks/useRelationTypes'
import type { ConditionFilterChangePayload } from '@jetlinks-web-core/components/ConditionFilter'

defineOptions({ name: 'Relationship' })

const { t: $t } = useI18n()
const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()
const { relationTypes, beRelationTypes, loading: typesLoading, error: typesError, retry: retryTypes } = useRelationTypes()
const permission = 'system/Relationship'
const tableRef = ref<{ reload?: () => void }>()
const defaultParams = { sorts: [{ name: 'createTime', order: 'desc' }] }
const tableLoading = ref(false)
const loadedSuccessfully = ref(false)
const loadError = ref(false)
const queryParams = ref<ConditionFilterChangePayload['filter']>({ terms: [] })
const submittedTerms = computed(() => queryParams.value?.terms)
const { hasPerm: canDelete } = usePermission('system/Relationship:delete')

const columns = computed(() => [
  {
    title: $t('Relationship.index.710824-4'), dataIndex: 'name', key: 'name', ellipsis: true, fixed: 'left' as const, width: 200,
    search: { type: 'string' },
  },
  {
    title: $t('Relationship.index.710824-5'), dataIndex: 'reverseName', key: 'reverseName', ellipsis: true,
    search: { type: 'string' },
  },
  {
    title: $t('Relationship.index.710824-6'), dataIndex: 'objectTypeName', key: 'objectTypeName', ellipsis: true,
    search: { rename: 'objectType', type: 'select', options: relationTypes.value.map(item => ({ label: item.i18nName || item.name, value: item.id })) },
  },
  {
    title: $t('Relationship.index.710824-7'), dataIndex: 'targetTypeName', key: 'targetTypeName', ellipsis: true,
    search: { rename: 'targetType', type: 'select', options: beRelationTypes.value.map(item => ({ label: item.i18nName || item.name, value: item.id })) },
  },
  {
    title: $t('Relationship.index.710824-8'), dataIndex: 'description', key: 'description', ellipsis: true,
    search: { type: 'string' }, columnEmpty: $t('comm.table.empty'),
  },
  {
    title: $t('Relationship.index.710824-9'), dataIndex: 'action', key: 'action', scopedSlots: true, width: 110, fixed: 'right' as const,
  },
])

const handleSearch = ({ filter }: ConditionFilterChangePayload) => {
  queryParams.value = filter
}

const loadPage = async (params: Record<string, unknown>, { signal }: { signal?: AbortSignal } = {}) => {
  loadedSuccessfully.value = false
  tableLoading.value = true
  loadError.value = false
  try {
    const response = await getRelationshipList_api(params)
    if (!response?.success || response.status !== 200) throw new Error($t('Relationship.loadFailed'))
    if (!signal?.aborted) loadedSuccessfully.value = true
    return response
  } finally {
    if (!signal?.aborted) tableLoading.value = false
  }
}

const handleRequestError = () => {
  loadError.value = true
}

const dialog = ref({ visible: false, selectRow: {} as RelationDraft })
const table = {
  openDialog(row: RelationDraft = {}) {
    dialog.value.selectRow = { ...row }
    dialog.value.visible = true
  },
  async clickDel(row: { id: string; status?: boolean }) {
    if (!canDelete.value || row.status) {
      onlyMessage($t(canDelete.value ? 'Relationship.deleteDisabled' : 'SystemActions.noPermission'), 'error')
      return
    }
    try {
      const response = await delRelation_api(row.id)
      if (!response?.success || response.status !== 200) {
        onlyMessage(response?.message || $t('Relationship.deleteFailed'), 'error')
        return
      }
      onlyMessage($t('Relationship.index.710824-10'))
      table.refresh()
    } catch {
      onlyMessage($t('Relationship.deleteFailed'), 'error')
    }
  },
  refresh() {
    tableRef.value?.reload?.()
  },
}
</script>

<style scoped lang="less">
.relationship-page__toolbar {
  flex: none;
  padding: var(--space-4) var(--space-6) var(--space-3);
}

.relationship-page__alert {
  flex: none;
  margin: 0 var(--space-6) var(--space-3);
}

.relationship-page__results {
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  padding: 0 var(--space-6) var(--space-3);
}

@media (max-width: 70rem) {
  .relationship-page__toolbar {
    padding-inline: var(--space-4);
  }

  .relationship-page__alert,
  .relationship-page__results {
    margin-inline: var(--space-4);
    padding-inline: 0;
  }
}
</style>
