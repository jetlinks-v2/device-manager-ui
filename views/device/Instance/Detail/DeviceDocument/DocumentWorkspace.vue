<template>
  <section :aria-label="$t('DeviceDocuments.tab')" class="document-workspace">
    <div class="document-workspace__toolbar">
      <ConditionFilter
        v-show="view === 'list'"
        v-model="filterTerms"
        class="document-workspace__filter"
        :fields="filterFields"
        :common-fields="['name', 'documentType']"
        :placeholder="$t('DeviceDocuments.filterPlaceholder')"
        @change="submitFilter"
      />
      <div class="document-workspace__actions">
        <a-segmented v-model:value="view" :options="views" :aria-label="$t('DeviceDocuments.tab')" />
        <j-permission-button v-if="!readOnly" type="primary" :has-permission="canUpdate" @click="openEditor()">
          <template #icon><AIcon type="PlusOutlined" /></template>
          {{ $t('DeviceDocument.index.000001-1') }}
        </j-permission-button>
      </div>
    </div>

    <a-skeleton v-if="loading" active :title="false" :paragraph="{ rows: 3 }" />
    <a-alert v-else-if="failed" show-icon type="error" :message="$t('DeviceDocuments.loadFailed')">
      <template #action><a-button size="small" @click="load">{{ $t('DeviceAlarm.workspace.retry') }}</a-button></template>
    </a-alert>
    <template v-else>
      <a-alert v-if="limited" show-icon type="warning" :message="$t('DeviceDocuments.partialList')" />
      <CloudEmpty
        v-if="!documents.length && !limited"
        :heading="$t('DeviceDocuments.empty')"
        :description="canUpdate ? $t('DeviceDocuments.emptyImportHint') : undefined"
        :search="view === 'list' && tableParams.terms.length > 0"
        :search-name="$t('DeviceDocuments.tab')"
      >
        <j-permission-button v-if="!readOnly" type="primary" :has-permission="canUpdate" @click="openEditor()">
          <template #icon><AIcon type="PlusOutlined" /></template>
          {{ $t('DeviceDocument.index.000001-1') }}
        </j-permission-button>
      </CloudEmpty>
      <DocumentBrowseList
        v-else-if="view === 'browse' && documents.length"
        :documents="documents"
        :is-product="target.kind === 'product'"
      />
      <JProTable
        v-else-if="documents.length"
        class="document-workspace__table"
        mode="TABLE"
        row-key="id"
        :columns="columns"
        :request="queryListPage"
        :params="tableParams"
        :alert-show="false"
        :body-style="{ padding: 0 }"
        :scroll="{ x: tableWidth, y: false }"
      >
        <template #name="record">
          <a-tooltip :title="documentName(record)">
            <div class="document-workspace__file">
              <AIcon type="FileTextOutlined" />
              <a v-if="documentFileId(record)" :href="documentFileUrl(record)" class="document-workspace__filename"
                target="_blank" rel="noopener noreferrer">{{ documentName(record) }}</a>
              <span v-else class="document-workspace__filename">{{ documentName(record) }}</span>
            </div>
          </a-tooltip>
        </template>
        <template #documentType="record">{{ $t(documentTypeKey(record.documentType)) }}</template>
        <template #source="record">{{ $t(documentSourceKey(record.inherited)) }}</template>
        <template #knowledge="record">
          <DocumentKnowledgeStatus v-if="hasKnowledgeStatus(record)" :document="record" />
          <span v-else>—</span>
        </template>
        <template #action="record">
          <div class="document-workspace__row-actions">
            <DocumentFileActions :document="record" download-only />
            <j-permission-button
              v-if="!readOnly && !record.inherited"
              size="small"
              class="shell-compact-action"
              type="default"
              :has-permission="canUpdate"
              @click="openEditor(record)"
            >
              {{ $t('DeviceDocument.index.000001-12') }}
            </j-permission-button>
            <j-permission-button
              v-if="!readOnly && !record.inherited"
              size="small"
              class="shell-compact-action"
              type="default"
              danger
              :has-permission="canDelete"
              :loading="deleting === record.id"
              :pop-confirm="{ title: $t('DeviceDocuments.confirmDelete'), onConfirm: () => deleteRow(record) }"
            >
              {{ $t('DeviceDocument.index.000001-13') }}
            </j-permission-button>
          </div>
        </template>
        <template #emptyText>
          <CloudEmpty type="compact" :description="$t('DeviceDocuments.noResults')" />
        </template>
      </JProTable>
    </template>
    <SaveModal v-if="editorOpen" :data="editing" :document-types="typeOptions" :saving="saving" @close="closeEditor" @save="submit" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@jetlinks-web-core/store'
import { onlyMessage } from '@jetlinks-web-core/utils'
import ConditionFilter, { type ConditionFilterField } from '@jetlinks-web-core/components/ConditionFilter'
import type { DeviceDocument, DocumentDraft, DocumentTarget } from '@device-manager-ui/api/deviceDocuments'
import SaveModal from './SaveModal.vue'
import DocumentBrowseList from './DocumentBrowseList.vue'
import DocumentFileActions from './DocumentFileActions.vue'
import DocumentKnowledgeStatus from './DocumentKnowledgeStatus.vue'
import { documentFileId, documentFileUrl, documentName, documentSourceKey, documentTypeKey, documentTypes, knowledgePreviewEnabled, useDeviceDocuments } from './useDeviceDocuments'

