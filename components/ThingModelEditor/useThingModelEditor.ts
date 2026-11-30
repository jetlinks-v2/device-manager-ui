import { computed, nextTick, provide, ref, shallowRef, toRaw, watch, type Ref } from 'vue'
import { useElementSize, useFullscreen } from '@vueuse/core'
import { cloneDeep, isEqual } from 'lodash-es'
import Schema from 'async-validator'
import type { ThingModelFocus } from './types'
import { MODEL_TYPE_DRAFTS } from './types'
import { collectValidateRules, handlePureRecord } from '../Metadata/utils'
import { useFormContext } from '../Metadata/context'
import {
  FULL_SCREEN,
  TABLE_DATA_SOURCE,
  TABLE_ERROR,
  TABLE_GROUP_OPTIONS,
  TABLE_OPEN_GROUP,
  TABLE_WRAPPER,
} from '../Metadata/consts'
import { getMetadataItemByType } from '../Metadata/defaults'
import {
  assignModelGroup,
  canEditModelItem,
  collectModelGroups,
  flattenModelGroups,
  serializeModelItems,
} from './model'
import type {
  ThingModelColumn,
  ThingModelContext,
  ThingModelGroup,
  ThingModelItem,
  ThingModelValidationIssue,
} from './types'

interface EditorSource {
  dataSource: ThingModelItem[]
  columns: ThingModelColumn[]
  context: ThingModelContext
}
interface EditorEvents {
  update: (value: ThingModelItem[]) => void
  change: () => void
}

