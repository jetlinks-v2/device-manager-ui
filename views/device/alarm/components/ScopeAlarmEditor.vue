<template>
  <a-modal centered :open="true" :width="790" :body-style="{ maxHeight: '72vh', overflowY: 'auto' }" :title="t(form.id ? 'DeviceAlarm.action.edit' : 'DeviceAlarm.scope.create')"
    :mask-closable="false" :closable="!busy" :keyboard="!busy" @cancel="close">
    <a-form layout="vertical" :disabled="busy" class="scope-editor">
      <div class="pair">
        <a-form-item required :label="t('DeviceAlarm.form.name')">
          <a-input v-model:value="form.name" :maxlength="64" />
        </a-form-item>
        <a-form-item required :label="t('DeviceAlarm.editor.level')">
          <a-select v-model:value="form.level" :options="levels" />
        </a-form-item>
      </div>
      <a-form-item required :label="text('range')">
        <div class="pair">
          <a-select v-model:value="type" :options="types" />
          <IotAlarmTargetSelect :key="type" :placeholder="text('add')" :request="loadOptions" @change="addRoot" />
        </div>
        <div class="tags" v-if="form.roots.length">
          <a-tag v-for="(root, i) in form.roots" :key="key(root)" :closable="!busy" @close.prevent="form.roots.splice(i, 1)">
            {{ text(root.objectType) }} · {{ label(root) }}
          </a-tag>
        </div>
      </a-form-item>
      <details v-if="single" :open="!!form.sourceId">
        <summary>{{ text('external') }}</summary>
        <IotAlarmTargetSelect v-model="form.sourceId" :request="q => scopeOptions('device', q)" :selected-option="sourceOption"
          :placeholder="text('own')" @change="rememberSource" />
      </details>
      <a-form-item required :label="t('DeviceAlarm.form.property')">
        <a-select :value="selectedKey" show-search option-filter-prop="label" @change="chooseProperty"
          :loading="loading" :options="options" :placeholder="text('common')" :disabled="loading || !options.length" />
        <a-alert v-if="!loading && form.roots.length && !options.length" show-icon type="warning"
          :message="error ? t('DeviceAlarm.workspace.listError') : text('none')">
          <template #action><a-button size="small" @click="loadProperties">{{ t('DeviceAlarm.workspace.retry') }}</a-button></template>
        </a-alert>
      </a-form-item>
      <div v-if="!form.stateInput" class="pair">
        <a-form-item v-for="field in fields" :key="field" required :label="text(field)">
          <a-input-group compact>
            <a-select class="operator" :value="form[field].operator" :options="comparisons"
              @update:value="op => setOperator(field, op)" />
            <a-input-number class="limit" v-model:value="form[field].value" :addon-after="unit || undefined" />
          </a-input-group>
        </a-form-item>
      </div>
      <a-alert v-if="overlap" type="error" show-icon :message="text('overlap')" />
      <ScopeAlarmConditions ref="conditions" v-model="form.conditions" :roots="form.roots"
        :properties="form.sourceId ? undefined : properties" :disabled="busy" />
      <a-form-item :label="text('target')">
        <a-radio-group v-model:value="form.targetMode">
          <a-radio v-for="mode in modes" :key="mode" :value="mode" :disabled="mode !== 'self' && !single">{{ text(mode) }}</a-radio>
        </a-radio-group>
        <div v-if="form.targetMode === 'fixed'" class="pair extra">
          <a-select v-model:value="form.targetType" :options="targets" @change="form.targetId = undefined" />
          <IotAlarmTargetSelect :key="form.targetType" v-model="form.targetId" :selected-option="targetOption"
            :request="q => scopeOptions(form.targetType, q)" :placeholder="text('pickTarget')" @change="rememberTarget" />
        </div>
        <div v-if="!single" class="hint">{{ text('singleTarget') }}</div>
      </a-form-item>
      <ScopeAlarmProcesses ref="processes" v-model="form.actions" :target-type="alarmTargetType(form)"
        :reading="reading" :disabled="busy" />
      <a-alert v-if="valid && !form.conditions.length" type="info" show-icon :message="summary" />
      <div class="trial">
        <a-radio-group v-if="form.stateInput" v-model:value="stateSample" :options="states" />
        <a-input-number v-else v-model:value="numberSample" :addon-after="unit || undefined" :placeholder="text('sample')" />
        <IotAlarmTargetSelect v-if="needsDevice" v-model="sampleDevice" class="trial-device"
          :request="q => scopeOptions('device', q)" :placeholder="text('sampleDevice')" />
        <a-button :loading="pending === 'test'" :disabled="!valid || busy || (needsDevice && !sampleDevice)" @click="submit('test')">{{ text(sample == null ? 'check' : 'simulate') }}</a-button>
        <span v-if="result" role="status">{{ text(result) }}</span>
      </div>
    </a-form>
    <template #footer>
      <a-button :disabled="busy" @click="close">{{ t('DeviceAlarm.action.cancel') }}</a-button>
      <a-button type="primary" :loading="pending === 'save'" :disabled="!valid || busy" @click="submit('save')">
        {{ form.id ? t('DeviceAlarm.action.save') : text('saveDisabled') }}
      </a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IotAlarmTargetSelect, { type IotAlarmTargetSelectOption as Option, type IotAlarmTargetSelectQuery as Query } from './IotAlarmTargetSelect.vue'
