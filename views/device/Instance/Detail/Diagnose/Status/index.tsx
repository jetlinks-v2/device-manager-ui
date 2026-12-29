/** @jsxImportSource vue */
import { diagnosticPresentations } from './diagnosticPresentations'
import { unref } from 'vue'
import { Button, Space } from 'ant-design-vue'
import TitleComponent from '@jetlinks-web-core/components/TitleComponent/index.vue'
import styles from './index.module.less'
import { TextColorMap, StatusMap } from './util'
import { PropType } from 'vue'
import { map } from 'lodash-es'
import DiagnosticAdvice from './DiagnosticAdvice'
import ManualInspection from './ManualInspection'
import BindParentDevice from '../../components/BindParentDevice/index.vue'
import i18n from '@jetlinks-web-core/locales'
import { defineComponent } from 'vue'
import { useDiagnosticWorkspace } from './useDiagnosticWorkspace'
import { useDiagnosticRecovery } from './useDiagnosticRecovery'
import type { DiagnosticProps } from './diagnostic.types'
const Status = defineComponent({
  props: { providerType: { type: String as PropType<DiagnosticProps['providerType']>, default: undefined } },
  emits: ['percentChange', 'countChange', 'stateChange'],
  setup(props, { emit }) {
    const context = useDiagnosticWorkspace(props, emit, diagnosticPresentations)
    const {
      status,
      device,
      artificialVisible,
      artificialData,
      diagnoseVisible,
      diagnoseData,
      bindParentVisible,
      list,
      handleSearch,
      acceptManualInspection,
    } = context
    const { recoverDevice, bindParent } = useDiagnosticRecovery(context)
    return () => (
      <div class={styles['statusBox']}>
        <div class={styles['statusHeader']}>
          <TitleComponent data={i18n.global.t('Status.index.565893-66')} />
          <Space>
            {status.value === 'finish' && unref(device).state?.value !== 'online' && (
              <Button type="primary" onClick={recoverDevice}>
                {i18n.global.t('Status.index.565893-67')}
              </Button>
            )}
            <Button
              onClick={() => {
                handleSearch()
              }}
            >
              {i18n.global.t('Status.index.565893-68')}
            </Button>
          </Space>
        </div>
        <div class={styles['statusContent']}>
          {list.value.map((item) => (
            <div key={item.key} class={styles['statusItem']}>
              <div class={styles['statusLeft']}>
                <div class={styles['statusImg']}>
                  <img
                    style={{ height: 32 }}
                    class={item.status === 'loading' ? styles.loading : {}}
                    src={StatusMap.get(item.status)}
                  />
                </div>
                <div class={styles['statusContext']}>
                  <div class={styles.statusTitle}>{item?.name}</div>
                  <div class={styles.statusDesc}>{item.desc}</div>
                  <div class={styles.info}>{item?.info}</div>
                </div>
              </div>
              <div class={styles['statusRight']} style={{ color: TextColorMap.get(item.status) }}>
                {item?.text}
              </div>
            </div>
          ))}
        </div>
        {diagnoseVisible.value && (
          <DiagnosticAdvice
            data={diagnoseData.value}
            onClose={() => {
              diagnoseVisible.value = false
            }}
          />
        )}
        {artificialVisible.value && (
          <ManualInspection
            data={artificialData.value}
            onClose={() => {
              artificialVisible.value = false
            }}
            onSave={acceptManualInspection}
          />
        )}
        {bindParentVisible.value && (
          <BindParentDevice
            data={device.value}
            onCancel={() => {
              bindParentVisible.value = false
            }}
            onOk={bindParent}
          />
        )}
      </div>
    )
  },
})
export default Status
