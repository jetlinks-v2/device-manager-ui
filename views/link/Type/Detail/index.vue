<template>
  <!-- 返回入口属于「面板外页面头部」，由项目壳顶栏单一返回接管；非项目壳回退为页内渲染。 -->
  <PageChrome>
    <PageBack :label="$t('Network.detail.backToList')" @back="handleBackToList" />
  </PageChrome>

  <FullPage flex class="network-detail-page">
    <a-alert
      v-if="detailError"
      class="network-detail-page__alert"
      type="error"
      show-icon
      :message="$t('Type.network.detailLoadLockHint')"
    >
      <template #action>
        <a-button size="small" @click="loadDetail">
          {{ $t('Type.network.retry') }}
        </a-button>
      </template>
    </a-alert>

    <div class="network-detail-page__body">
      <div class="network-detail-page__container">
        <a-skeleton v-if="detailLoading" active :paragraph="{ rows: 10 }" />

        <div v-else-if="detailNotFound" class="network-detail-page__not-found">
          <CloudEmpty
            type="page"
            :heading="$t('Type.network.notFoundTitle')"
            :description="$t('Type.network.notFoundDesc')"
          >
            <a-button type="primary" @click="handleBackToList">
              {{ $t('Network.detail.backToList') }}
            </a-button>
          </CloudEmpty>
        </div>

        <!-- 兼容直达 ?view=true 的只读视图（禁止拿可编辑/禁用表单硬凑） -->
        <template v-else-if="isViewOnly">
          <div class="network-readonly__header">
            <div class="network-readonly__title-group">
              <div class="network-readonly__avatar" :class="`is-${typeVisualMeta.toneClass}`">
                {{ typeVisualMeta.shortCode }}
              </div>
              <div class="network-readonly__meta">
                <div class="network-readonly__title-row">
                  <h2 class="network-readonly__title">
                    {{ getI18nText(loadedRecord || formData, 'name') || formData.name || '—' }}
                  </h2>
                  <StatusTag
                    v-if="loadedRecord?.state?.text"
                    :bordered="false"
                    :status="getNetworkStatusTone(loadedRecord.state.value)"
                    :text="loadedRecord.state.text"
                  />
                </div>
                <div class="network-readonly__id">{{ id }}</div>
              </div>
            </div>
            <j-permission-button
              type="primary"
              has-permission="link/Type:update"
              @click="switchToEditMode"
            >
              {{ $t('Type.index.196842-14') }}
            </j-permission-button>
          </div>

          <section class="network-detail__section">
            <h3 class="network-detail__section-title">{{ $t('Type.network.sectionBasic') }}</h3>
            <div class="network-readonly__surface">
              <KvGrid :items="readonlyBasicItems" :cols="2" :gap="16" />
            </div>
          </section>

          <section class="network-detail__section">
            <h3 class="network-detail__section-title">{{ $t('Type.network.sectionNetwork') }}</h3>
            <div v-if="formData.shareCluster" class="network-readonly__surface">
              <KvGrid :items="readonlySharedItems" :cols="2" :gap="16" />
            </div>
            <div v-else class="network-readonly__clusters">
              <div
                v-for="(group, idx) in readonlyClusterGroups"
                :key="group.key"
                class="network-readonly__surface"
              >
                <div class="network-readonly__cluster-title">
                  #{{ idx + 1 }} · {{ group.title }}
                </div>
                <KvGrid :items="group.items" :cols="2" :gap="14" />
              </div>
            </div>
          </section>

          <section class="network-detail__section">
            <h3 class="network-detail__section-title">{{ $t('Type.network.sectionSecurity') }}</h3>
            <div class="network-readonly__surface">
              <KvGrid :items="readonlySecurityItems" :cols="2" :gap="16" />
            </div>
          </section>
        </template>

        <!-- 新增 / 编辑配置表单 -->
        <template v-else>
          <a-form
            ref="formRef1"
            :model="formData"
            :disabled="isFormLocked"
            name="basic"
            autocomplete="off"
            layout="vertical"
          >
            <section class="network-detail__section">
              <h3 class="network-detail__section-title">{{ $t('Type.network.sectionBasic') }}</h3>
              <a-row :gutter="[24, 0]">
                <a-col :xs="24" :md="12">
                  <a-form-item :label="$t('Detail.index.258513-0')" name="name" :rules="rules.name">
                    <I18nTextField
                      v-model:value="formData.name"
                      v-model:i18n-messages="formData.i18nMessages"
                      field="name"
                      :label="$t('Detail.index.258513-0')"
                      :i18n-max-length="64"
                      :disabled="isFormLocked"
                      :placeholder="$t('Detail.index.258513-1')"
                    />
                  </a-form-item>
                </a-col>
                <a-col :xs="24" :md="12">
                  <a-form-item :label="$t('Detail.index.258513-2')" name="type" :rules="rules.type">
                    <a-select
                      v-model:value="formData.type"
                      :options="typeOptions"
                      :placeholder="$t('Detail.index.258513-3')"
                      allow-clear
                      show-search
                      :filter-option="filterOption"
                      :disabled="typeDisabled || !isCreateMode || isFormLocked"
                      @change="changeType"
                    />
                  </a-form-item>
                </a-col>
                <a-col v-if="isNoCommunity" :span="24">
                  <a-form-item name="shareCluster" :rules="rules.shareCluster">
                    <template #label>
                      {{ $t('Detail.index.258513-4') }}
                      <a-tooltip :title="$t('Detail.index.258513-5')">
                        <AIcon type="QuestionCircleOutlined" class="network-detail__help-icon" />
                      </a-tooltip>
                    </template>
                    <a-radio-group
                      v-model:value="formData.shareCluster"
                      button-style="solid"
                      :disabled="isFormLocked"
                      @change="changeShareCluster(formData.shareCluster)"
                    >
                      <a-radio-button
                        :value="true"
                        :disabled="formData.type === 'MQTT_CLIENT' || isFormLocked"
                      >
                        {{ $t('Detail.index.258513-6') }}
                      </a-radio-button>
                      <a-radio-button :value="false">
                        {{ $t('Detail.index.258513-7') }}
                      </a-radio-button>
                    </a-radio-group>
                  </a-form-item>
                </a-col>
              </a-row>
            </section>

            <section class="network-detail__section">
              <div class="network-detail__section-head">
                <h3 class="network-detail__section-title">{{ $t('Type.network.sectionNetwork') }}</h3>
                <a-button
                  v-if="!shareCluster"
                  :disabled="isFormLocked"
                  @click="addCluster"
                >
                  <template #icon>
                    <AIcon type="PlusOutlined" />
                  </template>
                  {{ $t('Detail.index.258513-61') }}
                </a-button>
              </div>

              <div
                v-if="!shareCluster && dynamicValidateForm.cluster.length === 0"
                class="network-detail__empty-cluster"
              >
                <CloudEmpty type="compact" />
              </div>

              <a-form
                ref="formRef2"
                layout="vertical"
                name="dynamic_form_nest_item"
                :model="dynamicValidateForm"
                :disabled="isFormLocked"
                class="network-detail__cluster-form"
              >
                <div
                  v-for="(cluster, index) in dynamicValidateForm.cluster"
                  :key="cluster.id ?? index"
                  class="network-detail__cluster-item"
                >
                  <a-collapse
                    v-model:active-key="activeKey"
                    :class="[
                      !formData.shareCluster ? 'cluster-collapse' : 'collapse-panel',
                    ]"
                    :ghost="formData.shareCluster"
                    collapsible="header"
                  >
                    <a-collapse-panel
                      :key="String(cluster.id ?? index)"
                      :show-arrow="!formData.shareCluster"
                    >
                      <template v-if="!shareCluster" #header>
                        <div class="collapse-header">
                          {{ formatClusterHeader(cluster, index) }}
                        </div>
                      </template>
                      <template v-if="!shareCluster" #extra>
                        <j-permission-button
                          danger
                          size="small"
                          :disabled="isFormLocked"
                          :has-permission="writePermission"
                          :pop-confirm="{
                            title: $t('Detail.index.258513-9'),
                            onConfirm: () => removeCluster(cluster),
                          }"
                        >
                          {{ $t('Detail.index.258513-10') }}
                        </j-permission-button>
                      </template>

                      <a-row :gutter="[24, 0]">
                        <a-col v-if="!shareCluster" :xs="24" :md="12">
                          <a-form-item
                            :name="['cluster', index, 'tagsFilter']"
                            :label="$t('Detail.index.258513-11')"
                            :rules="rules.tagsFilter"
                          >
                            <NodeSelect
                              :tag-list="tagList"
                              :tag-value-obj="tagValueObj"
                              :occupied-node-ids="otherConfiguredNodeIds(dynamicValidateForm.cluster, index)"
                              :value="cluster.tagsFilter"
                              :disabled="isFormLocked"
                              @change="(data) => handleChangeCluster(index, data)"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col v-if="isVisible('host', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            :name="['cluster', index, 'configuration', 'host']"
                            :rules="rules.host"
                          >
                            <template #label>
                              {{ $t('Detail.index.258513-13') }}
                              <a-tooltip :title="$t('Detail.index.258513-14')">
                                <AIcon type="QuestionCircleOutlined" class="network-detail__help-icon" />
                              </a-tooltip>
                            </template>
                            <LocalAddressSelect
                              v-model:value="cluster.configuration.host"
                              :cluster-tag-filter="dynamicValidateForm.cluster[index]?.tagsFilter"
                              :clusters="configClustersList"
                              :server-id="cluster.serverId"
                              :share-cluster="shareCluster"
                              :disabled="isFormLocked"
                              @change="(value) => changeHost(cluster.serverId, value, index)"
                              @value-change="(value) => changeHost(cluster.serverId, value, index, true)"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col v-if="isVisible('port', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            :name="['cluster', index, 'configuration', 'port']"
                            :rules="rules.port"
                          >
                            <template #label>
                              {{ $t('Detail.index.258513-15') }}
                              <a-tooltip :title="$t('Detail.index.258513-16')">
                                <AIcon type="QuestionCircleOutlined" class="network-detail__help-icon" />
                              </a-tooltip>
                            </template>
                            <a-select
                              v-model:value="cluster.configuration.port"
                              :options="portOptionsIndex[index]"
                              :placeholder="$t('Detail.index.258513-17')"
                              allow-clear
                              show-search
                              :filter-option="filterPortOption"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col v-if="isVisible('publicHost', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            :name="['cluster', index, 'configuration', 'publicHost']"
                            :rules="rules.publicHost"
                          >
                            <template #label>
                              {{ $t('Detail.index.258513-18') }}
                              <a-tooltip :title="$t('Detail.index.258513-19')">
                                <AIcon type="QuestionCircleOutlined" class="network-detail__help-icon" />
                              </a-tooltip>
                            </template>
                            <a-input
                              v-model:value="cluster.configuration.publicHost"
                              :placeholder="$t('Detail.index.258513-20')"
                              allow-clear
                            />
                          </a-form-item>
                        </a-col>

                        <a-col v-if="isVisible('publicPort', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            :name="['cluster', index, 'configuration', 'publicPort']"
                            :rules="rules.publicPort"
                          >
                            <template #label>
                              {{ $t('Detail.index.258513-21') }}
                              <a-tooltip :title="$t('Detail.index.258513-22')">
                                <AIcon type="QuestionCircleOutlined" class="network-detail__help-icon" />
                              </a-tooltip>
                            </template>
                            <a-input-number
                              v-model:value="cluster.configuration.publicPort"
                              class="network-detail__full-width"
                              :placeholder="$t('Detail.index.258513-23')"
                              :min="1"
                              :max="65535"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col v-if="isVisible('remoteHost', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            :name="['cluster', index, 'configuration', 'remoteHost']"
                            :rules="rules.remoteHost"
                            :label="$t('Detail.index.258513-24')"
                          >
                            <a-input
                              v-model:value="cluster.configuration.remoteHost"
                              :placeholder="$t('Detail.index.258513-25')"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col v-if="isVisible('remotePort', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            :label="$t('Detail.index.258513-26')"
                            :name="['cluster', index, 'configuration', 'remotePort']"
                            :rules="rules.remotePort"
                          >
                            <a-input-number
                              v-model:value="cluster.configuration.remotePort"
                              class="network-detail__full-width"
                              :placeholder="$t('Detail.index.258513-27')"
                              :min="1"
                              :max="65535"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col v-if="isVisible('clientId', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            label="clientId"
                            :name="['cluster', index, 'configuration', 'clientId']"
                            :rules="rules.clientId"
                          >
                            <a-input
                              v-model:value="cluster.configuration.clientId"
                              :placeholder="$t('Detail.index.258513-28')"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col v-if="isVisible('username', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            :label="$t('Detail.index.258513-29')"
                            :name="['cluster', index, 'configuration', 'username']"
                            :rules="rules.username"
                          >
                            <a-input
                              v-model:value="cluster.configuration.username"
                              :placeholder="$t('Detail.index.258513-30')"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col v-if="isVisible('password', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            :label="$t('Detail.index.258513-31')"
                            :name="['cluster', index, 'configuration', 'password']"
                            :rules="rules.password"
                          >
                            <a-input-password
                              v-model:value="cluster.configuration.password"
                              :placeholder="$t('Detail.index.258513-32')"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col v-if="isVisible('topicPrefix', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            :name="['cluster', index, 'configuration', 'topicPrefix']"
                            :rules="rules.topicPrefix"
                          >
                            <template #label>
                              {{ $t('Detail.index.258513-33') }}
                              <a-tooltip :title="$t('Detail.index.258513-34')">
                                <AIcon type="QuestionCircleOutlined" class="network-detail__help-icon" />
                              </a-tooltip>
                            </template>
                            <a-input
                              v-model:value="cluster.configuration.topicPrefix"
                              :placeholder="$t('Detail.index.258513-35')"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col v-if="isVisible('maxMessageSize', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            :name="['cluster', index, 'configuration', 'maxMessageSize']"
                            :rules="rules.maxMessageSize"
                          >
                            <template #label>
                              {{ $t('Detail.index.258513-36') }}
                              <a-tooltip :title="$t('Detail.index.258513-37')">
                                <AIcon type="QuestionCircleOutlined" class="network-detail__help-icon" />
                              </a-tooltip>
                            </template>
                            <a-input-number
                              v-model:value="cluster.configuration.maxMessageSize"
                              class="network-detail__full-width"
                              :placeholder="$t('Detail.index.258513-38')"
                              :min="1024"
                              :max="1073741824"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col :span="24">
                          <a-form-item
                            :label="
                              isVisible('secure', formData.type)
                                ? $t('Detail.index.258513-39')
                                : $t('Detail.index.258513-40')
                            "
                            :name="['cluster', index, 'configuration', 'secure']"
                            :rules="rules.secure"
                          >
                            <a-radio-group
                              v-model:value="cluster.configuration.secure"
                              @change="changeSecure(cluster.configuration.secure, index)"
                            >
                              <a-radio :value="true">{{ $t('Detail.index.258513-41') }}</a-radio>
                              <a-radio :value="false">{{ $t('Detail.index.258513-42') }}</a-radio>
                            </a-radio-group>
                          </a-form-item>
                        </a-col>

                        <a-col v-if="cluster.configuration.secure" :span="24">
                          <div class="network-detail__sub-panel">
                            <a-row :gutter="[24, 0]">
                              <a-col :xs="24" :md="12">
                                <a-form-item
                                  :label="$t('Detail.index.258513-43')"
                                  :name="['cluster', index, 'configuration', 'certId']"
                                  :rules="rules.certId"
                                >
                                  <a-select
                                    v-model:value="cluster.configuration.certId"
                                    :options="certIdOptions"
                                    :placeholder="$t('Detail.index.258513-44')"
                                    allow-clear
                                    show-search
                                    :filter-option="filterOption"
                                  />
                                </a-form-item>
                              </a-col>
                              <a-col :xs="24" :md="12">
                                <a-form-item
                                  :label="$t('Detail.index.258513-45')"
                                  :name="['cluster', index, 'configuration', 'privateKeyAlias']"
                                  :rules="rules.privateKeyAlias"
                                >
                                  <a-input
                                    v-model:value="cluster.configuration.privateKeyAlias"
                                    :placeholder="$t('Detail.index.258513-46')"
                                  />
                                </a-form-item>
                              </a-col>
                            </a-row>
                          </div>
                        </a-col>

                        <a-col v-if="isVisible('parserType', formData.type)" :xs="24" :md="12">
                          <a-form-item
                            :name="['cluster', index, 'configuration', 'parserType']"
                            :rules="rules.parserType"
                          >
                            <template #label>
                              {{ $t('Detail.index.258513-47') }}
                              <a-tooltip :title="$t('Detail.index.258513-48')">
                                <AIcon type="QuestionCircleOutlined" class="network-detail__help-icon" />
                              </a-tooltip>
                            </template>
                            <a-select
                              v-model:value="cluster.configuration.parserType"
                              :options="parserTypeOptions"
                              :placeholder="$t('Detail.index.258513-49')"
                              allow-clear
                              show-search
                              :filter-option="filterOption"
                              @change="changeParserType(cluster.configuration.parserType, index)"
                            />
                          </a-form-item>
                        </a-col>

                        <a-col
                          v-if="hasParserSubFields(cluster.configuration.parserType)"
                          :span="24"
                        >
                          <div class="network-detail__sub-panel">
                            <a-row :gutter="[24, 0]">
                              <a-col
                                v-if="isVisible('delimited', cluster.configuration.parserType)"
                                :xs="24"
                                :md="12"
                              >
                                <a-form-item
                                  :label="$t('Detail.index.258513-50')"
                                  :name="['cluster', index, 'configuration', 'parserConfiguration', 'delimited']"
                                  :rules="rules.delimited"
                                >
                                  <a-input
                                    v-model:value="cluster.configuration.parserConfiguration.delimited"
                                    :placeholder="$t('Detail.index.258513-51')"
                                  />
                                </a-form-item>
                              </a-col>

                              <a-col
                                v-if="isVisible('script', cluster.configuration.parserType)"
                                :span="24"
                              >
                                <a-form-item
                                  :label="$t('Detail.index.258513-52')"
                                  :name="['cluster', index, 'configuration', 'parserConfiguration', 'script']"
                                  :rules="rules.script"
                                >
                                  <div class="network-detail__editor-box">
                                    <monaco-editor
                                      v-model:model-value="cluster.configuration.parserConfiguration.script"
                                      :theme="monacoTheme"
                                      language="javascript"
                                      :init="editorInit"
                                      :registration-typescript="typescriptTip"
                                    />
                                  </div>
                                </a-form-item>
                              </a-col>

                              <a-col
                                v-if="isVisible('size', cluster.configuration.parserType)"
                                :xs="24"
                                :md="12"
                              >
                                <a-form-item
                                  :label="$t('Detail.index.258513-53')"
                                  :name="['cluster', index, 'configuration', 'parserConfiguration', 'size']"
                                  :rules="rules.size"
                                >
                                  <a-input-number
                                    v-model:value="cluster.configuration.parserConfiguration.size"
                                    class="network-detail__full-width"
                                    :placeholder="$t('Detail.index.258513-54')"
                                  />
                                </a-form-item>
                              </a-col>

                              <a-col
                                v-if="isVisible('length', cluster.configuration.parserType)"
                                :xs="24"
                                :md="12"
                              >
                                <a-form-item
                                  :label="$t('Detail.index.258513-55')"
                                  :name="['cluster', index, 'configuration', 'parserConfiguration', 'length']"
                                  :rules="rules.length"
                                >
                                  <a-select
                                    v-model:value="cluster.configuration.parserConfiguration.length"
                                    :options="LengthOptions"
                                    :placeholder="$t('Detail.index.258513-56')"
                                    allow-clear
                                    show-search
                                    :filter-option="filterOption"
                                  />
                                </a-form-item>
                              </a-col>

                              <a-col
                                v-if="isVisible('offset', cluster.configuration.parserType)"
                                :xs="24"
                                :md="12"
                              >
                                <a-form-item
                                  :label="$t('Detail.index.258513-57')"
                                  :name="['cluster', index, 'configuration', 'parserConfiguration', 'offset']"
                                  :rules="rules.offset"
                                >
                                  <a-input-number
                                    v-model:value="cluster.configuration.parserConfiguration.offset"
                                    class="network-detail__full-width"
                                    :placeholder="$t('Detail.index.258513-58')"
                                    :min="0"
                                    :max="65535"
                                  />
                                </a-form-item>
                              </a-col>

                              <a-col
                                v-if="isVisible('little', cluster.configuration.parserType)"
                                :xs="24"
                                :md="12"
                              >
                                <a-form-item
                                  :label="$t('Detail.index.258513-59')"
                                  :name="['cluster', index, 'configuration', 'parserConfiguration', 'little']"
                                >
                                  <a-select
                                    v-model:value="cluster.configuration.parserConfiguration.little"
                                    :options="littleOptions"
                                    :placeholder="$t('Detail.index.258513-60')"
                                    allow-clear
                                    show-search
                                    :filter-option="filterOption"
                                  />
                                </a-form-item>
                              </a-col>
                            </a-row>
                          </div>
                        </a-col>
                      </a-row>
                    </a-collapse-panel>
                  </a-collapse>
                </div>
              </a-form>
            </section>

            <section class="network-detail__section">
              <h3 class="network-detail__section-title">{{ $t('Detail.index.258513-62') }}</h3>
              <a-form-item name="description">
                <I18nTextField
                  v-model:value="formData.description"
                  v-model:i18n-messages="formData.i18nMessages"
                  field="description"
                  :label="$t('Detail.index.258513-62')"
                  :disabled="isFormLocked"
                  show-count
                  :maxlength="200"
                  :rows="4"
                  textarea
                />
              </a-form-item>
            </section>
          </a-form>
        </template>
      </div>
    </div>

    <div v-if="!isViewOnly && !detailNotFound" class="network-detail-page__footer">
      <div class="network-detail-page__footer-inner">
        <a-button @click="handleBackToList">
          {{ $t('Type.network.cancel') }}
        </a-button>
        <j-permission-button
          type="primary"
          :loading="saving"
          :disabled="isFormLocked || saving"
          :has-permission="writePermission"
          @click="saveData"
        >
          {{ $t('Detail.index.258513-63') }}
        </j-permission-button>
      </div>
    </div>
  </FullPage>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { FormInstance } from 'ant-design-vue'
