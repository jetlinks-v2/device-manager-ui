<template>
<SectionCard
          class="iot-card-detail__section"
          icon="CreditCardOutlined"
          :title="$t('IotCard.index.369962-0')"
        >
          <template #actions>
            <j-permission-button
              type="link"
              hasPermission="iot-card/CardManagement:update"
              @click="emit('edit')"
            >
              <AIcon type="EditOutlined" />
              {{ $t('IotCard.index.369962-1') }}
            </j-permission-button>
          </template>
          <a-descriptions class="iot-card-detail__descriptions" size="small" :column="3" bordered>

            <a-descriptions-item :label="$t('IotCard.index.369962-2')">{{
                detail.id
              }}</a-descriptions-item>
            <a-descriptions-item label="ICCID">{{
                detail.iccId
              }}</a-descriptions-item>
            <a-descriptions-item :label="$t('IotCard.index.369962-3')">{{
                detail.deviceName
              }}</a-descriptions-item>
            <a-descriptions-item :label="$t('IotCard.index.369962-4')">{{
                platformTypeList.find(
                  (item) =>
                    item.value ===
                    detail.operatorName,
                )?.label || detail.operatorName
              }}</a-descriptions-item>
            <a-descriptions-item :label="$t('IotCard.index.369962-5')">{{
                detail.platformConfigName
              }}</a-descriptions-item>
            <a-descriptions-item :label="$t('IotCard.index.369962-6')">{{
                OperatorList.find(
                  (item) =>
                    item.value === detail.operatorName,
                )?.label || detail.operatorName
              }}</a-descriptions-item>
            <a-descriptions-item :label="$t('Detail.index.427958-7')">{{
                detail.comboType?.text || "--"
              }}
            </a-descriptions-item>
            <a-descriptions-item :label="$t('IotCard.index.369962-8')">{{
                detail.activationDate
                  ? dayjs(detail.activationDate).format(
                    'YYYY-MM-DD HH:mm:ss',
                  )
                  : ''
              }}</a-descriptions-item>
            <a-descriptions-item :label="$t('IotCard.index.369962-9')">{{
                detail.updateTime
                  ? dayjs(detail.updateTime).format(
                    'YYYY-MM-DD HH:mm:ss',
                  )
                  : ''
              }}</a-descriptions-item>
            <a-descriptions-item :label="$t('IotCard.index.369962-10')">
              <template v-if="detail.comboType?.value === 'pool'">
                {{
                  detail.poolTotalFlow ? detail.poolTotalFlow.toFixed(2) + " M" : "0 M"
                }}
              </template>
              <template v-else>
                {{
                  detail.totalFlow ? detail.totalFlow.toFixed(2) + " M" : "0 M"
                }}
              </template>
            </a-descriptions-item>
            <a-descriptions-item :label="$t('IotCard.index.369962-11')">{{
                detail.usedFlow
                  ? detail.usedFlow.toFixed(2) + ' M'
                  : '0 M'
              }}</a-descriptions-item>
            <a-descriptions-item :label="$t('IotCard.index.369962-12')">
              <template v-if="detail.comboType?.value === 'pool'">
                {{
                  detail.poolResidualFlow
                      ? detail.poolResidualFlow.toFixed(2) + " M"
                      : "0 M"
                }}
              </template>
              <template v-else>
                {{
                  detail.residualFlow
                      ? detail.residualFlow.toFixed(2) + " M"
                      : "0 M"
                }}
              </template>
            </a-descriptions-item>
            <a-descriptions-item :label="$t('Detail.index.427958-13')">
              {{ detail?.cardState?.text }}
              <span v-if="deactivateData.show" class="iot-card-detail__status-tip">
                  <a-tooltip :title="deactivateData.tip">
                    <AIcon class="iot-card-detail__status-tip-icon" type="ExclamationCircleOutlined" />
                  </a-tooltip>
                </span>
            </a-descriptions-item>
            <a-descriptions-item :label="$t('Detail.index.427958-14')">
              <div class="iot-card-detail__status">
                <div class="iot-card-detail__status-value">
                  {{ detail?.cardStateType?.text }}
                </div>
                <div
                    class="iot-card-detail__status-error"
                    v-if="detail?.syncCardStatus?.value === 'failed'"
                >
                  <AIcon type="ExclamationCircleFilled"/>
                  <j-ellipsis>{{ detail?.errorMessage }}</j-ellipsis>
                </div>
              </div>
            </a-descriptions-item>
            <a-descriptions-item>
              <template #label>
                <div>
                  {{ $t("Detail.index.427958-25") }}
                  <a-tooltip>
                    <template #title>{{
                        $t("Detail.index.427958-26")
                      }}
                    </template>
                    <AIcon type="QuestionCircleOutlined"></AIcon>
                  </a-tooltip>
                </div>
              </template>
              {{ detail?.syncCardStatus?.text }}
            </a-descriptions-item>
            <a-descriptions-item :label="$t('Detail.index.427958-27')">
              <div class="iot-card-detail__status">
                <div class="iot-card-detail__status-value">
                  <template v-if="detail.flowError === true">
                    {{ $t('CardManagement.index.427944-19') }}
                  </template>
                  <template v-else-if="detail.flowError === false">
                    {{ $t('CardManagement.index.427944-50') }}
                  </template>
                  <template v-else>
                    {{$t('CardManagement.index.427944-18')}}
                  </template>
                </div>
                <div
                    class="iot-card-detail__status-error"
                    v-if="detail?.flowError"
                >
                  <AIcon type="ExclamationCircleFilled"/>
                  <j-ellipsis>{{ detail?.flowErrorMessage }}</j-ellipsis>
                </div>
              </div>
            </a-descriptions-item>
            <a-descriptions-item :label="$t('Detail.index.427958-32')">
              <a @click="emit('pool')">{{ detail.poolAlias || detail.poolName }}</a>
            </a-descriptions-item>
            <a-descriptions-item :label="$t('Detail.index.427958-28')">
              <j-ellipsis>
                {{
                  marks[0]?.longitude &&marks[0]?.latitude ? `${marks[0]?.location}` : '--'
                }}
              </j-ellipsis>
            </a-descriptions-item>
            <a-descriptions-item :label="$t('IotCard.index.369962-15')">{{
                detail?.describe
              }}</a-descriptions-item>
          </a-descriptions>
        </SectionCard>
</template>
<script setup lang="ts">
import dayjs from 'dayjs'
import { useI18n } from 'vue-i18n'
import { OperatorList, platformTypeList } from './data'
import type { IotNetworkCard, IotCardLocation } from './iotCardTypes'
defineProps<{ detail: IotNetworkCard; deactivateData: { show: boolean; tip: string }; marks: IotCardLocation[] }>()
const emit = defineEmits<{ edit: []; pool: [] }>()
const { t: $t } = useI18n()
</script>
<style scoped lang="less" src="./iotCardDetail.less"></style>
