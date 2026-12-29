/** @jsxImportSource vue */
import DiagnosticHint from './DiagnosticHint'
import PermissionButton from '@jetlinks-web-core/components/PermissionButton'
import i18n from '@jetlinks-web-core/locales'

export function renderBoundInactiveParentDevice({ activateParent }: { activateParent: () => unknown }) {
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
export function renderBoundOfflineParentDevice({}: {}) {
  return (
    <div>
      <DiagnosticHint>
        <span>{i18n.global.t('Status.index.565893-29')}</span>
      </DiagnosticHint>
    </div>
  )
}