import { cloneDeep } from 'lodash-es'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import {
  CloudEmpty,
  FullPage,
  I18nTextField,
  KvGrid,
  PageBack,
  StatusTag,
} from '@jetlinks-web-core/components'
import { useTabSaveSuccessBack } from '@jetlinks-web-core/hooks'
import { useAuthStore, useMenuStore } from '@jetlinks-web-core/store'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import {
  allResources,
  certificates,
  detail,
  getTs,
  resourceClusters,
  save,
  start,
  supports,
  update,
} from '../../../../api/link/type'
import { useTypeStore } from '../../../../store/type'
import { getI18nText } from '../../../../utils/i18n'
import {
  Configuration,
  createLittleOptions,
  createNetworkRules,
  createParserTypeOptions,
  FormStates,
  FormStates2,
  isVisible,
  LengthOptions,
  ParserConfiguration,
  TCPList,
  UDPList,
} from '../data'
import {
  formatClusterNodeLabel,
  getNetworkStatusTone,
  getNetworkTypeDisplayName,
  getNetworkTypeValue,
  getNetworkTypeVisualMeta,
} from '../networkPresentation'
import type { FormData2Type, FormDataType, TagsFilterType } from '../type'
import LocalAddressSelect from './LocalAddressSelect.vue'
import NodeSelect from './NodeSelect.vue'
import { otherConfiguredNodeIds } from './nodeSelection'

