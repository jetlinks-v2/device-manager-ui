# Wave 3D 配置字典与孤立组件消费核验

## `useIot2DeviceTypeMeta.ts`

`views/device/shared/device-library/composables/useIot2DeviceTypeMeta.ts` 是无 Vue 响应式状态的 i18n 元数据配置字典。它只导入类型和 core locale，导出的 `Record`、选项数组、fallback 与元数据读取函数没有 API、Store、DOM 或副作用。带翻译的 label 使用 getter 读取 `i18n.global.t`，因此保持现有导出形状即可支持语言切换。

真实消费者核验结果如下。

- `views/device/shared/device-library/data/productTemplates.mock.ts` 使用类型元数据。
- `views/device/shared/standard-model/useStandardThingModelView.ts` 使用 `useIot2DeviceTypeMeta` 的物模型访问、数据类型、事件级别和调用模式元数据。
- `views/device/shared/device-library/hooks/useIot2DeviceTypeMeta.ts` 是历史公开转出入口，保留不删除。
- `register.ts`、路由映射、`import.meta.glob`、宿主、Core、Edge 与其他模块均未发现额外运行时深导入。配置字典继续归 `views/device/shared/device-library/composables`，无需制造新的 Utils 薄壳。

## 两组组件与 Hook

| 入口 | 静态/动态消费核验 | 处置 |
| --- | --- | --- |
| `IotDeviceConnectionTab.vue` + `useIotDeviceConnectionTab.ts` | 组件只在自身 SFC 中直接消费 Hook。全仓静态 import、动态 import、`import.meta.glob`、`register.ts`、路由映射、字符串组件名、插件注册、Core、Edge 和测试均未发现第二个运行时消费者。文档和架构报告中的“0 个运行时调用者”是治理记录，不是运行时入口 | 保留 SFC、Hook、样式和现有 props 兼容。它是已注册详情入口候选，不能凭零引用删除 |
| `IotDevicePropertyCardsTab.vue` + `useIotDevicePropertyCards.ts` | SFC 直接组合 Hook。测试 `devicePropertyDetailModal.test.mjs` 通过真实编译路径加载它，README 和治理清单保留其消费说明。未发现跨模块深导入、动态注册或字符串注册 | 保留组件与 Hook，保留历史公开路径和展示契约 |

核验命令覆盖 `rg` 静态 import、`import()`、`import.meta.glob`、`register.ts`、`index.ts`、路由和跨模块路径。两个组件均无安全删除边界，本批不移除、不改名、不迁移。
