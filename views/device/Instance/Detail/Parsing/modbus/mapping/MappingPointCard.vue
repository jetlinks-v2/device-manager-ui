<template>
  <DefineActions>
    <div class="mm-point-actions" @click.stop>
      <a-tooltip :title="t('ModbusMapping.ui.copy')">
        <a-button type="text" size="small" class="mm-icon-btn" :aria-label="t('ModbusMapping.ui.copy')" @click="$emit('copy')">
          <AIcon type="CopyOutlined" />
        </a-button>
      </a-tooltip>
      <a-popconfirm :title="t('ModbusMapping.ui.deleteConfirm')" :ok-text="t('ModbusMapping.ui.delete')" :cancel-text="t('ModbusMapping.ui.cancel')" @confirm="$emit('remove')">
        <a-button type="text" size="small" class="mm-icon-btn mm-icon-btn--danger" :aria-label="t('ModbusMapping.ui.delete')">
          <AIcon type="DeleteOutlined" />
        </a-button>
      </a-popconfirm>
    </div>
  </DefineActions>
  <InlineEditSurface ref="surface" :open="active" :label="t('ModbusMapping.workspace.pointConfig')" layer-class="mm-point-surface" :options="{ placement: 'cover' }">
    <template #display="{ contentId }">
      <article class="mm-point-card" role="listitem" :aria-label="name" @click="model.editCell(record, 'property')">
        <header class="mm-point-heading">
          <button ref="trigger" type="button" class="mm-point-select" :aria-label="t('ModbusMapping.workspace.configure') + ' ' + name" :aria-expanded="active" :aria-controls="contentId">
            <span class="mm-point-badge" aria-hidden="true">
              <AIcon type="ApartmentOutlined" class="mm-point-icon" />
            </span>
            <span class="mm-point-identity">
              <strong :title="name">{{ name }}</strong>
              <small :class="{ 'is-mono': !!record.property, 'has-conflict': undefinedProperty }">{{ record.property || t('ModbusMapping.workspace.propertyHint') }}</small>
            </span>
          </button>
          <div class="mm-point-card-tools">
            <Actions />
            <span class="mm-point-setting" aria-hidden="true">
              <AIcon type="SettingOutlined" />
            </span>
          </div>
        </header>
        <div class="mm-point-summary">
          <span class="mm-meta-chip" :class="{ 'is-empty': !record.registerStr, 'is-mono': !!record.registerStr }">
            <AIcon type="EnvironmentOutlined" aria-hidden="true" />
            {{ record.registerStr || t('ModbusMapping.workspace.noAddress') }}
          </span>
          <span class="mm-meta-chip" :class="{ 'is-empty': !record.codec }">
            <AIcon type="CodeOutlined" aria-hidden="true" />
            {{ record.codec ? model.shortCodecLabel(record.codec) : t('ModbusMapping.workspace.noCodec') }}
          </span>
          <span v-if="record.layout && model.getLayoutState(record.registerStr) === 'configurable'" class="mm-meta-chip">
            <AIcon type="SwapOutlined" aria-hidden="true" />
            {{ model.layoutShortLabel(record.layout) }}
          </span>
        </div>
        <div class="mm-point-reading">
          <span v-if="record.readable !== false" class="mm-access-tag">
            <AIcon type="EyeOutlined" aria-hidden="true" />
            {{ t('ModbusMapping.ui.readable') }}
          </span>
          <span v-if="record.writable !== false" class="mm-access-tag" :class="{ 'has-conflict': meta?.conflictWrite }">
            <AIcon type="EditOutlined" aria-hidden="true" />
            {{ t('ModbusMapping.ui.writable') }}
          </span>
          <span v-if="undefinedProperty" class="mm-access-tag has-conflict">
            <AIcon type="ExclamationCircleOutlined" aria-hidden="true" />
            {{ t('ModbusMapping.ui.undefinedProperty') }}
          </span>
        </div>
      </article>
    </template>
    <section v-if="opened" class="mm-point-editor" :aria-label="name">
      <header class="mm-point-editor__header">
        <span class="mm-point-badge" aria-hidden="true">
          <AIcon type="ApartmentOutlined" class="mm-point-icon" />
        </span>
        <div class="mm-point-editor__identity">
          <div class="mm-point-editor__property">
            <MappingCell :model="model" :record="record" field="property" />
          </div>
          <a-tooltip :title="undefinedProperty ? t('ModbusMapping.ui.undefinedProperty') : meta?.description">
            <small class="mm-point-editor__sub" :class="{ 'is-mono': !!record.property, 'has-conflict': undefinedProperty }">
              <AIcon v-if="undefinedProperty" type="ExclamationCircleOutlined" :aria-label="t('ModbusMapping.ui.undefinedProperty')" />
              {{ record.property || t('ModbusMapping.workspace.propertyHint') }}
            </small>
          </a-tooltip>
        </div>
        <div class="mm-point-editor__tools">
          <Actions />
          <a-tooltip :title="t('ModbusMapping.workspace.done')">
            <a-button type="text" size="small" class="mm-icon-btn mm-icon-btn--collapse" :aria-label="t('ModbusMapping.workspace.done')" @click="model.closeCell">
              <AIcon type="UpOutlined" />
            </a-button>
          </a-tooltip>
        </div>
      </header>

      <div class="mm-point-editor__body">
        <div class="mm-config-row mm-register-row">
          <span class="mm-config-label">
            <span>{{ t('ModbusMapping.field.registerAddress') }}</span>
            <span ref="helpTrigger" class="mm-address-help-anchor">
              <a-popover v-model:open="helpOpen" trigger="click" placement="bottomLeft">
                <template #content>
                  <div class="mm-address-help" @keydown.esc.stop.prevent="closeHelp">
                    <AddressGuide />
                  </div>
                </template>
                <button type="button" class="mm-address-help-trigger" :aria-label="t('ModbusMapping.ui.addressExamples')" :aria-expanded="helpOpen" @keydown.esc.stop.prevent="closeHelp">
                  <AIcon type="QuestionCircleOutlined" aria-hidden="true" />
                </button>
              </a-popover>
            </span>
          </span>
          <div class="mm-config-control mm-register-control">
            <MappingCell :model="model" :record="record" field="register" />
            <a-popover v-if="hint" placement="bottomLeft" overlay-class-name="mm-register-hint-popover">
              <template #content><RegisterHint :hint="hint" /></template>
              <div class="mm-register-hint mm-register-hint--parsed">
                <span class="mm-register-hint__zone">{{ hint.zoneName }} · {{ hint.fcCode }}</span>
                <span class="mm-register-hint__meta">{{ t('ModbusMapping.ui.addressOffset', { offset: hint.modbusAddr }) }} · {{ hint.count }} {{ t(hint.addressing === 'bit' ? 'ModbusMapping.ui.bitsSuffix' : 'ModbusMapping.ui.wordsSuffix', hint.count) }}</span>
              </div>
            </a-popover>
            <small v-else-if="record.registerStr" class="mm-register-hint has-conflict">
              <AIcon type="ExclamationCircleOutlined" aria-hidden="true" />
              <span>{{ t('ModbusMapping.ui.invalidAddress') }}</span>
            </small>
            <small v-else class="mm-register-hint">
              <span>{{ t('ModbusMapping.ui.addressSingle') }}</span>
            </small>
            <a-tooltip v-if="model.isHoldingWordBitSlice(record.registerStr)" :title="t('ModbusMapping.ui.maskHint')">
              <a-checkbox class="mm-mask-checkbox" :checked="record.useMaskWrite" @update:checked="model.updateField(record, { field: 'useMaskWrite', value: $event })">
                {{ t('ModbusMapping.ui.maskWrite') }}
              </a-checkbox>
            </a-tooltip>
          </div>
        </div>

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

        <div class="mm-config-row">
          <a-tooltip :title="model.getCodecFilterHint(record.registerStr)">
            <span class="mm-config-label">{{ t('ModbusMapping.workspace.dataType') }}</span>
          </a-tooltip>
          <div class="mm-config-control">
            <MappingCell :model="model" :record="record" field="codec" />
          </div>
        </div>

        <div class="mm-config-row">
          <span class="mm-config-label">{{ t('ModbusMapping.workspace.byteOrder') }}</span>
          <div class="mm-config-control">
            <Editable
              v-if="layoutOptions.length"
              mode="form"
              class="mm-editor-editable"
              :value="record.layout"
              type="select"
              :component-props="{ options: layoutOptions, 'aria-label': t('ModbusMapping.workspace.byteOrder') }"
              @update:value="model.updateField(record, { field: 'layout', value: String($event) })"
            />
            <span v-else class="mm-layout-reason">{{ t('ModbusMapping.layout.state.' + model.getLayoutState(record.registerStr)) }}</span>
          </div>
        </div>

        <template v-if="record.codec && model.isNumericCodec(record.codec) && model.doParseRegisterStr(record.registerStr)">
          <div class="mm-config-row">
            <a-tooltip :title="t('ModbusMapping.ui.scaleHint')">
              <span class="mm-config-label">{{ t('ModbusMapping.ui.scale') }}</span>
            </a-tooltip>
            <div class="mm-config-control">
              <Editable
                mode="form"
                class="mm-editor-editable"
                :value="record.scaleFactor"
                type="number"
                :component-props="{ precision: 15, stringMode: true, formatter: formatFactor, step: 1e-12, placeholder: '1', 'aria-label': t('ModbusMapping.ui.scaleFactor') }"
                @update:value="updateNumber('scaleFactor', $event)"
              />
            </div>
          </div>
          <div class="mm-config-row">
            <a-tooltip :title="t('ModbusMapping.ui.decimalHint')">
              <span class="mm-config-label">{{ t('ModbusMapping.ui.decimals') }}</span>
            </a-tooltip>
            <div class="mm-config-control">
              <Editable
                mode="form"
                class="mm-editor-editable"
                :value="record.scale"
                type="number"
                :component-props="{ min: -1, precision: 0, placeholder: '-1', 'aria-label': t('ModbusMapping.ui.decimalPlaces') }"
                @update:value="updateNumber('scale', $event)"
              />
            </div>
          </div>
        </template>
      </div>

      <footer class="mm-point-editor-footer">
        <span>{{ t('ModbusMapping.workspace.draftHint') }}</span>
      </footer>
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
<style scoped lang="less" src="./MappingPointCard.less" />
