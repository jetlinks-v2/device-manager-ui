/** @jsxImportSource vue */
import DiagnosticHint from './DiagnosticHint'
import { Button } from 'ant-design-vue'
import PermissionButton from '@jetlinks-web-core/components/PermissionButton'
import i18n from '@jetlinks-web-core/locales'

export function renderMissingParentDevice({ selectParent }: { selectParent: () => unknown }) {
  return (
    <div>
      <DiagnosticHint>
        <span>
          {i18n.global.t('Status.index.565893-25')}
          <Button type="link" style={{ padding: 0 }} onClick={selectParent}>
            {i18n.global.t('Status.index.565893-26')}
          </Button>
          {i18n.global.t('Status.index.565893-27')}
        </span>
      </DiagnosticHint>
    </div>
  )
}
export function renderInactiveParentDevice({ activateParent }: { activateParent: () => unknown }) {
  return (
    <div>
      <DiagnosticHint>
        <span>
          {i18n.global.t('Status.index.565893-28')}
          <PermissionButton
            hasPermission="device/Product:action"
            type="link"
            style={{ padding: 0 }}
            popConfirm={{
              title: i18n.global.t('Status.index.565893-5'),
              onConfirm: activateParent,
            }}
          >
            {i18n.global.t('Status.index.565893-7')}
          </PermissionButton>
        </span>
      </DiagnosticHint>
    </div>
  )
}
export function renderOfflineParentDevice({}: {}) {
  return (
    <div>
      <DiagnosticHint>
        <span>{i18n.global.t('Status.index.565893-29')}</span>
      </DiagnosticHint>
    </div>
  )
}