defineOptions({ name: 'AccessNetwork' })

const { t: $t } = useI18n()
const menuStore = useMenuStore()
const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()

const id = computed(() => String(route.params.id || ':id'))
const isCreateMode = computed(() => id.value === ':id')
const networkTypeQuery = computed(() =>
  typeof route.query.type === 'string' ? route.query.type : '',
)
const isViewOnly = computed(
  () => !isCreateMode.value && !networkTypeQuery.value && String(route.query.view) === 'true',
)
const writePermission = computed(() => `link/Type:${isCreateMode.value ? 'add' : 'update'}`)

const activeKey = ref<string[]>(['1'])
const saving = ref(false)
const detailLoading = ref(false)
const detailError = ref(false)
const detailNotFound = ref(false)
const detailReady = ref(true)
const loadedRecord = ref<Record<string, any> | null>(null)
const formRef1 = ref<FormInstance>()
const formRef2 = ref<FormInstance>()
const shareCluster = ref(true)

const _typeStore = useTypeStore()
const { configRef, resourcesClusters } = storeToRefs(_typeStore)

const formData = ref<FormDataType>(cloneDeep(FormStates))
const dynamicValidateForm = reactive<{ cluster: FormData2Type[] }>({
  cluster: [{ ...cloneDeep(FormStates2), id: '1', index: 1 }],
})