export function useThingModelEditor(props: EditorSource, emit: EditorEvents) {
  const root = ref<HTMLElement>()
  const { width } = useElementSize(root)
  const { isFullscreen, toggle } = useFullscreen(root)
  const groups = ref<ThingModelGroup[]>([])
  const active = ref('')
  const activeFocus = ref<ThingModelFocus>('name'), editRequest = ref(0)
  const expanded = ref<string[]>([])
  const visited = ref(new Set<string>())
  const errors = ref<Record<string, string>>({})
  const incoming = shallowRef<ThingModelItem[]>()
  const baseline = shallowRef<ThingModelItem[]>([])
  const acknowledgements = new WeakSet<object>()
  const validators = new Map<string, () => Promise<unknown>>()
  let typeDrafts=new WeakMap<object,Map<string,Record<string,unknown>>>()
  let keys = new WeakMap<object, string>(),
    sequence = 0,
    resetting = false,
    scope = ''
  const keyFor = (item: ThingModelItem) => {
    const raw = toRaw(item)
    if (!keys.has(raw)) keys.set(raw, `${scope}-metadata-${++sequence}`)
    return keys.get(raw)!
  }
  const rows = computed(() => flattenModelGroups(groups.value))
  const clean = () => rows.value.map((item) => handlePureRecord(cloneDeep(item)))
  const normalized = (value: ThingModelItem[]) =>
    flattenModelGroups(collectModelGroups(cloneDeep(value), props.context)).map((item) =>
      handlePureRecord({ ...item, expands: item.expands || {} })
    )
  const dirty = computed(() => !isEqual(clean(), baseline.value))
  const canEdit = (item: ThingModelItem) => canEditModelItem(item, props.context)
  const grouped = computed(() => props.context.kind === 'properties' && groups.value.some((group) => !group.implicit))
  const sortable = computed(() => rows.value.some(canEdit))

  function reset(value: ThingModelItem[]) {
    resetting = true
    keys = new WeakMap()
    typeDrafts=new WeakMap()
    validators.clear()
    sequence = 0
    const items = cloneDeep(value).map((item) => ({ ...item, expands: item.expands || {} }))
    groups.value = collectModelGroups(items, props.context)
    if (
      props.context.kind === 'properties' &&
      props.context.canAdd &&
      groups.value.some((group) => !group.implicit) &&
      !groups.value.some((group) => group.implicit)
    )
      groups.value.push({ id: '', name: '', messages: {}, implicit: true, inherited: false, items: [] })
    baseline.value = clean()
    active.value = ''
    visited.value = new Set()
    expanded.value = groups.value.map((group) => group.id)
    errors.value = {}
    incoming.value = undefined
    void nextTick(() => {
      resetting = false
    })
  }
  watch(
    () => [`${props.context.target}:${props.context.scope}:${props.context.kind}`, props.dataSource] as const,
    ([nextScope, value]) => {
      if (nextScope !== scope) {
        scope = nextScope
        reset(value)
        return
      }
      if (acknowledgements.has(toRaw(value))) return
      if (isEqual(normalized(value), clean())) {
        baseline.value = normalized(value)
        return
      }
      if (dirty.value) {
        incoming.value = cloneDeep(value)
        return
      }
      reset(value)
    },
    { immediate: true, deep: true }
  )
  watch(
    rows,
    () => {
      if (resetting) return
      const value = clean()
      acknowledgements.add(value)
      emit.update(value)
      emit.change()
    },
    { deep: true }
  )
  watch(
    () => props.context.readonly,
    (value) => {
      if (value) active.value = ''
    }
  )

  function open(item: ThingModelItem, focus: ThingModelFocus = 'name') {
    const key = keyFor(item)
    active.value = key
    activeFocus.value = focus
    editRequest.value++
    visited.value.add(key)
    const group = groups.value.find((group) => group.items.includes(item))
    if (group && !expanded.value.includes(group.id)) expanded.value.push(group.id)
    void nextTick(() => {
      if (active.value !== key) return
      Array.from(root.value?.querySelectorAll<HTMLElement>('[data-model-key]') || [])
        .find((element) => element.dataset.modelKey === key)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }
  function close() {
    active.value = ''
  }
  function openNew(item: ThingModelItem) {
    // A toolbar click finishes outside the newly mounted row; open after that click is dismissed.
    const view = root.value?.ownerDocument.defaultView
    if (view)
      view.requestAnimationFrame(() => {
        if (rows.value.some((row) => toRaw(row) === toRaw(item))) open(item)
      })
    else open(item)
  }
  function add(groupId = '') {
    if (props.context.readonly || !props.context.canAdd) return
    let group = groups.value.find((group) => group.id === groupId)
    if (!group) {
      groups.value.push({ id: '', name: '', messages: {}, implicit: true, inherited: false, items: [] })
      group = groups.value[groups.value.length - 1]
    }
    const item = getMetadataItemByType(props.context.kind)
    if (props.context.kind === 'properties' && !group.implicit) assignModelGroup(item, group)
    group.items.push(item)
    const inserted = group.items[group.items.length - 1]
    openNew(inserted)
    return inserted
  }
  function remove(item: ThingModelItem) {
    if (!canEdit(item)) return
    const key = keyFor(item)
    for (const group of groups.value) group.items = group.items.filter((row) => row !== item)
    validators.delete(key)
    visited.value.delete(key)
    if (active.value === key) close()
  }
  function copy(item: ThingModelItem) {
    if (props.context.readonly || !props.context.canAdd) return
    const group = groups.value.find((group) => group.items.includes(item))
    if (!group) return
    const next = cloneDeep(item)
    delete next.id
    delete next.expands?.isProduct
    const index = group.items.indexOf(item) + 1
    group.items.splice(index, 0, next)
    openNew(group.items[index])
  }
  function star(item: ThingModelItem) {
    if (!canEdit(item) || props.context.kind !== 'properties') return
    item.expands = { ...item.expands, isKeyMetric: !item.expands?.isKeyMetric }
  }
  function syncGroups() {
    if (props.context.kind !== 'properties') return
    for (const group of groups.value)
      for (const item of group.items) {
        if (!canEdit(item)) continue
        if (String(item.expands?.groupId || '') !== group.id) assignModelGroup(item, group)
      }
  }
  function addGroup(name: string) {
    if (props.context.readonly || !props.context.canAdd || props.context.kind !== 'properties') return
    groups.value.push({
      id: `group_${Date.now().toString(36)}_${++sequence}`,
      name,
      messages: {},
      implicit: false,
      inherited: false,
      items: [],
    })
    expanded.value = groups.value.map((group) => group.id)
  }
  function renameGroup(group: ThingModelGroup, value: string, messages: Record<string, Record<string, string>>) {
    if (
      props.context.readonly ||
      group.inherited ||
      group.implicit ||
      !(group.items.length ? group.items.every(canEdit) : props.context.canAdd)
    )
      return
    group.name = value
    group.messages = messages
    for (const item of group.items) assignModelGroup(item, group)
  }
  function removeGroup(group: ThingModelGroup) {
    if (props.context.readonly || group.inherited || group.implicit || !group.items.every(canEdit)) return
    for (const item of [...group.items]) remove(item)
    groups.value = groups.value.filter((value) => value !== group)
  }
  function moveByKeyboard(item: ThingModelItem, event: KeyboardEvent) {
    if (!canEdit(item) || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
    const group = groups.value.find((group) => group.items.includes(item))
    if (!group) return
    event.preventDefault()
    const direction = event.key.endsWith('Up') || event.key.endsWith('Left') ? -1 : 1
    if (['ArrowUp', 'ArrowDown'].includes(event.key)) {
      const from = group.items.indexOf(item),
        to = from + direction
      if (to < 0 || to >= group.items.length) return
      group.items.splice(from, 1)
      group.items.splice(to, 0, item)
    } else {
      const next = groups.value[groups.value.indexOf(group) + direction]
      if (!next) return
      group.items.splice(group.items.indexOf(item), 1)
      next.items.push(item)
      assignModelGroup(item, next)
    }
  }
  function register(key: string, validate: () => Promise<unknown>) {
    validators.set(key, validate)
    return () => validators.delete(key)
  }
  const rules = computed(() =>
    collectValidateRules(
      props.columns.map((column) => ({
        ...column,
        form: column.form
          ? {
              ...column.form,
              rules: [
                ...(column.form.required
                  ? [{ required: true, message: String(column.title || column.dataIndex) }]
                  : []),
                ...(column.form.rules || []),
              ],
              watch: [],
            }
          : undefined,
      }))
    )
  )
  const validateItem = (value: Record<string, unknown>, index = 0) => {
    const options = { firstFields: true, index }
    return new Schema(rules.value).validate(value, options)
  }
  async function validate() {
    errors.value = {}
    if (incoming.value) return false
    const issues: ThingModelValidationIssue[] = []
    for (const [key, check] of validators) {
      try {
        await check()
      } catch {
        const index = rows.value.findIndex((item) => keyFor(item) === key)
        if (index >= 0) issues.push({ index, field: 'valueType', message: '' })
      }
    }
    await Promise.all(
      rows.value.map(async (item, index) => {
        try {
          await validateItem(item, index)
        } catch (cause) {
          const result = cause as { errors?: { field: string; message: string }[] }
          for (const error of result.errors || []) issues.push({ index, field: error.field, message: error.message })
        }
      })
    )
    if (issues.length) {
      issues.sort((a, b) => a.index - b.index)
      for (const issue of issues) errors.value[`${issue.index}-${issue.field}`] = issue.message
      const first = rows.value[issues[0].index]
      if (first) open(first)
      return false
    }
    return serializeModelItems(rows.value)
  }
  function accept(value?: ThingModelItem[]) {
    baseline.value = value ? normalized(value) : clean()
    incoming.value = undefined
  }
  function publish() {
    const value = clean()
    acknowledgements.add(value)
    emit.update(value)
  }
  function discard() {
    reset(incoming.value || baseline.value)
    publish()
  }
  function replace(value: ThingModelItem[]) {
    const saved = baseline.value
    reset(value)
    baseline.value = saved
    publish()
  }
  function addFieldError(key: string, message: string) {
    errors.value = { ...errors.value, [key]: message }
  }
  function removeFieldError(key: string) {
    const next = { ...errors.value }
    delete next[key]
    errors.value = next
  }
  useFormContext({
    dataSource: rows,
    rules,
    validateItem: (value: Record<string, unknown>, index: number) =>
      validateItem(value, index).catch((cause) => Promise.reject(cause.errors || [])),
    addField() {},
    addFieldError,
    removeFieldError,
  })
  provide(TABLE_ERROR, errors)
  provide(TABLE_WRAPPER, root)
  provide(FULL_SCREEN, isFullscreen)
  provide('metadataSource', rows)
  provide(MODEL_TYPE_DRAFTS,(item:ThingModelItem)=>{const key=toRaw(item);let drafts=typeDrafts.get(key);if(!drafts){drafts=new Map();typeDrafts.set(key,drafts)}return drafts})
  provide('metadata-unit',computed(()=>props.context.unitOptions||[]))
  provide(TABLE_DATA_SOURCE, rows)
  provide(TABLE_OPEN_GROUP, grouped)
  provide(
    TABLE_GROUP_OPTIONS,
    computed(() =>
      groups.value.filter((group) => !group.implicit).map((group) => ({ value: group.id, label: group.name }))
    )
  )
  return {
    root,
    width,
    groups,
    rows,
    active,
    activeFocus,
    editRequest,
    expanded,
    visited,
    errors,
    incoming,
    dirty,
    grouped,
    sortable,
    isFullscreen,
    toggle,
    keyFor,
    canEdit,
    open,
    close,
    add,
    remove,
    copy,
    star,
    syncGroups,
    addGroup,
    renameGroup,
    removeGroup,
    moveByKeyboard,
    register,
    validate,
    accept,
    discard,
    replace,
  }
}