import { integerSource, type Reading } from '@jetlinks-web-core/components/ProcessEditor/model'
import ScopeAlarmConditions from './ScopeAlarmConditions.vue'
import ScopeAlarmProcesses from './ScopeAlarmProcesses.vue'
import { rootTypes, alarmTargetType, singleDevice, operators, complements, thresholdOverlap, scopeOptions, commonProperties, propertyKey, saveRule, simulate, validate,
  type Form, type Operator, type Property, type Root, type RootType, type Rule } from '../scopeAlarm'

const props = defineProps<{ initial: Form; levels: { label: string; value: number }[] }>()
const emit = defineEmits<{ close: []; saved: [row: Rule] }>()
const { t } = useI18n()
const text = (id: string) => t('DeviceAlarm.scope.' + id)
const form = reactive(props.initial)
const conditions = ref<InstanceType<typeof ScopeAlarmConditions>>()
const processes = ref<InstanceType<typeof ScopeAlarmProcesses>>()
const sampleDevice = ref<string>()
const type = ref<RootType>('product')
const fields = ['trigger', 'recovery'] as const
const modes = ['self', 'fixed', 'resolved'] as const
const types = computed(() => rootTypes.map(value => ({ value, label: text(value) })))
const targets = computed(() => types.value.filter(item => ['space','device'].includes(item.value)))
const comparisons = computed(() => Object.entries(operators).map(([value, symbol]) => ({
  value, label: symbol + ' ' + t('DeviceAlarm.condition.label.' + (value === 'ge' ? 'gte' : value === 'le' ? 'lte' : value)),
})))
const names = reactive(new Map<string, string>())
const key = (root: Root) => JSON.stringify([root.objectType, root.objectId])
const label = (root: Root) => names.get(key(root)) || root.objectId
const selected = (objectType: RootType, objectId?: string) => objectId ? { value: objectId, label: label({ objectType, objectId }) } : undefined
const targetOption = computed(() => selected(form.targetType, form.targetId))
const sourceOption = computed(() => selected('device', form.sourceId))
const loadOptions = (q: Query) => scopeOptions(type.value, q)
const rememberTarget = (id?: string, option?: Option) => remember(form.targetType, id, option)
const rememberSource = (id?: string, option?: Option) => remember('device', id, option)
function remember(objectType: RootType, objectId?: string, option?: Option) {
  if (objectId && option) names.set(key({ objectType, objectId }), option.label)
}
function addRoot(id?: string, option?: Option) {
  if (!id || busy.value) return
  const root = { objectType: type.value, objectId: id }
  remember(type.value, id, option)
  if (!form.roots.some(item => key(item) === key(root))) form.roots.push(root)
}

async function resolveNames() {
  for (const kind of rootTypes) {
    const ids = form.roots.filter(root => root.objectType === kind).map(root => root.objectId)
    if (form.sourceId && kind === 'device') ids.push(form.sourceId)
    if (form.targetId && kind === form.targetType) ids.push(form.targetId)
    for (let i = 0; i < ids.length && !disposed; i += 32) {
      const page = await scopeOptions(kind, { keyword: '', pageIndex: 0, pageSize: 32 }, ids.slice(i, i + 32))
      page.data.forEach(option => remember(kind, option.value, option))
    }
  }
}
const single = computed(() => singleDevice(form.roots))
const properties = ref<Property[]>([])
const loading = ref(false)
const error = ref(false)
const selectedKey = computed(() => propertyKey(form.providerId, form.property))
const property = computed(() => properties.value.find(p => propertyKey(p.providerId, p.id) === selectedKey.value))
function chooseProperty(value?: unknown) {
  const selected = properties.value.find(p => propertyKey(p.providerId, p.id) === value)
  form.providerId = selected?.providerId
  form.property = selected?.id
  form.stateInput = selected?.valueType?.type === 'boolean'
}
const states = computed(() => [
  { value: true, label: property.value?.valueType?.trueText || t('IotDeviceDetail.common.yes') },
  { value: false, label: property.value?.valueType?.falseText || t('IotDeviceDetail.common.no') },
])
const unit = computed(() => property.value?.unit)
const options = computed(() => properties.value.map(p => ({ value: propertyKey(p.providerId, p.id),
  label: [p.name, p.id, p.unit].filter(Boolean).join(' · ') })))
