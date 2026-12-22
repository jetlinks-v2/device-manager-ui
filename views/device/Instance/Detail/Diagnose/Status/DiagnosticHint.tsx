/** @jsxImportSource vue */
import { defineComponent } from 'vue'
import { Badge } from 'ant-design-vue'
import styles from './index.module.less'
export default defineComponent({
  name: 'DiagnosticHint',
  setup(_, { slots }) {
    return () => (
      <div class={styles.infoItem}>
        <Badge status="default" text={slots.default?.()} />
      </div>
    )
  },
})