const typeOptions = ref<Array<{ label: string; value: string }>>([])
const portOptionsIndex = ref<Array<Array<{ label: any; value: any }> | undefined>>([])
const certIdOptions = ref<Array<{ label: string; value: string }>>([])
const configClustersList = ref<any[]>([])
const tagList = ref<Array<{ label: string; value: string }>>([])
const tagValueObj = ref<Record<string, Array<{ value: string }>>>({})

const typescriptTip = reactive({
  typescript: '',
})

const rules = computed(() => createNetworkRules($t))
const parserTypeOptions = computed(() => createParserTypeOptions($t))
const littleOptions = computed(() => createLittleOptions($t))

const isFormLocked = computed(() => detailLoading.value || !detailReady.value || detailError.value)

const detectDarkTheme = () =>
  typeof document !== 'undefined' && document.documentElement.dataset.themeStyle === 'dark'

const isDarkTheme = ref(detectDarkTheme())
const monacoTheme = computed(() => (isDarkTheme.value ? 'vs-dark' : 'vs'))

const handleThemeChange = () => {
  isDarkTheme.value = detectDarkTheme()
}

const typeDisabled = computed(() => {
  if (networkTypeQuery.value) {
    return !networkTypeQuery.value.includes(',')
  }
  return false
})

const typeVisualMeta = computed(() =>
  getNetworkTypeVisualMeta(getNetworkTypeValue(loadedRecord.value) || formData.value.type),
)

