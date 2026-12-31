<!-- 按模板创建产品弹窗 - 分步骤 -->
<template>
  <a-modal
    :title="$t('Product.index.660348-35') || '按模板新增'"
    open
    width="1200px"
    :maskClosable="false"
    @ok="handleOk"
    @cancel="handleCancel"
  >
    <!-- 步骤条 -->
    <a-steps :current="currentStep" @change="handleStepChange">
      <a-step>
        <template #title>选择模板</template>
      </a-step>
      <a-step>
        <template #title>填写信息</template>
      </a-step>
    </a-steps>
    <a-divider style="margin-bottom: 0px" />

    <!-- 步骤内容 -->
    <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')">
      <template #action><a-button size="small" @click="loadTagCategories">{{ $t('Product.directory.retry') }}</a-button></template>
    </a-alert>
    <div class="steps-content">
      <!-- 第一步：选择模板 -->
      <div v-if="currentStep === 0" class="choose-template">
        <div class="choose-template__left">
          <a-select
            :loading="loadingTags"
            v-model:value="tagCategoryId"
            placeholder="请选择标签分类"
            :options="tagCategoryOptions"
            style="width: 100%; margin-bottom: 12px"
            allow-clear
            @change="onTagCategoryChange"
          />

          <AutoTree
            :tree-data="tagTree"
            :fieldNames="{ title: 'name', key: 'key', children: 'children' }"
            :selectedKeys="selectedTagId ? [selectedTagId] : []"
            :show-line="{ showLeafIcon: false }"
            density="compact"
            blockNode
            defaultExpandAll
            @select="onTagSelect"
          />
        </div>

        <div class="choose-template__right">
          <pro-search
            :columns="searchColumns"
            target="templateModal"
            @search="handleSearch"
            type="simple"
            style="padding: 0; margin-bottom: 12px"
          />
          <j-pro-table
            ref="tableRef"
            mode="TABLE"
            :columns="templateColumns"
            :request="queryTemplateList"
            :defaultParams="{
              sorts: [{ name: 'createTime', order: 'desc' }],
            }"
            :params="params"
            :rowSelection="rowSelection"
          >
            <template #description="slotProps">
              <j-ellipsis>{{ slotProps.description || slotProps.describe || '-' }}</j-ellipsis>
            </template>
          </j-pro-table>
        </div>
      </div>

      <!-- 第二步：填写产品信息 -->
      <div v-else-if="currentStep === 1" class="product-form">
        <a-form
          layout="vertical"
          :model="productForm"
          :rules="rules"
          ref="formRef"
        >
          <a-row type="flex">
            <a-col flex="180px">
              <a-form-item name="photoUrl">
                <pro-upload
                  v-model="productForm.photoUrl"
                  :accept="imageTypes.toString()"
                />
              </a-form-item>
            </a-col>
            <a-col flex="auto">
              <a-form-item name="id" :validateFirst="true">
                <template #label>
                  <span>ID</span>
                  <a-tooltip :title="$t('Save.index.912481-2')">
                    <AIcon
                      type="QuestionCircleOutlined"
                      style="margin-left: 2px"
                    />
                  </a-tooltip>
                </template>
                <a-input
                  v-model:value="productForm.id"
                  :placeholder="$t('Save.index.912481-3')"
                />
              </a-form-item>
              <a-form-item :label="$t('Save.index.912481-4')" name="name">
                <a-input
                  v-model:value="productForm.name"
                  :placeholder="$t('Save.index.912481-5')"
                />
              </a-form-item>
            </a-col>
          </a-row>
          <a-form-item :label="$t('Save.index.912481-8')" name="deviceType">
              <j-card-select
                  v-model:value="productForm.deviceType"
                  :options="deviceList"
                  @change="changeDeviceType"
              >
                  <template #itemRender="{node}">
                      <div class="select-item">
                          <div>
                              <span>{{ node.label }}</span>
                              <a-tooltip :title="node.tooltip"
                                  ><AIcon
                                      type="QuestionCircleOutlined"
                                      style="margin-left: 2px"
                                  />
                              </a-tooltip>
                          </div>
                          <img :src="getFileReadUrl(node.iconUrl)" alt="">
                      </div>
                  </template>
              </j-card-select>
          </a-form-item>
          <a-form-item :label="$t('Save.index.912481-9')" name="describe">
            <a-textarea
              :maxlength="200"
              showCount
              :auto-size="{ minRows: 4, maxRows: 5 }"
              v-model:value="productForm.describe"
              :placeholder="$t('Save.index.912481-10')"
            />
          </a-form-item>
        </a-form>
      </div>
    </div>

    <!-- 底部按钮 -->
    <template #footer>
      <div class="steps-action">
        <a-button v-if="currentStep === 0" @click="handleCancel">
          {{ $t('Save.index.912481-1') || '取消' }}
        </a-button>
        <a-button v-else @click="handlePrev">
          {{ '上一步' }}
        </a-button>
        <a-button
          type="primary"
          v-if="currentStep < 1"
          @click="handleNext"
        >
          {{ '下一步' }}
        </a-button>
        <a-button
          type="primary"
          v-else
          @click="handleOk"
          :loading="loading"
        >
          {{ $t('Save.index.912481-0') || '确定' }}
        </a-button>
      </div>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
import { getFileReadUrl } from '@jetlinks-web-core/services/file-address'
import { useProductTemplateCreation } from './useProductTemplateCreation'
const emit = defineEmits<{ success: []; cancel: [] }>()
const { $t, tableRef, tagCategoryId, tagCategoryOptions, tagTree, selectedTagId, params, searchColumns, templateColumns,
  queryTemplateList, handleSearch, onTagSelect, onTagCategoryChange, failed, loadingTags, loadTagCategories,
  loading, currentStep, formRef, rowSelection, productForm, imageTypes, rules, deviceList,
  changeDeviceType, handleStepChange, handleNext, handlePrev, handleOk, handleCancel, show } = useProductTemplateCreation(emit)
defineExpose({ show })
</script>

<style lang="less" scoped>
.steps-content {
  width: 100%;
  max-height: 500px;
  overflow-y: auto;
  overflow-x: hidden;
  margin-top: 16px;
}

.select-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.choose-template {
  display: flex;
  gap: 16px;
}

.choose-template__left {
  width: 280px;
  border-right: 1px solid #f0f0f0;
  padding-right: 16px;
}

.choose-template__right {
  flex: 1;
  min-width: 0;
}

.context-access {
  color: #8c8c8c;
  font-size: 12px;
  margin-top: 8px;
}

.product-form {
  padding: 20px;
}

.steps-action {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
