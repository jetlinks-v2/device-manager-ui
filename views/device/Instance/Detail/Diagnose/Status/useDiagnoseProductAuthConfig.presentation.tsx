/** @jsxImportSource vue */
import DiagnosticHint from './DiagnosticHint'
import { Button } from 'ant-design-vue'
import PermissionButton from '@jetlinks-web-core/components/PermissionButton'
import i18n from '@jetlinks-web-core/locales'

export function renderMissingProductAuthentication({
  openConfiguration,
  confirmConfiguration,
}: {
  openConfiguration: () => unknown
  confirmConfiguration: () => unknown
}) {
  return (
    <div>
      <DiagnosticHint>
        <span>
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
        </span>
      </DiagnosticHint>
    </div>
  )
}
export function renderProductAuthenticationWarning({
  inspectConfiguration,
  item,
  confirmConfiguration,
}: {
  inspectConfiguration: () => unknown
  item: { name?: string }
  confirmConfiguration: () => unknown
}) {
  return (
    <div>
      <DiagnosticHint>
        <span>
          {i18n.global.t('Status.index.565893-16')}
          <Button type="link" style={{ padding: 0 }} onClick={inspectConfiguration}>
            {i18n.global.t('Status.index.565893-17')}
          </Button>
          {i18n.global.t('Status.index.565893-45', [item.name])}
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
        </span>
      </DiagnosticHint>
    </div>
  )
}
