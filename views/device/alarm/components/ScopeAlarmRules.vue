<template>
  <a-input-search v-model:value="keyword" allow-clear :placeholder="t('DeviceAlarm.form.name')" @search="load(1)" />
  <a-alert v-if="failed" show-icon type="error" :message="t('DeviceAlarm.workspace.listError')">
    <template #action><a-button size="small" @click="load(page)">{{ t('DeviceAlarm.workspace.retry') }}</a-button></template>
  </a-alert>
  <div class="scope-rules">
    <a-spin :spinning="loading">
      <CloudEmpty v-if="!rows.length && !loading && !failed" :description="t('DeviceAlarm.empty')" />
      <article v-for="{ row, editable } in items" :key="row.id" :class="{ active: selected === row.id }">
        <button type="button" :aria-pressed="selected === row.id" @click="emit('select', row.id)">
          <strong>{{ row.name }}</strong>
          <span>{{ levels.find(item => item.value === row.level)?.label }} · {{ t(enabled(row) ? 'DeviceAlarm.metric.enabled' : 'DeviceAlarm.metric.disabled') }}</span>
        </button>
        <div class="controls">
          <a-button v-if="editable" type="link" size="small" :disabled="!!pending || loading" @click="edit(row)">{{ t('DeviceAlarm.action.edit') }}</a-button>
          <span v-else>{{ t('DeviceAlarm.scope.readonly') }}</span>
          <a-switch v-if="row.detailReadable && editable" size="small" :checked="enabled(row)" :aria-label="row.name"
            :loading="pending === row.id" :disabled="!!pending || loading" @change="toggle(row)" />
        </div>
      </article>
    </a-spin>
  </div>
  <a-pagination v-if="total > 10" simple :current="page" :page-size="10" :total="total" @change="index => load(index)" />
  <a-button block type="primary" @click="edit()">{{ t('DeviceAlarm.scope.create') }}</a-button>
  <ScopeAlarmEditor v-if="draft" :initial="draft" :levels="levels" @close="draft = undefined" @saved="saved" />
</template>

<script setup lang="ts">
import { ref, computed, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import ScopeAlarmEditor from './ScopeAlarmEditor.vue'
import { editScopeAlarm, enabled, newScopeAlarm, scopeRules, toggleRule, type Rule, type Form } from '../scopeAlarm'

const props = defineProps<{ levels: { label: string; value: number }[]; selected?: string }>()
const emit = defineEmits<{ select: [id?: string] }>()
const { t } = useI18n()
const keyword = ref('')
const page = ref(1)
const total = ref(0)
const rows = ref<Rule[]>([])
const items = computed(() => rows.value.map(row => ({ row, editable: !!editScopeAlarm(row) })))
const loading = ref(false)
const failed = ref(false)
const pending = ref('')
const draft = ref<Form>()
let sequence = 0
async function load(index: number, prefer = props.selected) {
  const current = ++sequence
  loading.value = true
  failed.value = false
  try {
    const result = await scopeRules(index - 1, keyword.value)
    if (current !== sequence) return
    page.value = index
    rows.value = result.data
    total.value = result.total
    emit('select', result.data.some(row => row.id === prefer) ? prefer : result.data[0]?.id)
  } catch {
    if (current === sequence) { failed.value = true; rows.value = []; total.value = 0; emit('select') }
  } finally { if (current === sequence) loading.value = false }
}
function edit(row?: Rule) {
  draft.value = row ? editScopeAlarm(row) : newScopeAlarm(props.levels[0]?.value)
}
function saved(row: Rule) {
  draft.value = undefined
  message.success(t('DeviceAlarm.scope.saved'))
  keyword.value = ''
  void load(1, row.id)
}
async function toggle(row: Rule) {
  if (pending.value) return
  pending.value = row.id
  try { await toggleRule(row); row.state = enabled(row) ? 'disabled' : 'enabled' }
  catch { await load(page.value) }
  finally { pending.value = '' }
}
onBeforeUnmount(() => { sequence++ })
void load(1)
</script>

<style scoped>
.scope-rules { overflow: auto; min-height: 0; flex: 1; }
article { padding: var(--space-3); border: 1px solid var(--jet-theme-border-color); border-radius: var(--r-3); margin-bottom: var(--space-2); }
article.active { border-color: var(--jet-theme-primary); background: var(--jet-theme-primary-soft); }
article button[aria-pressed] { display: grid; gap: var(--space-1); width: 100%; padding: 0; text-align: left; border: 0; background: transparent; cursor: pointer; overflow-wrap: anywhere; }
span { color: var(--jet-theme-text-secondary); }
.controls { display: flex; align-items: center; justify-content: space-between; margin-top: var(--space-2); }
</style>
