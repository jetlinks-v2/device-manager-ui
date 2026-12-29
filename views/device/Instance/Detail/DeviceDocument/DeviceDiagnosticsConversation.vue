<template>
  <component :is="conversationComponent" agent-id="" client-type="" :agent-name="$t('DeviceDiagnostics.title')"
    :local-conversation="conversation" :show-conversation-panel="showSearch" :placeholder="$t('DeviceDiagnostics.placeholder')">
    <template #header-extra><slot name="close" /></template>
    <template #conversation-toolbar>
      <div class="diagnostic-toolbar">
        <div class="diagnostic-subject" :title="subject.title">
          <strong>{{ subject.title }}</strong>
          <span v-if="summary">{{ summary }}</span>
        </div>
        <a-space :size="4" wrap>
          <a-button size="small" class="shell-compact-action" type="default" :aria-pressed="showSearch" @click="showSearch = !showSearch">
            <template #icon><AIcon :type="showSearch ? 'LeftOutlined' : 'SearchOutlined'" /></template>
            {{ $t(showSearch ? 'DeviceDiagnostics.conversation' : 'DeviceDocuments.textSearch') }}
          </a-button>
          <a-button size="small" class="shell-compact-action" type="default" @click="openDocuments">
            <template #icon><AIcon type="FileTextOutlined" /></template>{{ $t('DeviceDiagnostics.deviceDocuments') }}
          </a-button>
        </a-space>
      </div>
    </template>
    <template #conversation-panel>
      <div class="diagnostic-search">
        <a-input-search v-model:value="query" allow-clear :maxlength="120" :placeholder="$t('DeviceDiagnostics.searchGuide')"
          @search="submitSearch" @change="event => { if (!event.target.value) keyword = '' }" />
        <p v-if="!keyword || !hits.length" class="diagnostic-search__hint">
          {{ $t(keyword ? 'DeviceDiagnostics.noGuideResults' : 'DeviceDiagnostics.guideSearchHint') }}
        </p>
        <article v-for="hit in hits" :key="hit.topic" class="diagnostic-search__result">
          <strong>{{ hit.section }}</strong>
          <p>{{ hit.excerpt }}</p>
        </article>
      </div>
    </template>
    <template #composer-before>
      <div v-if="!conversation.waiting && (quickQuestions.length || subject !== snapshot)" class="diagnostic-questions">
        <a-button v-if="subject !== snapshot" size="small" shape="round" @click="selectOutput()">
          {{ $t('DeviceDiagnostics.originalOutput') }}
        </a-button>
        <a-button v-for="item in quickQuestions" :key="item.id" size="small" shape="round" :title="item.label" @click="selectOutput(item.id)">
          {{ item.label }}
        </a-button>
      </div>
    </template>
  </component>
</template>

<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { buildIotDeviceDetailPath, currentDeviceDocumentsTab, resolveIotProjectId } from '../../../list/hooks/useIotDeviceRouting'
import { searchDiagnosticGuide, type DiagnosticSnapshot } from './deviceDiagnostics'
import { useDeviceDiagnostics } from './useDeviceDiagnostics'

const props = defineProps<{ snapshot: DiagnosticSnapshot; conversationComponent: Component }>()
const emit = defineEmits<{ close: [] }>()
const { t: $t } = useI18n()
const route = useRoute(), router = useRouter()
const { conversation, subject, quickQuestions, selectOutput } = useDeviceDiagnostics(props.snapshot, $t)
const showSearch = ref(false)
const query = ref(''), keyword = ref('')
const hits = computed(() => searchDiagnosticGuide(keyword.value, $t))
const summary = computed(() => {
  const item = subject.value
  return [item.deviceName, item.kind === 'metric' ? item.value || $t('DeviceDiagnostics.noReading') : item.detail,
    item.time ? dayjs(item.time).format('YYYY-MM-DD HH:mm:ss') : ''].filter(Boolean).join(' · ')
})

function submitSearch(value: string) { keyword.value = value.trim() }
function openDocuments() {
  emit('close')
  const tab = currentDeviceDocumentsTab(route, props.snapshot.deviceId)
  if (tab) void router.replace({ query: { ...route.query, tab } })
  else void router.push(buildIotDeviceDetailPath(resolveIotProjectId(route), props.snapshot.deviceId, { tab: 'documents' }, route))
}
</script>

<style scoped>
.diagnostic-toolbar { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:var(--space-2,8px); padding:var(--space-2,8px) 0; border-block:1px solid var(--line); }
.diagnostic-subject { display:grid; gap:2px; min-width:0; flex:1 1 12rem; }
.diagnostic-subject strong,.diagnostic-subject span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.diagnostic-subject span,.diagnostic-search__hint { color:var(--jet-theme-text-secondary); }
.diagnostic-search { overflow:auto; min-height:0; }
.diagnostic-search__hint { margin-block:var(--space-4,16px); }
.diagnostic-search__result { padding-block:var(--space-3,12px); border-bottom:1px solid var(--line); }
.diagnostic-search__result p { margin:var(--space-1,4px) 0 0; line-height:1.6; }
.diagnostic-questions { display:flex; flex-wrap:wrap; gap:var(--space-2,8px); }
.diagnostic-questions :deep(.ant-btn) { max-width:100%; overflow:hidden; text-overflow:ellipsis; }
</style>