const { onBack } = useTabSaveSuccessBack()

let sessionGeneration = 0
let detailController: AbortController | undefined
let metaController: AbortController | undefined

const hasParserSubFields = (parserType?: string) =>
  isVisible('delimited', parserType) ||
  isVisible('script', parserType) ||
  isVisible('size', parserType) ||
  isVisible('length', parserType) ||
  isVisible('offset', parserType) ||
  isVisible('little', parserType)

const formatClusterHeader = (cluster: FormData2Type, index: number) => {
  const label = formatClusterNodeLabel(cluster.tagsFilter, cluster.serverId, index)
  return label === `#${index + 1}` ? $t('Detail.index.258513-8', [index + 1]) : label
}

const editorInit = (_editor: any, monaco: any) => {
  monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions({
    noSemanticValidation: true,
    noSyntaxValidation: false,
  })
  monaco.languages.typescript.javascriptDefaults.setCompilerOptions({
    allowJs: true,
    checkJs: true,
    allowNonTsExtensions: true,
    target: monaco.languages.typescript.ScriptTarget.ESNext,
    strictNullChecks: false,
    strictPropertyInitialization: true,
    strictFunctionTypes: true,
    strictBindCallApply: true,
    useDefineForClassFields: true,
    moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
    module: monaco.languages.typescript.ModuleKind.CommonJS,
    typeRoots: ['types'],
    lib: ['esnext'],
  })
}

const handleChangeCluster = (index: number, data: TagsFilterType[]) => {
  if (dynamicValidateForm.cluster[index]) {
    dynamicValidateForm.cluster[index].tagsFilter = cloneDeep(data)
  }
}

const removeCluster = (item: FormData2Type) => {
  const index = dynamicValidateForm.cluster.indexOf(item)
  if (index !== -1) {
    dynamicValidateForm.cluster.splice(index, 1)
    const key = String(item.id ?? index)
    activeKey.value = activeKey.value.filter((k) => k !== key)
  }
}

const addCluster = () => {
  const newId = String(Date.now())
  dynamicValidateForm.cluster.push({
    ...cloneDeep(FormStates2),
    index: dynamicValidateForm.cluster.length,
    id: newId,
  })
  if (!activeKey.value.includes(newId)) {
    activeKey.value = [...activeKey.value, newId]
  }
}

const filterOption = (input: string, option: any) => {
  return String(option?.label ?? '').toLowerCase().includes(input.toLowerCase())
}

const filterPortOption = (input: string, option: any) => {
  return JSON.stringify(option?.label ?? '').includes(input)
}

const filterConfigByType = (data: any[], type: string) => {
  let _temp = type
  if (TCPList.includes(type)) {
    _temp = 'TCP'
  } else if (UDPList.includes(type)) {
    _temp = 'UDP'
  }
  const _config = data?.filter((item: any) => {
    return item?.ports && Object.keys(item.ports).includes(_temp)
  })
  return _config?.map((i: any) => {
    i.ports = i.ports[_temp]
    return i
  })
}

const getPortOptions = (portOptions: any, index = 0) => {
  if (!portOptions) return
  const type = formData.value.type
  const _port = filterConfigByType(cloneDeep(portOptions), type)

  if (shareCluster.value) {
    if (_port && _port.length > 0) {
      let intersection = _port[0].ports || []
      for (let i = 1; i < _port.length; i++) {
        const currentPorts = _port[i].ports || []
        intersection = intersection.filter((port: any) => currentPorts.includes(port))
      }
      portOptionsIndex.value[index] = intersection.map((p: any) => ({
        label: p,
        value: p,
      }))
    } else {
      portOptionsIndex.value[index] = []
    }
  } else {
    const host = dynamicValidateForm.cluster[index]?.configuration?.host
    const _host = _port?.find((item: any) => item.host === host)
    portOptionsIndex.value[index] = _host?.ports?.map((p: any) => ({
      label: p,
      value: p,
    }))
  }
}

const changeShareCluster = (value: boolean) => {
  shareCluster.value = value
  activeKey.value = ['1']
  dynamicValidateForm.cluster = [{ ...cloneDeep(FormStates2), id: '1', index: 1 }]
}

const loadTcpTypescriptHints = async () => {
  try {
    const res: any = await getTs()
    if (res?.status === 200 || res?.success) {
      typescriptTip.typescript = res.result || ''
    }
  } catch {
    // 忽略可选类型提示加载失败
  }
}

const changeType = (value: string) => {
  void getResourcesCurrent()
  dynamicValidateForm.cluster = [{ ...cloneDeep(FormStates2), id: '1', index: 1 }]
  activeKey.value = ['1']
  if (value !== 'MQTT_CLIENT') {
    const { configuration } = dynamicValidateForm.cluster[0]
    if (value) configuration.host = '0.0.0.0'
  } else if (isNoCommunity) {
    formData.value.shareCluster = false
    changeShareCluster(false)
  }
  if (value === 'TCP_SERVER') {
    void loadTcpTypescriptHints()
  }
}

const changeHost = (
  _serverId: string | undefined,
  _value: string | undefined,
  index: number,
  keepPort?: boolean,
) => {
  const target = dynamicValidateForm.cluster?.[index]
  if (!target) return
  const { configuration } = target
  const matchedServerId = !shareCluster.value
    ? configClustersList.value.find((item) => {
        const tags = item?.tags
        if (!tags || !Array.isArray(target.tagsFilter)) return false
        return target.tagsFilter.some((tag) => tag?.column && tags[tag.column] === tag.value)
      })?.id
    : undefined

  if (!keepPort) {
    configuration.port = undefined
  }
  const checked = resourcesClusters.value?.[matchedServerId || '']
  if (checked) {
    getPortOptions(checked, index)
  }
}

