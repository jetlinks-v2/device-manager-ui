<template>
  <a-modal open :title="title" width="600px" @cancel="emits('close')">
    <a-alert v-if="failed" type="error" show-icon :message="$t('Save.index.912481-23')" />
    <template v-if="result.length === 0 && !loading">
      <div style="margin-bottom: 12px">
        {{ batch ? typeMap.get(type)?.batchLabel : typeMap.get(type)?.label }}
      </div>

      <a-form v-if="isMap" layout="vertical" :model="form">
        <a-form-item
          name="way"
          :rules="{ required: true, message: $t('Child.actionModal.664579-0') }"
        >
          <template #label>
            {{ title }}{{ $t("Child.actionModal.664579-1") }}
          </template>
          <j-card-select
            :showImage="false"
            v-model:value="form.way"
            :column="2"
            :options="options"
          >
            <!-- <template #image="{ image }">
                            <img :src="image" />
                        </template> -->
          </j-card-select>
        </a-form-item>
      </a-form>
    </template>
    <div v-else-if="loading">
      <div class="loading">
        <a-spin />
        {{ title }}{{ $t("Child.actionModal.664579-2") }}
      </div>
    </div>
    <template v-else>
      <div class="result">
        <div class="result-header">
          <img :src="diagnose.Success" alt="" />
          <div>{{ title }}{{ $t("Child.actionModal.664579-3") }}</div>
        </div>
        <a-space :size="24">
          <div>{{ $t("Child.actionModal.664579-4") }}</div>
          <div>
            {{ title }}{{ $t("Child.actionModal.664579-5")
            }}{{ cloud.successCount }} {{ $t("Child.actionModal.664579-6") }}
          </div>
          <div style="width: 200px">
            <span>
              {{ title }}{{ $t("Child.actionModal.664579-7")
              }}{{ cloud.errorMessage.length }}
              {{ $t("Child.actionModal.664579-6") }}</span
            >
            <span style="width: 50px">
              <a-tooltip v-if="cloud.errorMessage.length">
                <template #title>
                  <div v-for="item in cloud.errorMessage">
                    <div>{{ item }}</div>
                  </div>
                </template>
                <AIcon
                  type="ExclamationCircleOutlined"
                  style="color: red; font-size: 16px; margin-left: 12px"
                />
              </a-tooltip>
            </span>
          </div>
        </a-space>
        <a-space v-if="form.way === 'edge'" :size="24" style="margin-top: 6px">
          <div>{{ $t("Child.actionModal.664579-8") }}</div>
          <div>
            {{ title }}{{ $t("Child.actionModal.664579-5")
            }}{{ edge.successCount }} {{ $t("Child.actionModal.664579-6") }}
          </div>
          <div style="width: 200px">
            <span>
              {{ title }}{{ $t("Child.actionModal.664579-7")
              }}{{ edge.errorMessage.length }}
              {{ $t("Child.actionModal.664579-6") }}</span
            >
            <span style="width: 50px">
              <a-tooltip v-if="edge.errorMessage.length">
                <template #title>
                  <div v-for="item in edge.errorMessage">
                    <div>{{ item }}</div>
                  </div>
                </template>
                <AIcon
                  type="ExclamationCircleOutlined"
                  style="color: red; font-size: 16px; margin-left: 12px"
                />
              </a-tooltip>
            </span>
          </div>
        </a-space>
      </div>
    </template>

    <template #footer>
      <a-space v-if="result.length === 0">
        <a-button @click="emits('close')">{{
          $t("Child.actionModal.664579-9")
        }}</a-button>
        <a-button type="primary" :loading="loading" @click="onSave">{{
          title
        }}</a-button>
      </a-space>
      <a-button v-else type="primary" @click="emits('close')">{{
        $t("Child.actionModal.664579-3")
      }}</a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
import { useChildMappingActionDialog, type ChildMappingActionDialogProps } from './useChildMappingActionDialog'
defineOptions({ name: 'Save' })
const props = withDefaults(defineProps<ChildMappingActionDialogProps>(), { type: 'unbind', rows: () => [], batch: false, isMap: false })
const emits = defineEmits<{ close: [] }>()
const { $t, diagnose, typeMap, title, options, form, result, loading, failed, cloud, edge, onSave } = useChildMappingActionDialog(props, () => emits('close'))
</script>

<style lang="less" scoped>
.result {
  display: flex;
  flex-direction: column;
  align-items: center;
  .result-header {
    margin-bottom: 12px;
  }
}
.loading {
  height: 100px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
}
</style>
