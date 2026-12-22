<template>
  <DefineActions>
    <div class="mm-point-actions" @click.stop>
      <a-tooltip :title="t('ModbusMapping.ui.copy')"><a-button type="text" size="small" :aria-label="t('ModbusMapping.ui.copy')" @click="$emit('copy')"><AIcon type="CopyOutlined" /></a-button></a-tooltip>
      <a-popconfirm :title="t('ModbusMapping.ui.deleteConfirm')" :ok-text="t('ModbusMapping.ui.delete')" :cancel-text="t('ModbusMapping.ui.cancel')" @confirm="$emit('remove')"><a-button type="text" size="small" danger :aria-label="t('ModbusMapping.ui.delete')"><AIcon type="DeleteOutlined" /></a-button></a-popconfirm>
    </div>
  </DefineActions>
  <InlineEditSurface ref="surface" :open="active" :label="t('ModbusMapping.workspace.pointConfig')" :options="{ placement: 'cover' }">
    <template #display="{ contentId }">
      <article class="mm-point-card" role="listitem" :aria-label="name" @click="model.editCell(record, 'property')">
        <header class="mm-point-heading">
          <button ref="trigger" type="button" class="mm-point-select" :aria-label="t('ModbusMapping.workspace.configure') + ' ' + name" :aria-expanded="active" :aria-controls="contentId">
            <AIcon type="ApartmentOutlined" class="mm-point-icon" aria-hidden="true" />
            <span class="mm-point-identity"><strong :title="name">{{ name }}</strong><small>{{ record.property || t('ModbusMapping.workspace.propertyHint') }}</small></span>
            <AIcon type="SettingOutlined" class="mm-point-setting" aria-hidden="true" />
          </button>
          <Actions />
        </header>
        <div class="mm-point-summary">
          <span :class="{ 'is-empty': !record.registerStr }"><AIcon type="EnvironmentOutlined" aria-hidden="true" />{{ record.registerStr || t('ModbusMapping.workspace.noAddress') }}</span>
          <span :class="{ 'is-empty': !record.codec }"><AIcon type="CodeOutlined" aria-hidden="true" />{{ record.codec ? model.shortCodecLabel(record.codec) : t('ModbusMapping.workspace.noCodec') }}</span>
          <span v-if="record.layout && model.getLayoutState(record.registerStr) === 'configurable'"><AIcon type="SwapOutlined" aria-hidden="true" />{{ model.layoutShortLabel(record.layout) }}</span>
        </div>
        <div class="mm-point-reading">
          <span v-if="record.readable !== false"><AIcon type="EyeOutlined" aria-hidden="true" />{{ t('ModbusMapping.ui.readable') }}</span>
          <span v-if="record.writable !== false" :class="{ 'has-conflict': meta?.conflictWrite }"><AIcon type="EditOutlined" aria-hidden="true" />{{ t('ModbusMapping.ui.writable') }}</span>
          <span v-if="model.isPropertyNotInThingModel(record.property)" class="has-conflict"><AIcon type="ExclamationCircleOutlined" aria-hidden="true" />{{ t('ModbusMapping.ui.undefinedProperty') }}</span>
        </div>
      </article>
    </template>
    <section v-if="opened" class="mm-point-editor" :aria-label="name">
      <header class="mm-point-heading">
        <div class="mm-point-select">
          <AIcon type="ApartmentOutlined" class="mm-point-icon" aria-hidden="true" />
          <div class="mm-point-identity"><MappingCell :model="model" :record="record" field="property" /><a-tooltip :title="undefinedProperty ? t('ModbusMapping.ui.undefinedProperty') : meta?.description"><small :class="{ 'has-conflict': undefinedProperty }"><AIcon v-if="undefinedProperty" type="ExclamationCircleOutlined" :aria-label="t('ModbusMapping.ui.undefinedProperty')" />{{ record.property || t('ModbusMapping.workspace.propertyHint') }}</small></a-tooltip></div>
          <a-button type="text" size="small" :aria-label="t('ModbusMapping.workspace.done')" :title="t('ModbusMapping.workspace.done')" @click="model.closeCell"><AIcon type="UpOutlined" /></a-button>
        </div>
        <Actions />
      </header>
      <div class="mm-config-row">
        <span class="mm-config-label">{{ t('ModbusMapping.field.registerAddress') }}<span ref="helpTrigger"><a-popover v-model:open="helpOpen" trigger="click" placement="bottomLeft"><template #content><div class="mm-address-help" @keydown.esc.stop.prevent="closeHelp"><AddressGuide /></div></template><button type="button" class="mm-address-help-trigger" :aria-label="t('ModbusMapping.ui.addressExamples')" :aria-expanded="helpOpen" @keydown.esc.stop.prevent="closeHelp"><AIcon type="QuestionCircleOutlined" aria-hidden="true" /></button></a-popover></span></span><MappingCell :model="model" :record="record" field="register" />
        <a-tooltip v-if="hint"><template #title><RegisterHint :hint="hint" /></template><small class="mm-register-hint"><span>{{ hint.zoneName }} · {{ hint.fcCode }}</span><span>{{ t('ModbusMapping.ui.addressOffset', { offset: hint.modbusAddr }) }} · {{ hint.count }} {{ t(hint.addressing === 'bit' ? 'ModbusMapping.ui.bitsSuffix' : 'ModbusMapping.ui.wordsSuffix', hint.count) }}</span></small></a-tooltip>
        <small v-else class="mm-register-hint" :class="{ 'has-conflict': record.registerStr }"><span>{{ record.registerStr ? t('ModbusMapping.ui.invalidAddress') : t('ModbusMapping.ui.addressSingle') }}</span><span>{{ t('ModbusMapping.ui.addressPlaceholder') }}</span></small>
      </div>
      <a-tooltip v-if="model.isHoldingWordBitSlice(record.registerStr)" :title="t('ModbusMapping.ui.maskHint')">
        <a-checkbox :checked="record.useMaskWrite" @update:checked="model.updateField(record, { field: 'useMaskWrite', value: $event })">
          {{ t('ModbusMapping.ui.maskWrite') }}
        </a-checkbox>
      </a-tooltip>
      <div class="mm-config-row mm-access-row">
        <span class="mm-config-label">{{ t('ModbusMapping.ui.access') }}</span>
        <div class="mm-point-access">
          <a-tooltip :title="meta?.conflictRead ? t('ModbusMapping.ui.readUnsupported') : undefined">
            <a-checkbox :checked="record.readable" @update:checked="model.updateField(record, { field: 'readable', value: $event })">
              {{ t('ModbusMapping.ui.readable') }}
            </a-checkbox>
          </a-tooltip>
          <a-tooltip :title="meta?.conflictWrite ? t('ModbusMapping.ui.writeUnsupported') : undefined">
            <a-checkbox
              :checked="record.writable"
              :class="{ 'has-conflict': meta?.conflictWrite }"
              @update:checked="model.updateField(record, { field: 'writable', value: $event })"
            >
              {{ t('ModbusMapping.ui.writable') }}
            </a-checkbox>
          </a-tooltip>
        </div>
      </div>
      <div class="mm-codec-fields">
        <div class="mm-codec-field">
          <a-tooltip :title="model.getCodecFilterHint(record.registerStr)">
            <span class="mm-codec-label"><AIcon type="CodeOutlined" aria-hidden="true" />{{ t('ModbusMapping.workspace.dataType') }}</span>
          </a-tooltip>
          <MappingCell :model="model" :record="record" field="codec" />
        </div>
        <div class="mm-codec-field">
          <span class="mm-codec-label"><AIcon type="SwapOutlined" aria-hidden="true" />{{ t('ModbusMapping.workspace.byteOrder') }}</span>
          <Editable
            v-if="layoutOptions.length"
            mode="form"
            :value="record.layout"
            type="select"
            :component-props="{ options: layoutOptions, 'aria-label': t('ModbusMapping.workspace.byteOrder') }"
            @update:value="model.updateField(record, { field: 'layout', value: String($event) })"
          />
          <small v-else class="mm-layout-reason">{{ t('ModbusMapping.layout.state.' + model.getLayoutState(record.registerStr)) }}</small>
        </div>
        <div v-if="record.codec && model.isNumericCodec(record.codec) && model.doParseRegisterStr(record.registerStr)" class="mm-numeric-fields">
          <div class="mm-codec-field">
            <a-tooltip :title="t('ModbusMapping.ui.scaleHint')"><span class="mm-codec-label">{{ t('ModbusMapping.ui.scale') }}</span></a-tooltip>
            <Editable
              mode="form"
              :value="record.scaleFactor"
              type="number"
              :component-props="{ precision: 15, stringMode: true, formatter: formatFactor, step: 1e-12, placeholder: '1', 'aria-label': t('ModbusMapping.ui.scaleFactor') }"
              @update:value="updateNumber('scaleFactor', $event)"
            />
          </div>
          <div class="mm-codec-field">
            <a-tooltip :title="t('ModbusMapping.ui.decimalHint')"><span class="mm-codec-label">{{ t('ModbusMapping.ui.decimals') }}</span></a-tooltip>
            <Editable
              mode="form"
              :value="record.scale"
              type="number"
              :component-props="{ min: -1, precision: 0, placeholder: '-1', 'aria-label': t('ModbusMapping.ui.decimalPlaces') }"
              @update:value="updateNumber('scale', $event)"
            />
          </div>
        </div>
      </div>
      <footer class="mm-point-editor-footer">{{ t('ModbusMapping.workspace.draftHint') }}</footer>
    </section>
  </InlineEditSurface>