const changeParserType = (value: string | undefined, index: number) => {
  const configuration: any = dynamicValidateForm.cluster[index]?.configuration
  if (!configuration) return
  configuration.parserConfiguration = cloneDeep(ParserConfiguration)
  if (value === 'SCRIPT') {
    configuration.parserConfiguration.lang = 'javascript'
  }
}

const changeSecure = (value: boolean | undefined, index: number) => {
  if (!value) {
    const configuration: any = dynamicValidateForm.cluster[index]?.configuration
    if (!configuration) return
    configuration.certId = undefined
    configuration.privateKeyAlias = ''
  }
}

const handleBackToList = () => {
  menuStore.jumpPage('link/Type')
}

const switchToEditMode = () => {
  void router.replace({
    params: { id: id.value },
    query: { ...route.query, view: 'false' },
  })
}

const saveData = async () => {
  if (saving.value || isFormLocked.value) return
  if (!authStore.hasPermission(writePermission.value)) {
    onlyMessage($t('Type.network.noPermission'), 'error')
    return
  }

  // 校验前即上提交锁，防止并发连点穿透异步校验
  const currentGen = sessionGeneration
  saving.value = true
  try {
    await formRef1.value?.validate()

    let formRef2Data: any
    try {
      formRef2Data = await formRef2.value?.validate()
    } catch (err: any) {
      const errorFields = Array.isArray(err?.errorFields) ? err.errorFields : []
      errorFields.forEach((item: any) => {
        const idx = item?.name?.[1]
        const clusterItem = dynamicValidateForm.cluster[idx]
        if (clusterItem) {
          const panelKey = String(clusterItem.id ?? idx)
          if (!activeKey.value.includes(panelKey)) {
            activeKey.value = [...activeKey.value, panelKey]
          }
        }
      })
      return
    }

    if (!formRef2Data?.cluster?.length) {
      onlyMessage($t('Detail.index.258513-64'), 'error')
      return
    }

    if (currentGen !== sessionGeneration) return

    const { configuration } = formRef2Data.cluster[0]
    const payload = shareCluster.value
      ? { ...formData.value, configuration }
      : { ...formData.value, ...dynamicValidateForm }

    const resp: any = isCreateMode.value
      ? await save(payload)
      : await update({ ...payload, id: id.value })

    if (currentGen !== sessionGeneration) return

    if (resp?.success === true || (resp?.status === 200 && resp?.success !== false)) {
      onlyMessage($t('Detail.index.258513-65'), 'success')
      const sourceId = route.query?.sourceId as string | undefined
      const isExternalTab = Boolean((window as any).onTabSaveSuccess && sourceId)

      onBack(resp, {
        onBefore: () =>
          resp?.result?.id
            ? start(resp.result.id)
                .then(() => true)
                .catch(() => false)
            : Promise.resolve(true),
      })

      if (isExternalTab && resp?.result?.id) {
        start(resp.result.id)
          .catch(() => {})
          .finally(() => {
            ;(window as any).onTabSaveSuccess(sourceId, resp)
            setTimeout(() => window.close(), 300)
          })
      } else {
        handleBackToList()
      }
    } else {
      onlyMessage(resp?.message || $t('Type.network.operationFailed'), 'error')
    }
  } catch (error: any) {
    // 忽略表单字段校验错误（表单项已展示提示），仅提示接口异常
    if (!error?.errorFields) {
      onlyMessage(error?.message || $t('Type.network.operationFailed'), 'error')
    }
  } finally {
    if (currentGen === sessionGeneration) {
      saving.value = false
    }
  }
}

const getSupports = async (signal?: AbortSignal) => {
  try {
    const res: any = await supports({ signal })
    if (signal?.aborted) return
    if (res?.status === 200 || res?.success) {
      const list = Array.isArray(res.result) ? res.result : []
      const queryTypeArr = networkTypeQuery.value.includes(',')
        ? networkTypeQuery.value.split(',')
        : null
      typeOptions.value = list
        .filter((item: any) => (queryTypeArr ? queryTypeArr.includes(item.id) : true))
        .map((item: any) => ({
          label: item.name,
          value: item.id,
        }))
      if (
        typeOptions.value.length > 0 &&
        !typeOptions.value.every((item) => item.value === 'UDP') &&
        !networkTypeQuery.value &&
        isCreateMode.value &&
        !formData.value.type
      ) {
        formData.value.type = typeOptions.value[0].value
      }
    }
  } catch {
    // 忽略取消或降级保留当前选项
  }
}

const getCertificates = async (signal?: AbortSignal) => {
  try {
    const resp: any = await certificates(
      { paging: false, sorts: [{ name: 'createTime', order: 'desc' }] },
      { signal },
    )
    if (signal?.aborted) return
    if (resp?.success && Array.isArray(resp.result)) {
      certIdOptions.value = resp.result.map((i: any) => ({
        value: i.id,
        label: i.name,
      }))
    }
  } catch {
    // 忽略证书列表加载异常
  }
}

const getResourcesCurrent = async (signal?: AbortSignal) => {
  try {
    const resp: any = await allResources({ signal })
    if (signal?.aborted) return
    if (resp?.status === 200 || resp?.success) {
      _typeStore.setConfigRef(resp.result || [])
      const clusterNodeId = resp.result?.[0]?.clusterNodeId
      if (clusterNodeId) {
        const nextResources = cloneDeep(resourcesClusters.value || {})
        nextResources[clusterNodeId] = resp.result
        _typeStore.setResourcesClusters(nextResources)
      }
      getPortOptions(resp.result)
    }
  } catch {
    // 忽略取消或网络异常
  }
}

const getResourcesClusters = async (signal?: AbortSignal) => {
  try {
    const resp: any = await resourceClusters({ signal })
    if (signal?.aborted) return
    if (resp?.status === 200 || resp?.success) {
      const list = Array.isArray(resp.result) ? resp.result : []
      configClustersList.value = list
      const nextTagList: Array<{ label: string; value: string }> = []
      const nextTagValueObj: Record<string, Array<{ value: string }>> = {}

      list.forEach((item: any) => {
        const tags = item?.tags
        if (!tags || typeof tags !== 'object') return
        Object.keys(tags).forEach((key) => {
          if (!nextTagList.some((val) => val.value === key)) {
            nextTagList.push({ label: key, value: key })
          }
          if (!nextTagValueObj[key]) {
            nextTagValueObj[key] = [{ value: tags[key] }]
          } else if (!nextTagValueObj[key].some((val) => val.value === tags[key])) {
            nextTagValueObj[key].push({ value: tags[key] })
          }
        })
      })
      tagList.value = nextTagList
      tagValueObj.value = nextTagValueObj
    }
  } catch {
    // 忽略取消或网络异常
  }
}

