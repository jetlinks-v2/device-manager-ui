import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  latestCandidateKey, queryLatestCandidates, resolveLatestSources,
  type LatestCandidate, type LatestFilterValue,
} from '@device-manager-ui/api/deviceLatestData'

export function useLatestConditionEditor(value: Ref<LatestFilterValue | undefined>, rootId: Ref<string>,
  submit: (value: LatestFilterValue) => void) {
  const { t } = useI18n()
  const mode = ref('property:self')
  const keyword = ref('')
  const candidates = ref<LatestCandidate[]>([])
  const selected = ref<LatestCandidate>()
  const operator = ref('gt')
  const includeCompatible = ref(false)
  const comparison = ref<unknown>()
  const textValue = computed({ get: () => Array.isArray(comparison.value) ? comparison.value.join(',') : String(comparison.value ?? ''),
    set: (next: string) => { comparison.value = next } })
  const numberValue = computed({ get: () => typeof comparison.value === 'number' ? comparison.value : undefined,
    set: (next: number | undefined) => { comparison.value = next } })
  const booleanValue = computed({ get: () => typeof comparison.value === 'boolean' ? String(comparison.value) : undefined,
    set: (next: string | undefined) => { comparison.value = next === undefined ? undefined : next === 'true' } })
  const loading = ref(false)
  const error = ref('')
  const cursor = ref<string>()
  let version = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const scopeId = computed(() => value.value?.source.rootId || rootId.value)
  const nullary = computed(() => ['exists', 'missing', 'isnull', 'notnull'].includes(operator.value))
  const numeric = computed(() => ['int', 'long', 'float', 'double', 'number'].includes(selected.value?.valueType.type || ''))
  const operators = computed(() => selected.value?.operators.map(value => ({ value, label: t(`LatestValue.operator.${value}`) })) ?? [])
  const valid = computed(() => selected.value?.enabled && operators.value.some(item => item.value === operator.value)
    && (nullary.value || comparison.value !== undefined && comparison.value !== null && comparison.value !== ''))

  async function load(more = false) {
    const scope = scopeId.value
    if (!scope || more && (!cursor.value || loading.value)) return
    const request = ++version
    loading.value = true; error.value = ''
    const [kind, relation] = mode.value.split(':')
    try {
      const page = await queryLatestCandidates({ rootType: 'product', rootId: scope, kind, relation,
        keyword: keyword.value, cursor: more ? cursor.value : undefined })
      if (request !== version) return
      candidates.value = more ? [...candidates.value, ...page.items] : page.items
      cursor.value = page.nextCursor
    } catch {
      if (request === version) error.value = t('LatestValue.loadFailed')
    } finally {
      if (request === version) loading.value = false
    }
  }

  function search(text: string) {
    keyword.value = text
    // 新关键字立即淘汰旧请求，防抖期间也不能显示旧结果。
    version++; candidates.value = []; cursor.value = undefined; loading.value = false
    clearTimeout(timer)
    timer = setTimeout(() => void load(), 260)
  }

  function choose(key: unknown) {
    selected.value = candidates.value.find(item => latestCandidateKey(item) === key)
    const allowed = selected.value?.operators ?? []
    if (!allowed.includes(operator.value)) operator.value = allowed.includes('gt') ? 'gt' : allowed[0] || 'eq'
    comparison.value = undefined
  }

  function confirm() {
    if (!valid.value || !selected.value) return
    let nextValue = comparison.value
    if (['in', 'nin'].includes(operator.value) && typeof nextValue === 'string') {
      nextValue = nextValue.split(/[,，]/).map(item => item.trim()).filter(Boolean)
    }
    const compatible = selected.value.source.kind === 'metric' && selected.value.source.relation !== 'linked' && includeCompatible.value
    submit({ source: { ...selected.value.source, compatible },
      operator: operator.value, value: nullary.value ? undefined : nextValue,
      label: `${selected.value.name} · ${selected.value.origin}${compatible ? t('LatestValue.compatibleShort') : ''}`, unit: selected.value.valueType.unit })
  }

  watch([scopeId, mode], () => {
    version++; selected.value = undefined; candidates.value = []; cursor.value = undefined
    loading.value = false; error.value = ''; keyword.value = ''
    if (scopeId.value) void load()
  }, { immediate: true, flush: 'sync' })

  watch(value, async current => {
    if (!current?.source) return
    mode.value = `${current.source.kind}:${current.source.relation}`
    operator.value = current.operator; comparison.value = current.value
    includeCompatible.value = !!current.source.compatible
    const request = ++version
    loading.value = true; error.value = ''
    try {
      const [resolved] = await resolveLatestSources([current.source])
      if (request !== version) return
      if (!resolved?.enabled) { error.value = t('LatestValue.unavailable'); return }
      selected.value = resolved
      if (!candidates.value.some(item => latestCandidateKey(item) === latestCandidateKey(resolved))) candidates.value.unshift(resolved)
    } catch {
      if (request === version) error.value = t('LatestValue.unavailable')
    } finally {
      if (request === version) loading.value = false
    }
  }, { immediate: true })

  onScopeDispose(() => { version++; clearTimeout(timer) })
  return { mode, candidates, selected, operator, comparison, loading, error, cursor, scopeId, nullary, numeric,
    operators, valid, load, search, choose, confirm, textValue, numberValue, booleanValue, includeCompatible, candidateKey: latestCandidateKey }
}
