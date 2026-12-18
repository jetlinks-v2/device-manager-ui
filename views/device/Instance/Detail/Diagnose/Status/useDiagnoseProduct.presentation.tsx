/** @jsxImportSource vue */
import DiagnosticHint from './DiagnosticHint'
import PermissionButton from '@jetlinks-web-core/components/PermissionButton'
import i18n from '@jetlinks-web-core/locales'

export function renderInactiveProduct({ activateProduct }: { activateProduct: () => unknown }) {
  return (
    <div>
      <DiagnosticHint>
        <span>
          {i18n.global.t('Status.index.565893-32')}
          <PermissionButton
            hasPermission="device/Product:action"
            type="link"
            style={{ padding: 0 }}
            popConfirm={{
              title: i18n.global.t('Status.index.565893-5'),
              onConfirm: activateProduct,
            }}
          >
            {i18n.global.t('Status.index.565893-7')}
          </PermissionButton>
          {i18n.global.t('Status.index.565893-33')}
        </span>
      </DiagnosticHint>
    </div>
  )
}
