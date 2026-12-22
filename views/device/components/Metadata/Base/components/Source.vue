<template>
  <a-alert v-if="error" :message="error" type="error" show-icon />
  <div class="metadata-source" :class="{'inline-edit-surface':inline}">
    <a-select
      v-if="!hideSelect"
      ref="select"
      v-model:value="myValue"
      :bordered="!inline"
      :open="open"
      :placeholder="$t('components.Source.418270-0')"
      style="flex: 1 1 0;min-width: 0"
      :options="PropertySource"
      :dropdownStyle="{
              zIndex: 1071
            }"
      :getPopupContainer="(node) => tableWrapperRef || node"
      :disabled="disabled"
      @change="onChange"
      @dropdownVisibleChange="emit('dropdownVisibleChange',$event)"
    >
    </a-select>
    <PopoverModal
      v-if="myValue != 'manual' && !showReset && (!inline || myValue==='rule')"
      v-model:visible="modalVisible"
      :bodyStyle="{
                width: '450px',
                height: myValue === 'rule' ? '300px' : '92px',
            }"
      placement="bottomRight"
      @ok="confirm"
    >
      <template #content>
        <j-scrollbar v-if="myValue">
          <div style="padding: 0 10px">
            <VirtualRule
              v-if="modalVisible"
              :source="myValue"
              :value="record"
              :isProduct="isProduct"
              :dataSource="dataSource"
              ref="virtualRuleRef"
            />
          </div>
        </j-scrollbar>
      </template>
      <a-button type="default" size="small" class="shell-compact-action" :aria-label="$t('components.Source.418270-1')" :disabled="disabled || !myValue">
        <template #icon>
          <AIcon type="EditOutlined" :class="{'table-form-required-aicon': !value.type?.length}"/>
        </template>
      </a-button>
    </PopoverModal>
    <a-dropdown
      v-if="myValue === 'rule' && target === 'device' && showReset"
      placement="bottom"
      trigger="click"
      :getPopupContainer="(node) => tableWrapperRef || node"
    >
      <a-button type="default" size="small" class="shell-compact-action" :aria-label="$t('ThingModelEditor.more')">
        <template #icon>
          <AIcon type="MoreOutlined" />
        </template>
      </a-button>
      <template #overlay>
        <a-menu>
          <a-menu-item>
            <PopoverModal
              v-model:visible="modalVisible"
              :bodyStyle="{
                                width: '450px',
                                height: myValue === 'rule' ? '300px' : '80px',
                            }"
              placement="bottomRight"
              @ok="confirm"
            >
              <template #content>
                <j-scrollbar v-if="myValue">
                  <div style="padding: 0 10px">
                    <VirtualRule
                      :source="myValue"
                      :value="record"
                      :isProduct="isProduct"
                      :dataSource="dataSource"
                      ref="virtualRuleRef"
                    />
                  </div>
                </j-scrollbar>
              </template>
              <a-button style="padding: 4px 8px" type="link">
                {{ $t('components.Source.418270-1') }}
              </a-button>
            </PopoverModal>
          </a-menu-item>
          <a-menu-divider/>
          <a-menu-item>
            <div style="display: flex;">
              <a-button style="padding: 4px 8px" type="link" :loading="resetting" :disabled="disabled" @click="resetRules">
                {{ $t('components.Source.418270-2') }}
              </a-button>
              <a-tooltip>
                <template #title>{{ $t('components.Source.418270-3') }}</template>
                <AIcon type="QuestionCircleOutlined" style="margin-top: 10px;"/>
              </a-tooltip>
            </div>
          </a-menu-item>
        </a-menu>
      </template>
    </a-dropdown>
  </div>
</template>

<script setup lang="ts">
import VirtualRule from './VirtualRule/index.vue'
import { PopoverModal } from '../../../../../../components/Metadata'
import { useMetadataSource, type MetadataSourceValue } from './useMetadataSource'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import type { PropType } from 'vue'
defineOptions({ name: 'MetadataSource' })
const props = defineProps({
  inline: { type: Boolean, default: false },
  hideSelect: { type: Boolean, default: false },
  open: { type: Boolean, default: undefined },
  value: { type: Object as PropType<MetadataSourceValue>, default: () => ({}) },
  noEdit: { type: Array, default: () => [] },
  target: { type: String, default: undefined },
  productNoEdit: { type: Array, default: () => [] },
  record: { type: Object as PropType<MetadataItem>, default: () => ({}) },
  disabled: { type: Boolean, default: false },
  isProduct: { type: Boolean, default: false },
})
const emit = defineEmits<{
  'update:value': [value: MetadataSourceValue]
  dropdownVisibleChange: [open: boolean]
}>()
const { $t, tableWrapperRef, select, dataSource, PropertySource, myValue, modalVisible, virtualRuleRef,
  showReset, resetting, error, onChange, confirm, resetRules } = useMetadataSource(props, emit)
defineExpose({ focus: () => select.value?.focus() })
</script>

<style scoped>
.metadata-source {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
</style>
