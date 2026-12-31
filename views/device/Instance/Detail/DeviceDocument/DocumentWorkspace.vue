<template>
  <section :aria-label="$t('DeviceDocuments.tab')" class="document-workspace">
    <div class="document-workspace__toolbar"
      :class="{ 'document-workspace__toolbar--search': view === 'browse' && searchAvailable }">
      <ConditionFilter
        v-if="view === 'list'"
        v-model="filterTerms"
        class="document-workspace__filter"
        :fields="filterFields"
        :common-fields="['name', 'documentType']"
        :placeholder="$t('DeviceDocuments.filterPlaceholder')"
        @change="submitFilter"
      />
      <a-input-search
        v-else-if="searchAvailable"
        v-model:value="searchText"
        allow-clear
        class="document-workspace__filter"
        :class="'document-workspace__content-filter'"
        :placeholder="$t('DeviceDocuments.contentSearch')"
        :aria-label="$t('DeviceDocuments.contentSearch')"
        @search="value => searchContent(value)"
        @change="event => { if (!event.target.value) clearSearch() }"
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
      <template v-if="view === 'browse'">
        <a-skeleton v-if="searchLoading" active :title="false" :paragraph="{ rows: 3 }" />
        <a-alert v-else-if="searchFailed" show-icon type="error" :message="$t('DeviceDocuments.contentSearchFailed')">
          <template #action><a-button size="small" @click="searchContent(keyword)">{{ $t('DeviceAlarm.workspace.retry') }}</a-button></template>
        </a-alert>
        <CloudEmpty v-else-if="!searchAvailable || !keyword" type="compact" :description="$t('DeviceDocuments.contentSearchHint')" />
        <CloudEmpty v-else-if="!searchResults.length" type="compact" :description="$t('DeviceDocuments.noContentResults')" />
        <ul v-else class="document-content-results">
          <li v-for="item in searchResults" :key="item.knowledge.id">
            <a-button v-if="KnowledgePreview" type="link" @click="previewId = item.knowledge.id">{{ item.knowledge.name || item.knowledge.id }}</a-button>
            <strong v-else>{{ item.knowledge.name || item.knowledge.id }}</strong>
            <p v-if="item.snippet">{{ item.snippet }}</p>
          </li>
        </ul>
      </template>
      <CloudEmpty
        v-else-if="!documents.length && !limited"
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
            <j-permission-button v-if="!readOnly && !record.inherited && canImportKnowledge(record)" size="small" class="shell-compact-action" type="default"
              :has-permission="canUpdate" :loading="knowledgeBusy === record.id" @click="importKnowledge(record)">
              {{ $t('DeviceDocuments.importKnowledge') }}
            </j-permission-button>
            <j-permission-button v-if="!readOnly && !record.inherited && canRetryKnowledge(record)" size="small" class="shell-compact-action" type="default"
              :has-permission="canUpdate" :loading="knowledgeBusy === record.id" @click="retryKnowledge(record)">
              {{ $t('DeviceDocuments.retryKnowledge') }}
            </j-permission-button>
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
    <component v-if="KnowledgePreview && view === 'browse'" :is="KnowledgePreview" v-model="previewId" />
    <SaveModal v-if="editorOpen" :data="editing" :document-types="typeOptions" :saving="saving" @close="closeEditor" @save="submit" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@jetlinks-web-core/store'
import { onlyMessage } from '@jetlinks-web-core/utils'
import ConditionFilter, { type ConditionFilterField } from '@jetlinks-web-core/components/ConditionFilter'
import type { DeviceDocument, DocumentDraft, DocumentTarget } from '@device-manager-ui/api/deviceDocuments'
import SaveModal from './SaveModal.vue'
import DocumentFileActions from './DocumentFileActions.vue'
import DocumentKnowledgeStatus from './DocumentKnowledgeStatus.vue'
import { useDeviceDocumentSearch } from './useDeviceDocumentSearch'
import { documentFileId, documentFileUrl, documentName, documentSourceKey, documentTypeKey, documentTypes, knowledgeStatusValue, useDeviceDocuments } from './useDeviceDocuments'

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
  filterTerms, submitFilter, tableParams, queryListPage, load, save, remove, importToKnowledge, retryKnowledge: retryKnowledgeDocument,
} = useDeviceDocuments(toRef(props, 'target'))