</template>
<script setup lang="ts">
// 卡片拥有展开和帮助浮层，点位及其编码共用页面草稿。复制和删除由列表定位行，字段修改交给编辑会话。
// 面板首次展开后才存在，等待 DOM 就绪再登记焦点，避免切行时旧卡片抢走当前锚点。
import { computed, nextTick, ref, watch } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { InlineEditSurface, useEditorPopover } from '@jetlinks-web-core/components/InlineEditSurface'
import type { ModbusMappingView } from '../useModbusMapping'
import type { ModbusSimpleMapping } from '../types'
import MappingCell from './MappingCell.vue'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import RegisterHint from './RegisterHint.vue'
import AddressGuide from './AddressGuide.vue'
const props = defineProps<{ model: ModbusMappingView; record: Readonly<ModbusSimpleMapping> }>()
defineEmits<{ copy: []; remove: [] }>()
const { t } = useI18n()
const layoutOptions = computed(() => props.model.getLayoutOptions(props.record.registerStr).map(option => ({
  value: option.value, label: props.model.layoutShortLabel(option.value), description: option.desc,
})))
const formatFactor = (value: string | number | undefined, info: { userTyping: boolean; input: string }) => info.userTyping ? info.input : value == null || value === '' ? '' : String(Number(value))
// Editable 也支持非数值控件，先在输入边界收窄。缩放因子的 stringMode 保留原始精度到 Hook 再换算。
function updateNumber(field: 'scaleFactor' | 'scale', value: unknown) {
  if (value != null && typeof value !== 'string' && typeof value !== 'number') return
  if (field === 'scaleFactor') props.model.updateField(props.record, { field, value: value ?? null })
  else props.model.updateField(props.record, { field, value: value == null ? null : Number(value) })
}