// 显式 default: undefined 避免 Vue 3 将未传可选 Boolean prop 强转为 false 而覆盖权限回退。
const props = withDefaults(defineProps<{ target: DocumentTarget; readOnly?: boolean; updatePermission?: boolean; deletePermission?: boolean }>(), {
  updatePermission: undefined,
  deletePermission: undefined,
})
const { t: $t } = useI18n()
const auth = useAuthStore()
const permissions = (action: 'update' | 'delete') => props.target.kind === 'product' ? [`device/Product:${action}`]
  : [`device/Instance:${action}`, `iot-user/device/list:${action}`, `iot-user-device-list:${action}`]
const canUpdate = computed(() => !props.readOnly && (props.updatePermission ?? auth.hasPermission(permissions('update'))))
const canDelete = computed(() => !props.readOnly && (props.deletePermission ?? auth.hasPermission(permissions('delete'))))
const {
  documents, loading, failed, limited,
  filterTerms, submitFilter, tableParams, queryListPage, load, save, remove,
} = useDeviceDocuments(toRef(props, 'target'))

const view = ref<'list' | 'browse'>('list')
const views = computed(() => [
  { value: 'list', label: $t('DeviceDocuments.list') },
  { value: 'browse', label: $t('DeviceDocuments.textSearch') },
])
const typeOptions = computed(() => Object.entries(documentTypes).map(([value, key]) => ({ value, label: $t(key) })))
const filterFields = computed<ConditionFilterField[]>(() => [
  { title: $t('DeviceDocument.index.000001-4'), dataIndex: 'name', search: { type: 'string', termTypeOptions: ['like', 'eq'] } },
  { title: $t('DeviceDocument.index.000001-5'), dataIndex: 'documentType', search: { type: 'select', termTypeOptions: ['eq', 'in'], options: typeOptions.value } },
])
const hasKnowledgeStatus = (row: DeviceDocument) => knowledgePreviewEnabled || Boolean(row.parseState || row.publishState)
const columns = computed(() => [
  { title: $t('DeviceDocument.index.000001-4'), dataIndex: 'name', key: 'name', scopedSlots: true, ellipsis: { showTitle: false } },
  { title: $t('DeviceDocument.index.000001-5'), dataIndex: 'documentType', key: 'documentType', scopedSlots: true, width: 144 },
  ...(props.target.kind === 'instance' ? [
    { title: $t('DeviceDocuments.source'), dataIndex: 'source', key: 'source', scopedSlots: true, width: 144 },
  ] : []),
  ...(documents.value.some(hasKnowledgeStatus) ? [
    { title: $t('DeviceDocuments.knowledgeStatus'), dataIndex: 'knowledge', key: 'knowledge', scopedSlots: true, width: 172 },
  ] : []),
  { title: $t('DeviceDocument.index.000001-9'), dataIndex: 'action', key: 'action', scopedSlots: true, width: !props.readOnly ? 236 : 116 },
])
const tableWidth = computed(() => columns.value.reduce((width, column) => width + (column.width ?? 180), 0))
const editorOpen = ref(false), editing = ref<DeviceDocument>(), saving = ref(false), deleting = ref('')

function openEditor(row?: DeviceDocument) { if (!canUpdate.value) return; editing.value = row; editorOpen.value = true }
function closeEditor() { if (!saving.value) editorOpen.value = false }
async function submit(draft: DocumentDraft) {
  if (!canUpdate.value) return
  saving.value = true
  try {
    await save(draft)
    editorOpen.value = false
    onlyMessage($t('DeviceDocuments.saved'))
  } catch { onlyMessage($t('DeviceDocuments.saveFailed'), 'error') }
  finally { saving.value = false }
}
async function deleteRow(row: DeviceDocument) {
  if (!canDelete.value) return
  deleting.value = row.id
  try { await remove(row); onlyMessage($t('DeviceDocuments.deleted')) }
  catch { onlyMessage($t('DeviceDocuments.deleteFailed'), 'error') }
  finally { deleting.value = '' }
}
</script>

<style scoped>
.document-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
  min-width: 0;
}

.document-workspace__toolbar,
.document-workspace__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.document-workspace__filter {
  flex: 1 1 24rem;
  min-width: 0;
}

.document-workspace__actions {
  justify-content: flex-end;
  margin-inline-start: auto;
}

.document-workspace__table { min-width: 0; }

.document-workspace__table :deep(.ant-table-thead > tr > th) {
  background: var(--jet-theme-bg-layout);
  color: var(--jet-theme-text-secondary);
  font-size: var(--fs-14);
}

.document-workspace__file { display:flex; align-items:center; gap:var(--space-2,8px); min-width:0; }
.document-workspace__file :deep(.anticon) { flex:none; color:var(--jet-theme-text-secondary); }
.document-workspace__filename {
  min-width:0;
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

a.document-workspace__filename { color:var(--jet-theme-primary,#1677ff); font-weight:500; }
a.document-workspace__filename:hover { text-decoration:underline; text-underline-offset:3px; }

.document-workspace__row-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
}

</style>
