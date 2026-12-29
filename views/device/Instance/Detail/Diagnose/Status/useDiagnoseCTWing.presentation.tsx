/** @jsxImportSource vue */
import { Button } from 'ant-design-vue'
import styles from './index.module.less'
import PermissionButton from '@jetlinks-web-core/components/PermissionButton'
import i18n from '@jetlinks-web-core/locales'

export function renderCTWingConfigurationWarning({
  inspectConfiguration,
  confirmConfiguration,
}: {
  inspectConfiguration: () => unknown
  confirmConfiguration: () => unknown
}) {
  return (
    <div>
      <div class={styles.infoItem}>
        {i18n.global.t('Status.index.565893-16')}
        <Button type="link" style={{ padding: 0 }} onClick={inspectConfiguration}>
          {i18n.global.t('Status.index.565893-17')}
        </Button>
        {i18n.global.t('Status.index.565893-54')}
        <PermissionButton
          type="link"
          style={{ padding: 0 }}
          popConfirm={{
            title: i18n.global.t('Status.index.565893-19'),
            onConfirm: confirmConfiguration,
          }}
        >
          {i18n.global.t('Status.index.565893-20')}
        </PermissionButton>
      </div>
    </div>
  )
}
export function renderMissingCTWingConfiguration({
  openConfiguration,
  confirmConfiguration,
}: {
  openConfiguration: () => unknown
  confirmConfiguration: () => unknown
}) {
  return (
    <div>
      <div class={styles.infoItem}>
        {i18n.global.t('Status.index.565893-42')}
        <Button type="link" style={{ padding: 0 }} onClick={openConfiguration}>
          {i18n.global.t('Status.index.565893-43')}
        </Button>
        {i18n.global.t('Status.index.565893-44')}
        <PermissionButton
          type="link"
          style={{ padding: 0 }}
          popConfirm={{
            title: i18n.global.t('Status.index.565893-19'),
            onConfirm: confirmConfiguration,
          }}
        >
          {i18n.global.t('Status.index.565893-20')}
        </PermissionButton>
      </div>
    </div>
  )
}