const [DefineActions, Actions] = createReusableTemplate()
const surface = ref<InstanceType<typeof InlineEditSurface>>(), trigger = ref<HTMLButtonElement>(), opened = ref(false)
const { open: helpOpen, trigger: helpTrigger, close: closeHelp } = useEditorPopover()
const active = computed(() => props.model.editingCell?.record === props.record)
const name = computed(() => props.model.getPropNameById(props.record.property) || props.record.property || t('ModbusMapping.workspace.noProperty'))
const meta = computed(() => props.model.getPropertyUiMeta(props.record))
const hint = computed(() => props.model.getRegisterHintData(props.record.registerStr))
const undefinedProperty = computed(() => props.model.isPropertyNotInThingModel(props.record.property))
watch(active, async value => {
  if (!value) { helpOpen.value = false; return }
  opened.value = true
  await nextTick()
  if (active.value) props.model.bindCell(props.record, surface.value?.element, trigger.value)
}, { immediate: true, flush: 'post' })
</script>
<style scoped lang="less">
.mm-point-card, .mm-point-editor { --mm-config-columns: minmax(5.5rem, .8fr) minmax(0, 1.7fr); min-width: 0; padding: var(--space-3); font-size: var(--fs-14); color: var(--jet-theme-text); }
.mm-point-card { border: 1px solid var(--line); border-radius: var(--r-2); background: var(--jet-theme-bg-container); cursor: pointer; }
.mm-point-card:hover { border-color: var(--jet-theme-primary); }
.mm-point-heading { display: flex; align-items: center; gap: var(--space-1); min-width: 0; }
.mm-point-select { display: grid; grid-template-columns: 16px minmax(0, 1fr) 24px; align-items: center; gap: var(--space-2); flex: 1; min-width: 0; width: 100%; padding: 0; border: 0; background: transparent; color: inherit; text-align: start; font: inherit; cursor: pointer; }
.mm-point-select:focus-visible { outline: 2px solid var(--jet-theme-primary); outline-offset: 2px; }
.mm-point-icon { color: var(--jet-theme-primary); font-size: var(--fs-16); }
.mm-point-setting { color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
.mm-point-identity { min-width: 0; font-weight: 500; }
.mm-point-identity strong { display: block; height: 32px; line-height: 32px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.mm-point-identity small { display: block; height: 18px; line-height: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-12); font-weight: 400; color: var(--jet-theme-text-secondary); }
.mm-point-identity small .anticon { margin-inline-end: var(--space-1); }
.mm-point-identity small.has-conflict { color: var(--jet-theme-warning); }
.mm-point-actions { display: flex; flex: none; color: var(--jet-theme-text-secondary); }
.mm-point-actions :deep(.ant-btn:not(.ant-btn-dangerous)) { color: inherit; }
.mm-point-summary, .mm-point-reading { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-3); margin-top: var(--space-2); font-size: var(--fs-12); }
.mm-point-summary > span, .mm-point-reading > span { display: inline-flex; align-items: center; gap: var(--space-1); min-width: 0; overflow-wrap: anywhere; }
.mm-point-summary .anticon, .mm-point-reading, .is-empty { color: var(--jet-theme-text-secondary); }
.has-conflict { color: var(--jet-theme-warning); }
.mm-config-row { display: grid; grid-template-columns: var(--mm-config-columns); align-items: center; column-gap: var(--space-2); min-height: 36px; margin-top: var(--space-2); }
.mm-config-label { display: flex; align-items: center; gap: var(--space-1); color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
.mm-register-hint { display: grid; grid-column: 2; padding-inline: 6px; min-height: 36px; line-height: 18px; color: var(--jet-theme-text-secondary); font-size: var(--fs-12); overflow-wrap: anywhere; }
.mm-register-hint.has-conflict { color: var(--jet-theme-warning); }
.mm-address-help-trigger { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 28px; padding: 0; border: 0; background: transparent; color: var(--jet-theme-text-secondary); font-size: var(--fs-14); cursor: pointer; }
.mm-address-help-trigger:hover { color: var(--jet-theme-primary); }
.mm-address-help-trigger:focus-visible { outline: 2px solid var(--jet-theme-primary); outline-offset: 1px; }
.mm-address-help { width: min(430px, calc(100vw - 64px)); max-height: 60vh; overflow: auto; }
.mm-point-access { display: flex; flex-wrap: wrap; gap: var(--space-1); padding-inline: 6px; }
.mm-point-access :deep(.ant-checkbox-wrapper) { margin: 0; font-size: var(--fs-12); }
.mm-point-editor-footer { margin-top: var(--space-3); padding-top: var(--space-2); border-top: 1px solid var(--line); color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
@media (hover: hover) { .mm-point-card .mm-point-actions { opacity: 0; } .mm-point-card:is(:hover, :focus-within) .mm-point-actions { opacity: 1; } }
.mm-codec-fields { display: grid; gap: var(--space-2); margin-top: var(--space-2); }
.mm-codec-field { display: grid; grid-template-columns: var(--mm-config-columns); align-items: center; gap: var(--space-2); min-width: 0; min-height: 32px; }
.mm-codec-label { display: inline-flex; align-items: center; gap: var(--space-1); color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
.mm-layout-reason { padding-inline: 6px; color: var(--jet-theme-text-secondary); font-size: var(--fs-12); line-height: 1.6; overflow-wrap: anywhere; }
.mm-numeric-fields { display: grid; gap: var(--space-2); }
</style>
