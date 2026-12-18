<template>
  <div class="card">
    <div
      class="card-warp"
      :class="{ active: active ? 'active' : '' }"
      @click="handleClick"
    >
      <div class="card-content">
        <a-row :gutter="20">
          <a-col :span="10">
            <!-- 图片 -->
            <div class="card-item-avatar">
              <slot name="img"> </slot>
            </div>
          </a-col>
          <a-col :span="14">
            <!-- 内容 -->
            <slot name="content"></slot>
          </a-col>
        </a-row>

        <!-- 勾选 -->
        <div v-if="active" class="checked-icon">
          <div>
            <AIcon type="CheckOutlined"></AIcon>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { PropType } from "vue";

type EmitProps = {
  // (e: 'update:modelValue', data: Record<string, any>): void;
  (e: "click", data: Record<string, any>): void;
};

const emit = defineEmits<EmitProps>();

const props = defineProps({
  value: {
    type: Object as PropType<Record<string, any>>,
    default: () => {},
  },
  active: {
    type: Boolean,
    default: false,
  },
});

const handleClick = () => {
  emit("click", props.value);
};
</script>

<style lang="less" scoped src="./chooseCard.less"></style>