let generation = 0
let disposed = false
async function loadProperties() {
  const current = ++generation
  properties.value = []
  loading.value = false
  error.value = false
  if (!form.roots.length) { chooseProperty(); return }
  loading.value = true
  try {
    const roots = form.sourceId ? [{ objectType: 'device' as const, objectId: form.sourceId }] : form.roots
    const response = await commonProperties(roots)
    if (current !== generation) return
    properties.value = response
    if (!property.value || Boolean(form.stateInput) !== (property.value.valueType?.type === 'boolean')) chooseProperty()
  } catch { if (current === generation) error.value = true }
  finally { if (current === generation) loading.value = false }
}
watch(() => [form.roots.map(key), form.sourceId], () => {
  sampleDevice.value = undefined
  if (!single.value) {
    form.targetMode = 'self'
    form.targetId = undefined
    if (form.sourceId) { form.sourceId = undefined; return }
  }
  void loadProperties()
}, { immediate: true })
onBeforeUnmount(() => { disposed = true; generation++ })
if (form.id) void resolveNames().catch(() => { /* 无名称时保留已授权配置中的对象标识 */ })

function setOperator(field: typeof fields[number], op: unknown) {
  if (typeof op !== 'string' || !Object.keys(operators).includes(op)) return
  const operator = op as Operator
  if (field === 'trigger' && form.recovery.operator === complements[form.trigger.operator]) form.recovery.operator = complements[operator]
  form[field].operator = operator
}
const overlap = computed(() => !form.stateInput && thresholdOverlap(form.trigger, form.recovery))
const reading = computed<Reading | undefined>(() => {
  const field = property.value
  if (!field || form.targetMode !== 'self' || form.sourceId) return
  return { id: form.inputId || 'value', origin: [field.providerId, field.id], name: field.name, path: ['triggerValue'],
    type: form.stateInput ? 'boolean' : 'number', unit: field.valueType?.unit || field.unit,
    ...(integerSource({ type: field.valueType?.type }) && { integer: true }) }
})
const valid = computed(() => !!(conditions.value?.valid && form.name.trim() && form.level != null && form.roots.length && property.value &&
  (form.stateInput || (Number.isFinite(form.trigger.value) && Number.isFinite(form.recovery.value) && !overlap.value)) &&
  (form.targetMode !== 'fixed' || form.targetId)))
const summary = computed(() => t('DeviceAlarm.scope.summary', {
  name: property.value?.name || form.property,
  trigger: form.stateInput ? states.value[0].label : operators[form.trigger.operator] + ' ' + form.trigger.value + (unit.value || ''),
  recovery: form.stateInput ? states.value[1].label : operators[form.recovery.operator] + ' ' + form.recovery.value + (unit.value || ''),
}))
const stateSample = ref<boolean>()
const numberSample = ref<number>()
const sample = computed(() => form.stateInput ? stateSample.value : numberSample.value)
watch(selectedKey, () => { stateSample.value = numberSample.value = undefined })
const result = ref('')
const needsDevice = computed(() => sample.value != null && !!form.conditions.length && !single.value)
const pending = ref<'save' | 'test'>()
const busy = computed(() => !!pending.value)
watch([form, sample, sampleDevice], () => { result.value = '' }, { deep: true })
function close() { if (!busy.value) emit('close') }
async function submit(action: 'save' | 'test') {
  if (!valid.value || busy.value) return
  pending.value = action
  result.value = ''
  try {
    if (!await processes.value?.prepare()) { result.value = 'failed'; return }
    if (action === 'save') emit('saved', await saveRule(form))
    else if (sample.value == null) { await validate(form); result.value = 'valid' }
    else result.value = await simulate(form, sample.value, needsDevice.value ? sampleDevice.value : undefined)
  } catch { result.value = 'failed' }
  finally { pending.value = undefined }
}
</script>

<style scoped>
.scope-editor { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-4); padding-inline-end: var(--space-2); }
.scope-editor :deep(.ant-form-item) { margin-bottom: 0; min-width: 0; }
.trial-device { min-width: 180px; }
.pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-3); }
.tags, .trial { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-2); }
.tags :deep(.ant-tag) { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.operator { width: 45%; }
.limit { width: 55%; }
.hint, details > summary { color: var(--jet-theme-text-secondary); font-size: var(--fs-14); margin-top: var(--space-2); }
details > summary { cursor: pointer; margin: 0 0 var(--space-2); }
.extra { margin-top: var(--space-2); }
@media (max-width: 600px) { .pair { grid-template-columns: minmax(0, 1fr); } }
</style>
