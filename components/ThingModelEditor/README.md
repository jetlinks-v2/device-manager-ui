# ThingModelEditor

从 `@device-manager-ui/components/ThingModelEditor` 导入。组件内置属性、功能、事件和标签的编辑表面；宿主切换 `context.kind`，无需再提供字段或类型参数表单。

- `v-model:dataSource` 同步当前类别的完整草稿，`columns` 接收既有物模型校验规则。
- `context` 描述产品/设备、对象范围、只读、插入/更新权限及既有标识；可提供 `sourceOptions` 和 `unitOptions`。组件不读取产品/设备 store，不发请求。
- `validate()` 校验所有草稿并返回可序列化记录，失败定位相应条目；服务端成功后用 `accept(snapshot)` 更新已保存基线。传入请求发起时的草稿快照可保留请求期间的继续编辑。
- `replace(rows)` 用于导入，仍属于未保存草稿；`discard()` 放弃草稿并同步宿主。对象或类别切换隔离草稿，同一对象的外部更新不会覆盖本地修改。
- `toolbar` 承载宿主保存/导入操作；`source-settings` 和 `actions` 分别组合原有来源规则及协议扩展、指标等业务能力。`type/source/default` 插槽只供实际需要替换默认呈现的宿主使用。

默认是阅读摘要，激活后名称、类型及来源在原位置编辑，参数区就近展开。窄容器中的类型/来源控件放入单列参数区；未确认的草稿不会因收起或尺寸变化丢失。名称/翻译复用 `I18nTextEditable`，说明复用 `I18nTextField`，整项表面及收起策略复用公开 `InlineEditSurface`，类型参数复用 Metadata 组件。首次 Esc 属于正在编辑的字段或候选菜单，之后才收起条目；最终保存交给宿主。

列表在同一边界内区分列头、浅底分组标题与白底数据行，活动行与参数区保持连续关系。局部 Ant Design `ConfigProvider` 使用 `middle` 尺寸，主要按钮、名称输入、类型/来源选择和参数表单保持同一控件高度；配置区以标签、对齐和分隔线组织，窄容器改为上下排列。宿主 toolbar/actions 插槽沿用同一尺寸上下文。

列表共用一处列头，参数区通过 `InlineEditSurface` 的 `expand` 模式参与正常文档流，与阅读行形成连续表面。顶部搜索在 250ms 停止输入后匹配名称、标识、分组及其翻译；清空立即恢复，过滤不卸载编辑器、不改变完整数据与保存范围。筛选期间禁用拖动和键盘排序，避免隐藏条目的顺序被误改。单位阅读摘要与选择器沿用 `context.unitOptions` 的标签，未知自定义单位保留原文，不把标签写回单位标识。

顺序、分组和星标分别使用原模型数组、`expands.groupId/groupName` 与 `expands.isKeyMetric`。只读不显示排序控件；继承字段不可移动，设备扩展可跨组拖动。空分组只存在于草稿，直到拥有成员才随物模型持久化。