const view = ref<'list' | 'browse'>('list')
const { available: searchAvailable, text: searchText, keyword, results: searchResults,
  loading: searchLoading, failed: searchFailed, previewId,
  Preview: KnowledgePreview, run: searchContent, clear: clearSearch } = useDeviceDocumentSearch(toRef(props, 'target'))
watch(view, next => { if (next === 'list') clearSearch() })
const views = computed(() => [
  { value: 'list', label: $t('DeviceDocuments.list') },
  { value: 'browse', label: $t('DeviceDocuments.browse') },
])
const typeOptions = computed(() => Object.entries(documentTypes).map(([value, key]) => ({ value, label: $t(key) })))
const filterFields = computed<ConditionFilterField[]>(() => [
  { title: $t('DeviceDocument.index.000001-4'), dataIndex: 'name', search: { type: 'string', termTypeOptions: ['like', 'eq'] } },
  { title: $t('DeviceDocument.index.000001-5'), dataIndex: 'documentType', search: { type: 'select', termTypeOptions: ['eq', 'in'], options: typeOptions.value } },
])
const hasKnowledgeStatus = (row: DeviceDocument) => Boolean(row.knowledgeStatus || row.knowledgeResourceId)
const canImportKnowledge = (row: DeviceDocument) => !row.knowledgeResourceId && (!knowledgeStatusValue(row) || knowledgeStatusValue(row) === 'not_imported')
const canRetryKnowledge = (row: DeviceDocument) => knowledgeStatusValue(row) === 'failed'
const knowledgeBusy = ref('')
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
async function importKnowledge(row: DeviceDocument) {
  if (!canUpdate.value || row.inherited || !canImportKnowledge(row) || knowledgeBusy.value) return
  knowledgeBusy.value = row.id
  try { await importToKnowledge(row); onlyMessage($t('DeviceDocuments.knowledgeImported')) }
  catch { onlyMessage($t('DeviceDocuments.knowledgeImportFailed'), 'error') }
  finally { knowledgeBusy.value = '' }
}
async function retryKnowledge(row: DeviceDocument) {
  if (!canUpdate.value || row.inherited || !canRetryKnowledge(row) || knowledgeBusy.value) return
  knowledgeBusy.value = row.id
  try { await retryKnowledgeDocument(row); onlyMessage($t('DeviceDocuments.knowledgeRetried')) }
  catch { onlyMessage($t('DeviceDocuments.knowledgeRetryFailed'), 'error') }
  finally { knowledgeBusy.value = '' }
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

.document-workspace__toolbar--search {
  flex-wrap: nowrap;
}

.document-workspace__content-filter {
  width: auto;
  height: 2rem;
  align-self: center;
}

.document-workspace__content-filter :deep(.ant-input-group) {
  height: 100%;
}

.document-workspace__content-filter :deep(.ant-input-search-button) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  color: var(--shell-btn-icon-ink);
  background: transparent;
  border: 0;
  border-radius: var(--r-pill, 999px);
  line-height: 1;
}

.document-workspace__actions {
  flex: 0 0 auto;
  justify-content: flex-end;
  margin-inline-start: auto;
  white-space: nowrap;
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

.document-content-results { list-style: none; padding: 0; margin: 0; }
.document-content-results li { padding-block: var(--space-2); border-bottom: 1px solid var(--line); }
.document-content-results :deep(.ant-btn-link) { padding-inline: 0; height: auto; white-space: normal; text-align: start; }
.document-content-results p { margin: var(--space-1) 0 0; overflow-wrap: anywhere; }
@media (max-width: 48rem) {
  .document-workspace__toolbar--search {
    flex-wrap: wrap;
  }

  .document-workspace__toolbar--search .document-workspace__content-filter {
    flex-basis: 100%;
    order: 2;
  }
}
</style>
