<template>
  <a-popover
    :placement="placement"
    trigger="click"
    :open="visible"
    :overlay-class-name="`${warpClassNames} metadata-table-popover-warp`"
    :overlayStyle="{
      zIndex
    }"
    :getPopupContainer="getPopupContainer"
  >
    <template #content>
      <div v-if="visible" ref="contentRoot" style="max-width:calc(100vw - 48px);overflow:auto">
        <div :style="[bodyStyle, {maxWidth:'100%'}]">
          <slot name="content"/>
        </div>
        <div class="footer">
          <a-space>
            <a-button v-if="showCancel" size="small" @click="cancel">{{ cancelText || $t('Popover.index.047673-0') }}</a-button>
            <a-button v-if="showOk" type="primary" size="small" @click="submit" :loading="confirmLoading">{{ $t('Popover.index.047673-1') }}</a-button>
          </a-space>
        </div>
      </div>
    </template>
    <span @click="() => visibleChange(true)">
      <slot />
    </span>
  </a-popover>
</template>

<script setup lang="ts">
import type { CSSProperties } from 'vue'
import type { PopoverProps } from 'ant-design-vue'
import { useMetadataPopover } from './useMetadataPopover'
defineOptions({ name: 'MetadataPopover' })
const props = withDefaults(defineProps<{
  placement?: PopoverProps['placement']; confirmLoading?: boolean; showCancel?: boolean
  cancelText?: string; showOk?: boolean; bodyStyle?: string | CSSProperties; visible?: boolean
}>(), { placement: 'top', confirmLoading: false, showCancel: true, showOk: true, visible: false })
const emit = defineEmits<{ ok: []; cancel: []; 'update:visible': [visible: boolean] }>()
const { contentRoot, warpClassNames, visibleChange, visible, zIndex, getPopupContainer,
  cancel, submit } = useMetadataPopover(props, emit)
</script>

<style scoped lang="less">
.footer {
  display: flex;
  flex-direction: row-reverse;
  margin-top: 8px;
}
</style>

<style lang="less">
.metadata-table-popover-warp {
  .ant-popover-arrow {
    display: none;
  }
}
</style>