const resetFormSession = () => {
  formData.value = cloneDeep(FormStates)
  shareCluster.value = true
  loadedRecord.value = null
  detailError.value = false
  detailNotFound.value = false
  dynamicValidateForm.cluster = [{ ...cloneDeep(FormStates2), id: '1', index: 1 }]
  activeKey.value = ['1']

  let initialType = networkTypeQuery.value
  if (initialType.includes(',')) {
    initialType = initialType.split(',')[0]
  }
  if (initialType) {
    formData.value.type = initialType
    dynamicValidateForm.cluster[0].configuration.host = '0.0.0.0'
    if (initialType === 'MQTT_CLIENT' && isNoCommunity) {
      formData.value.shareCluster = false
      changeShareCluster(false)
    }
    if (initialType === 'TCP_SERVER') {
      void loadTcpTypescriptHints()
    }
  } else if (typeOptions.value.length > 0 && isCreateMode.value) {
    formData.value.type = typeOptions.value[0].value
  }
}

const loadDetail = async () => {
  const targetId = id.value
  if (targetId === ':id') {
    detailLoading.value = false
    detailReady.value = true
    return
  }

  const currentGen = ++sessionGeneration
  detailController?.abort()
  detailController = new AbortController()
  const { signal } = detailController

  detailLoading.value = true
  detailError.value = false
  detailNotFound.value = false
  detailReady.value = false

  try {
    const resp: any = await detail(targetId, { signal })
    if (currentGen !== sessionGeneration || signal.aborted) return

    if (resp?.success === true || (resp?.status === 200 && resp?.result)) {
      const result: any = resp.result
      if (!result) {
        detailNotFound.value = true
        return
      }
      loadedRecord.value = result
      const { configuration, cluster } = result
      formData.value = {
        ...cloneDeep(FormStates),
        ...result,
        i18nMessages: result.i18nMessages || {},
      }
      shareCluster.value = Boolean(result.shareCluster)

      if (result.shareCluster) {
        dynamicValidateForm.cluster = [
          {
            ...cloneDeep(FormStates2),
            id: '1',
            index: 1,
            configuration: {
              ...cloneDeep(Configuration),
              ...(configuration || {}),
              parserConfiguration: {
                ...cloneDeep(ParserConfiguration),
                ...(configuration?.parserConfiguration || {}),
              },
            },
          },
        ]
        activeKey.value = ['1']
      } else {
        const normalized = Array.isArray(cluster)
          ? cluster.map((item: any, idx: number) => ({
              ...cloneDeep(FormStates2),
              ...item,
              id: String(item?.id ?? idx + 1),
              index: idx + 1,
              configuration: {
                ...cloneDeep(Configuration),
                ...(item?.configuration || {}),
                parserConfiguration: {
                  ...cloneDeep(ParserConfiguration),
                  ...(item?.configuration?.parserConfiguration || {}),
                },
              },
            }))
          : []
        dynamicValidateForm.cluster = normalized
        activeKey.value = normalized.length ? [String(normalized[0].id)] : []
      }

      if (result.type === 'TCP_SERVER') {
        void loadTcpTypescriptHints()
      }
      detailReady.value = true
    } else if (resp?.status === 404 || resp?.code === 'not_found') {
      detailNotFound.value = true
    } else {
      detailError.value = true
    }
  } catch (error: any) {
    if (currentGen !== sessionGeneration || signal.aborted) return
    if (error?.response?.status === 404 || error?.status === 404) {
      detailNotFound.value = true
    } else {
      detailError.value = true
    }
  } finally {
    if (currentGen === sessionGeneration && !signal.aborted) {
      detailLoading.value = false
    }
  }
}

// 只读查看态 KV 数据（兼容直达 ?view=true）
const readonlyBasicItems = computed(() => {
  const rec = loadedRecord.value || formData.value
  const items = [
    {
      label: $t('Type.index.196842-1'),
      value: getNetworkTypeDisplayName(rec) || formData.value.type || '—',
    },
  ]
  if (isNoCommunity) {
    items.push({
      label: $t('Type.index.196842-6'),
      value: formData.value.shareCluster
        ? $t('Type.index.196842-3')
        : `${$t('Type.index.196842-4')} (${$t('Type.network.nodesCount', [dynamicValidateForm.cluster.length])})`,
    })
  }
  items.push({
    label: $t('Detail.index.258513-62'),
    value: getI18nText(rec, 'description') || formData.value.description || '—',
  })
  return items
})

const buildReadonlyEndpointItems = (cfg: Record<string, any> | undefined) => {
  const c = cfg || {}
  if (formData.value.type === 'MQTT_CLIENT') {
    return [
      { label: $t('Detail.index.258513-24'), value: c.remoteHost || '—', mono: true },
      { label: $t('Detail.index.258513-26'), value: c.remotePort ?? '—', mono: true },
      { label: 'Client ID', value: c.clientId || '—', mono: true },
      { label: $t('Detail.index.258513-33'), value: c.topicPrefix || '—', mono: true },
    ]
  }
  return [
    { label: $t('Detail.index.258513-13'), value: c.host || '—', mono: true },
    { label: $t('Detail.index.258513-15'), value: c.port ?? '—', mono: true },
    { label: $t('Detail.index.258513-18'), value: c.publicHost || '—', mono: true },
    { label: $t('Detail.index.258513-21'), value: c.publicPort ?? '—', mono: true },
  ]
}

const readonlySharedItems = computed(() =>
  buildReadonlyEndpointItems(dynamicValidateForm.cluster[0]?.configuration),
)

const readonlyClusterGroups = computed(() =>
  dynamicValidateForm.cluster.map((cluster, idx) => ({
    key: String(cluster.id ?? idx),
    title: formatClusterHeader(cluster, idx),
    items: buildReadonlyEndpointItems(cluster.configuration),
  })),
)

const readonlySecurityItems = computed(() => {
  const cfg = dynamicValidateForm.cluster[0]?.configuration
  const secure = Boolean(cfg?.secure)
  const certLabel =
    certIdOptions.value.find((opt) => opt.value === cfg?.certId)?.label || cfg?.certId || '—'
  const items = [
    {
      label: $t('Detail.index.258513-40'),
      value: secure ? $t('Detail.index.258513-41') : $t('Detail.index.258513-42'),
    },
    {
      label: $t('Detail.index.258513-43'),
      value: secure ? certLabel : '—',
    },
  ]
  if (formData.value.type === 'TCP_SERVER' && cfg?.parserType) {
    const parserText =
      parserTypeOptions.value.find((opt) => opt.value === cfg.parserType)?.label || cfg.parserType
    items.push({
      label: $t('Detail.index.258513-47'),
      value: parserText,
    })
  }
  return items
})

watch(
  () => formData.value.shareCluster,
  (value) => {
    const first = dynamicValidateForm.cluster[0]
    if (value && first?.configuration && !first.configuration.host) {
      first.configuration.host = '0.0.0.0'
    }
  },
  { immediate: true },
)

watch(
  () => shareCluster.value,
  (value) => {
    formData.value.shareCluster = value
    if (value) {
      getPortOptions(configRef.value)
    } else {
      portOptionsIndex.value[0] = []
    }
  },
  { immediate: true },
)

// 详情类型和资源可能以任意顺序回填，共享端口必须基于最新的两者重算。
watch([() => formData.value.type, configRef], () => {
  if (shareCluster.value) {
    getPortOptions(configRef.value)
  }
})

// 切换路由 :id 时严格重置会话状态，避免旧对象残留串台
watch(
  () => [id.value, networkTypeQuery.value],
  () => {
    sessionGeneration++
    saving.value = false
    resetFormSession()
    if (!isCreateMode.value) {
      void loadDetail()
    } else {
      detailLoading.value = false
      detailReady.value = true
    }
  },
  { immediate: true },
)

onMounted(() => {
  metaController = new AbortController()
  const { signal } = metaController
  void getSupports(signal)
  void getCertificates(signal)
  if (isNoCommunity) {
    void getResourcesClusters(signal)
  }
  void getResourcesCurrent(signal)
  if (typeof window !== 'undefined') {
    window.addEventListener('jetlinks-theme-style-changed', handleThemeChange)
  }
})

onBeforeUnmount(() => {
  sessionGeneration++
  detailController?.abort()
  metaController?.abort()
  if (typeof window !== 'undefined') {
    window.removeEventListener('jetlinks-theme-style-changed', handleThemeChange)
  }
})
</script>

<style lang="less" scoped>
.network-detail-page {
  min-width: 0;
}

.network-detail-page__alert {
  flex: none;
  margin: var(--space-4) var(--space-6) 0;
}

.network-detail-page__body {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--space-5) var(--space-6) var(--space-7);
}

.network-detail-page__container {
  width: 100%;
  max-width: 75rem;
  margin: 0 auto;
}

.network-detail-page__not-found {
  padding: var(--space-10) 0;
}

.network-detail__section {
  padding-bottom: var(--space-5);
  margin-bottom: var(--space-5);
  border-bottom: 1px solid var(--line);

  &:last-child {
    border-bottom: 0;
    margin-bottom: 0;
    padding-bottom: 0;
  }
}

.network-detail__section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);

  .network-detail__section-title {
    margin-bottom: 0;
  }
}

.network-detail__section-title {
  margin: 0 0 var(--space-4);
  font-size: var(--fs-15);
  font-weight: 600;
  color: var(--text-color);
}

.network-detail__help-icon {
  margin-left: var(--space-1);
  color: var(--text-color-muted);
}

.network-detail__full-width {
  width: 100%;
}

.network-detail__empty-cluster {
  padding: var(--space-4);
  margin-bottom: var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--r-5);
  background: var(--bg-subtle);
}

.network-detail__cluster-item {
  margin-bottom: var(--space-4);

  &:last-child {
    margin-bottom: 0;
  }
}

.network-detail__sub-panel {
  padding: var(--space-4) var(--space-4) 0;
  margin-bottom: var(--space-4);
  border-radius: var(--r-5);
  background: var(--bg-subtle);
  border: 1px solid var(--line);
}

.network-detail__editor-box {
  width: 100%;
  height: 360px;
  border-radius: var(--r-5);
  overflow: hidden;
  border: 1px solid var(--line-strong);
}

.cluster-collapse {
  border-radius: var(--r-5);
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  overflow: hidden;

  :deep(.ant-collapse-header-text) {
    flex: 1;
    min-width: 0;
  }

  :deep(.ant-collapse-content-box) {
    background: var(--bg);
    border-top: 1px solid var(--line);
  }
}

.collapse-panel {
  background: transparent;

  :deep(.ant-collapse-header) {
    display: none;
  }

  :deep(.ant-collapse-content-box) {
    padding: 0;
  }
}

.collapse-header {
  font-family: var(--font-mono);
  font-size: var(--fs-13);
  font-weight: 600;
  color: var(--text-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.network-detail-page__footer {
  flex: none;
  padding: var(--space-3) var(--space-6);
  border-top: 1px solid var(--line);
  background: var(--bg);
}

.network-detail-page__footer-inner {
  width: 100%;
  max-width: 75rem;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-3);
}

/* Read-only view styling (when directly opening ?view=true) */
.network-readonly__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  margin-bottom: var(--space-6);
  padding-bottom: var(--space-4);
  border-bottom: 1px solid var(--line);
}

.network-readonly__title-group {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.network-readonly__avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: var(--r-5);
  background: var(--bg-control);
  color: var(--text-color);
  font-family: var(--font-mono);
  font-size: var(--fs-13);
  font-weight: 700;

  &.is-mqtt {
    background: var(--color-link-soft);
    color: var(--color-link-hover);
  }
  &.is-http {
    background: var(--success-bg);
    color: var(--success);
  }
  &.is-ws {
    background: var(--warning-bg);
    color: var(--warning);
  }
}

.network-readonly__meta {
  min-width: 0;
}

.network-readonly__title-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.network-readonly__title {
  margin: 0;
  font-size: var(--fs-18);
  font-weight: 600;
  color: var(--text-color);
}

.network-readonly__id {
  margin-top: 2px;
  font-family: var(--font-mono);
  font-size: var(--fs-12);
  color: var(--text-color-muted);
}

.network-readonly__surface {
  padding: var(--space-4);
  border-radius: var(--r-5);
  background: var(--bg-subtle);
}

.network-readonly__clusters {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.network-readonly__cluster-title {
  margin-bottom: var(--space-3);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: var(--fs-12);
  font-weight: 600;
  color: var(--text-color-secondary);
}

@media (max-width: 1120px) {
  .network-detail-page__body {
    padding: var(--space-4);
  }

  .network-detail-page__footer {
    padding: var(--space-3) var(--space-4);
  }
}
</style>
