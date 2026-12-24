# 产品管理

## SaaS 产品维护

SaaS 复用产品列表与详情，产品由运营端设备库通过既有设备添加流程自动创建。运行时菜单包含产品管理入口；已有环境更新后需同步菜单并授予查看权限。

通过 `isProjectRuntime()` 判断项目入口，并排除私有化部署；不能只依赖构建级的 SaaS 标识，否则根路径进入的后台 admin 也会受到项目限制。项目端产品列表隐藏新增、导入和导出，保留基本信息编辑、删除、启停及分类维护，继续遵循原有操作权限和状态条件。产品物模型、规则配置和数据解析可编辑，便于统一维护产品配置；设备接入与物模型映射保持只读，映射页面离开时不自动保存。数据解析按实际 provider 保留脚本或 JSON 配置格式。

这些约束用于前端交互，不增加后端 API 权限限制；根路径后台与私有化产品配置沿用原有权限行为，设备物模型仍按编辑权限开放。SaaS 页面路由由运行时仓库映射到本模块的产品列表与详情，需要配套发布。

## 新建产品引导

创建设备后，在引导弹窗确认启用时，`views/device/list/unified/useUnifiedDeviceActions.ts` 复用设备列表的分类 Provider：边缘节点通过 `iot-user-edge-node-list/GatewayDetail` 打开专用详情的「设备接入」，普通设备（含非边缘网关）仍进入原有接入配置。仅影响新建产品引导的确认跳转，不改变设备创建、启用接口或普通新增流程。

验证：引导、接入步骤与统一列表操作的 16 项测试通过，包含两类边缘节点、非边缘网关和普通设备的路由行为；修改文件的 SFC/TS 编译与 `git diff --check` 通过。无独立 lint 脚本；`node node_modules/vue-tsc/bin/vue-tsc.js --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json` 仍有工作区类型诊断，本次改动行无诊断。额外的 `gatewayProductCreateFilter.test.mjs` 有一项既有断言未适配 `create/import` 守卫。未跑产物构建（运行时根目录 `pnpm --config.verify-deps-before-run=false build:modules device-manager-ui`），未在私有化实机创建设备验收。

## 产品详情配置

规则配置界面与设备详情保持一致：`Detail/components/ProductAlarmConfigTab.vue` 复用 `PropertyRulesPanel` 的 `presentation="detail"`，展示已配置属性卡、配置数量和添加属性入口，规则在卡片内直接编辑、保存与撤销。仅切换现有展示参数，继续使用产品作用域、产品编辑权限与原保存接口；产品规则仍按产品范围生效。

验证：Node 22.18.0 下 `node modules/device-manager-ui/scripts/test-alarm-workspace.mjs` 244/244 通过，产品入口 SFC 脚本/模板编译与 `git diff --check` 通过；运行时根目录执行 `pnpm --config.verify-deps-before-run=false build:modules device-manager-ui` 构建通过，保留既有资源路径、循环分块、输出选项和大包警告。9200 实页刷新确认已保存产品规则直接显示配置控件、配置数量及添加入口，保留产品作用域说明；本次未写入真实规则。模块和工作区无独立 lint 脚本；`node node_modules/vue-tsc/bin/vue-tsc.js --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json` 未通过，报告 1731 条工作区诊断，例如未修改的 `jetlinks-web-core/src/api/account/center.ts` TS2347，本次修改的产品入口文件无诊断。

详情资料采用字段就近编辑，关联设备与管理入口位于右侧；启停、删除和导出遵循权限及状态条件。接入、物模型、数据处理和运维按任务分组，具体交互见[产品管理布局](management-layout.md)。产品解析可直接保存，不要求先调试；脚本、JSON 和后端注册的 Modbus 映射保留各自编辑方式。重新加载恢复已保存配置、清空调试结果并保留模拟输入，应用内离开时确认未保存内容。

物模型分组在左侧管理。产品拥有的分组可新增、编辑和删除；设备继承后保持只读，设备自建分组独立管理。插件设备文件导入的模板和导入操作使用相同插件控制器，模板中的设备 ID 表示第三方设备 ID；普通设备继续使用标准模板与导入接口。

## 可配置帮助点位

产品表单的直连设备、网关子设备、网关设备说明替换为 `DocumentHelp`，产品批量操作的同步缓存旁增加同类入口。模块启动注册 `device/Product` 下的 `deviceType.device`、`deviceType.childrenDevice`、`deviceType.gateway`、`syncCache`，不依赖用户打开表单才能扫描。说明在文档管理中配置；未配置或禁用时隐藏问号。保留设备类型选择、缓存同步的权限与确认，帮助按钮不触发原操作。实施后检查组件编译、注册清单和原有产品回归。

验证：产品新增、产品列表及接入弹窗三份 SFC 编译通过；五点唯一注册及中英日标签检查通过。产品创建引导、产品设备数量、接入步骤回归共 12 项通过。

产品列表与设备列表使用相同的文字菜单项。「同步缓存」右侧的问号可单独打开说明；选择菜单文字会进入缓存同步操作。

## 统一详情摘要与主导航

当前实现：`Detail/components/ProductDetailSummary.vue` 复用 core `DetailHeader` 摘要模式、`DetailMetaItem` 与 `StatusTag`，统一大图标、名称、状态、设备类型及其余产品字段。`Detail/index.vue` 使用 `PageChrome flush` 和 `SlantedTabs`，保留原页签 key、权限、路由回显、物模型未保存确认、动态内容卸载及产品创建引导；复制、设备数量跳转、编辑、启停与删除逻辑保持不变。

验证：`tests/productDetailNavigation.test.mjs` 验证物模型确认前不改路由、接受后保留其他查询参数；零设备跳转限制与设备回归共 20 项通过。设备模块及三个相关模块联合构建通过，真实摘要组件在宽屏、1280px、窄屏下无溢出，完整产品 ID 复制通过。样式门禁通过；全模块类型检查被依赖文件诊断阻断，本次修改文件无诊断。真实产品 ID 的物模型编辑/确认仍待登录环境联调；命令与公共契约见 core `src/components/DetailHeader/README.md`。

## 产品资源包导入导出

产品列表支持将单个产品导出为可移植的 ZIP 资源包，并从工具栏导入同一格式的资源包。产品 JSON 的既有导入导出入口保持不变。

资源包导入使用 `ResourcePackage/index.vue` 的分步弹窗：上传并预览脱敏清单、补充产品信息、选择本地协议/插件/证书/网络/网关后确认导入。存储策略属于产品基础信息，策略在当前环境不存在时会在“基础信息”步骤显示错误并禁止继续；网络类型、端口等接入资源校验保留在“设备接入”步骤。清单不含接入资源时跳过“设备接入”步骤，直接开始导入。导入进度使用 NDJSON 展示；关闭弹窗或组件卸载会取消订阅并清理导入状态。

接口定义位于 `api/product.ts` 与 `api/link/type.ts`，对应后端 `/device/product/resource-package` 的解析、导入和导出接口。解析和导入均提交原始 ZIP，前端仅在当前向导会话内保留 `File`，不会依赖文件服务生成的资源包 ID。用户可见文案统一使用 `Product.resourcePackage.*` 的中英文语言包；资源包导出复用 `device/Product:export` 权限，资源包导入使用独立的 `device/Product:resource-package-import` 按钮权限，并在菜单配置中映射到后端 `device-product:resource-package-import` 动作。

### 普通角色导入权限

- 目标与范围：在 `baseMenu.json` 的 `device/Product:resource-package-import` 按钮关联 `device-product`、`device-category`、`protocol-supports`、`plugin-driver`、`network-config`、`certificate`、`device-gateway` 的 `save`，保留本地资源查询权限。仅调整运行时导入按钮，不扩大父菜单或其他按钮的功能授权。
- 实施边界：后端资源包保存检查与标准 CRUD 新增语义一致，允许真正不存在的新资产通过存在性检查；保留功能权限、已有资产数据范围及本地引用读取权限校验。权限实现与验证见 `modules/device-manager/doc/product-resource-package.md`。
- 生效要求：更新前后端后同步运行时菜单，重新保存角色的导入按钮授权，并刷新登录态；既有角色不会仅因初始化文件变更立即获得权限。
- 验证：Node 22 执行 `node --test tests/resourcePackageMenuPermissions.test.mjs`，真实 `baseMenu.ts` 初始化后的菜单权限回归 2/2 通过；在 `runtime-ui/jetlinks-web-core` 直接运行 `node ../node_modules/vite/bin/vite.js build --outDir /tmp/resource-package-permission-build -- --module-name device-manager-ui`，生产构建通过（10,868 个模块），生成的 `dist/baseMenu.json` 与源码一致，构建入口非空。构建仍报告资源路径、循环分块、输出选项和大包告警；`git diff --check` 通过。
- 验证限制：在 `runtime-ui` 执行 `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json` 未通过，报告 1,841 处未修改代码的 TS 错误，例如 `jetlinks-web-core/src/api/account/center.ts` 的 TS2347、`visDashboard/SystemMonitor/hooks/useNetworkTrend.ts` 的 TS2339 和三方依赖 JSX 声明错误；未报告 `baseMenu` 错误。工作区和模块无独立 lint 脚本。完整普通角色 ZIP 导入仍需在部署后的联调环境回归。

## 列表空态新增与搜索提示

- 当前行为：`runtime-ui` 产品列表通过公共 `useEmptyCreateState` 读取已提交筛选与分类状态。没有搜索时，在原空态下展示与工具栏一致的新增按钮；有搜索时隐藏空态新增，使用 core 公共词条 `components.CloudEmpty.searchEmpty`，传入 `name: $t('Product.index.660348-15')`，显示“未找到匹配的产品”。
- 实现入口：`views/device/Product/index.vue` 与 `runtime-ui/jetlinks-web-core/src/hooks/useEmptyCreateState.ts`；工具栏与空态通过页面内 `createReusableTemplate` 共用新增按钮，移除专用按钮组件，复用原 `add()`、权限、弹窗和查询，不增加基础集合查询，不使用 `CrudTable`。
- 按钮复用调整验证：两页 SFC 编译、告警定向回归 10/10、旧组件引用清理与目标文件 `git diff --check` 通过。本地 9201 登录态下，产品工具栏与空态的新增按钮均打开原新增弹窗，未提交数据。本次仅调整模板复用，未重跑全量构建或类型检查，沿用下述既有结果与限制。
- 验证结果：运行时根目录执行 `pnpm -F jetlinks-web-core test:empty-create`，3/3 通过，覆盖响应式搜索 / 清空、默认条件隔离和严格类型契约；`pnpm -F jetlinks-web-core build -- --module-name device-manager-ui` 通过，保留既有构建警告。已核对中英文文案、两处按钮复用同一 `device/Product:add` 权限与 `add()`，`git diff --check` 通过。
- 公共文案调整验证：实际 `createRuntimeI18n` 合并 core / 模块资源后的中英文参数插值、页面 SFC 编译与旧词条引用清理通过；本次仅修改文案，未重跑完整构建和类型检查，复用前述验证证据。
- 验证限制：完整模块 `pnpm exec vue-tsc --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json` 被既有 `views/link/Certificate/type.d.ts:2:30` TS1005 阻断，工作区与模块无独立 lint 脚本。本次浏览器验证覆盖零数据场景下的两处新增入口；有数据时的筛选提交 / 清空、分类筛选和不同权限账号仍待复核。

## 列表状态列宽

目标：将产品列表的状态列宽从 80 调整为 90，减少状态内容拥挤。仅涉及 `views/device/Product/index.vue` 的表格展示；不改状态值、筛选、接口或其他列。列定义与 `git diff --check` 已核对；按本次交付要求不执行构建，也未运行 lint、typecheck 或浏览器验证，页面实际宽度仍需人工复核。

## 分类树虚拟节点

目标：将产品分类筛选中的“全部产品”和“未分类”统一作为分类树顶部的虚拟叶节点显示，并提供分类图标。

- 影响范围：`views/device/Product/components/ProductCategoryTree.vue` 与 `hooks/useProductCategoryTree.ts`。
- 不涉及：产品分类接口、分类数据、筛选参数或增删改分类权限。
- 实施：在 hook 中构造并优先展示两个虚拟节点；组件复用树节点标题渲染图标，并避免为虚拟节点显示分类操作菜单。树连接线保留，内置叶图标关闭，由标题图标表达分类类型。
- 风险与验证：确认选择“全部产品”“未分类”和真实分类仍触发原有筛选语义；核对树叶不再出现冗余图标，并执行目标模块的前端构建验证。

## 验证结果

- 先前本地 `http://localhost:9200/#/resources/devices/products` 热更新验证：分类树前两项依次为“全部产品”和“未分类”，且分类操作菜单未显示在这两个虚拟节点上；关闭内置叶图标后的视觉效果仍待复核。
- 本次交付的全部源码与文档通过 `git diff --check`。
- 使用实际模块目录名执行 `pnpm --dir runtime-ui --filter jetlinks-web-core build -- --module-name device-manager-ui`，当前生产构建通过（9,629 个模块；仍有既有 CSS 注释、资源路径与大包告警）。
- 模块 `vue-tsc --noEmit` 被未改动的 `views/link/Certificate/type.d.ts:2` 语法错误阻断；模块与工作区均未提供 lint 脚本，未单独执行 lint。
- 本次视觉收敛提交：`0aee5af`；PR：[device-manager-ui#303](https://github.com/jetlinks-v2/device-manager-ui/pull/303)。

## 物模型表格右键菜单定位与连续打开

- 目标与范围：修复产品详情物模型表格右键菜单偏离鼠标的问题，归属 `device-manager-ui/components/Metadata/components/ContextMenu/`，保留现有菜单操作与物模型数据逻辑。
- 实施：固定定位菜单挂载到 `document.body`，全屏时挂载到当前全屏元素，避免内容面板的 `backdrop-filter` 改变定位参照；统一使用鼠标视口坐标及视口尺寸，空间不足时向左或向上展开，并在聚焦时禁止自动滚动。
- 连续打开修复：旧菜单失焦的 300ms 延迟关闭回调不能操作后续打开的菜单；在 `components/Metadata/components/ContextMenu/index.ts` 按实例 ID 限定关闭与全局引用清理，保留现有延迟及菜单操作时序。浏览器已复现修复前第二次右键后菜单消失；修复后连续在三个位置右键始终只保留最新菜单，20 秒后仍可见，外部点击关闭及关闭后重开正常；在数据类型单元格重复验证，12 秒后菜单仍显示在新位置。
- 浏览器验证：`localhost:9201` 右键 `(845,606)` 后菜单左上角为 `(845,606)`；右下角 `(1380,860)` 触发时向左上展开且完整可见。页面滚动 197px、表格内部滚动 190px 后仍对齐点击坐标，聚焦未改变滚动位置；原生全屏下菜单挂载在全屏表格内并对齐目标行中心，点击外部可关闭。未保存物模型数据。
- 工程验证：交付前在 `runtime-ui/jetlinks-web-core` 再次执行模块生产构建（`pnpm exec vite build --outDir <临时目录> -- --module-name device-manager-ui`）通过，共转换 11,253 个模块，耗时 37.86 秒；构建仍有资源路径、插件加载提示及分块告警。修改文件的 Vue SFC 脚本 / 模板编译、TypeScript 语法检查及 `git diff --check` 通过。在 `runtime-ui` 执行 `pnpm exec vue-tsc --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json` 仍被未改动的 `views/device/Product/ResourcePackage/index.vue:187:23` 与 `views/link/Certificate/type.d.ts:2:30` 两处 TS1005 语法错误阻断，修复后需重跑；工作区与模块均未配置 lint 脚本。浏览器结论复用上述已有记录，本次交付未重新执行，其他浏览器尚未验证。

## 详情摘要 Tooltip 定位

目标：使产品详情摘要中产品 ID、产品分类、设备类型、品牌和型号的 Tooltip 对齐各自文字，而非整列字段区域。

- 影响范围：`views/device/Product/Detail/components/ProductDetailSummary.vue`。
- 不涉及：产品详情接口、字段数据、Tooltip 文案或页面布局。
- 实施：以可伸缩容器承载摘要值，Tooltip 仅绑定内容宽度的值节点；长文本仍保持省略展示。
- 验证：本地详情页热更新后，DOM 中“直连设备”触发节点宽度为 55px，而其可用字段区域为 128px，Tooltip 将以文本区域定位；其余四个摘要字段使用相同结构。`git diff --check` 通过。
- 构建验证：交付时使用 `--module-name device-manager-ui` 的生产构建通过；`pnpm --dir runtime-ui/modules/device-manager-ui test:agent-tools` 此前因现有脚本未配置 `.png` loader 失败，与本次修改无关。

## 详情页删除产品

目标：在产品详情摘要右侧增加受权限控制的删除按钮；用户确认删除成功后返回产品列表。

- 影响范围：`views/device/Product/Detail/index.vue` 与 `components/ProductDetailSummary.vue`。
- 不涉及：删除接口、产品列表行为、产品数据结构、路由注册或 i18n 文案；复用现有 `api/product.ts` 的 `deleteProduct` 及列表页已有的确认、提示文案。
- 实施：详情容器传入 `device/Product:delete` 权限并执行删除请求；摘要组件新增危险样式的 `j-permission-button` 与确认弹窗，保持已启用产品不可删除的限制。成功后提示并调用现有 `backToProductList`，失败时展示既有失败提示。
- 验证：本地详情页热更新确认删除按钮位于编辑与启停按钮之间；当前已启用产品的删除按钮禁用，符合列表页限制。源码通过 `git diff --check`；交付时使用 `--module-name device-manager-ui` 的生产构建通过（9,621 个模块）。仍未覆盖确认删除后的真实接口调用与跳转。

## 条件筛选查询参数

产品列表分页只调用 `POST /device-product/detail/_query`（`services/productListRequest.ts`），从同一响应获取厂商、型号、对应的多语言显示值和设备数量，不再按当前页 ID 补查。保留原筛选、分页和请求取消逻辑。发布运行时前端前，先确保后端 `ProductDetail` 已返回这些字段；未配置厂商或型号时沿用页面原有空值占位。

单接口验证：在本模块执行 `node --test tests/productListRequest.test.mjs tests/productListDeviceCount.test.mjs tests/saasProductInteraction.test.mjs`，33 项通过，覆盖单次请求、请求取消及产品列表行为。后端 `ProductDetailTest` 3 项通过。无独立 lint 脚本；在运行时根目录执行 `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json`，全量类型检查仍报工作区诊断，本次修改的请求文件无诊断。未跑产物构建（`pnpm build:modules device-manager-ui`）；部署后在浏览器 Network 核对每次分页只请求一次详情接口且厂商、型号正常显示。

产品列表 `views/device/Product/index.vue` 直接使用 `ConditionFilter` 的 `change` 事件输出的 `filter`；“包含”和“不包含”的查询值由组件统一补齐 `%` 并转义，页面不再调用 `buildQueryFilter` 重复转换。既有条件分组与产品字段转换仍由页面处理。

验证：实际查询构造函数与页面搜索处理函数的 9 组定向检查通过，覆盖 `like`、`nlike`、百分号与反斜杠转义、嵌套分组、产品字段转换及清空筛选；原实现的重复处理已复现。`pnpm --dir runtime-ui --filter jetlinks-web-core build -- --module-name device-manager-ui` 与 `git diff --check` 通过。`pnpm --dir runtime-ui exec vue-tsc --noEmit -p modules/device-manager-ui/tsconfig.json` 被未改动的 `views/link/Certificate/type.d.ts:2` 既有 TS1005 语法错误阻断，修复该错误后需重跑；工作区与模块未提供 lint 脚本。浏览器实际请求及后端搜索结果未验证。

## BUG-41686：私有化产品创建问答（代码与本地会话复验通过）

目标：让智能助手依据当前私有化产品页面回答创建产品、配置物模型和添加首台设备的操作问题。任务级别为 M，代码、定向验证及 `localhost:9200` 连接同一后台的真实会话复验已完成；尚未替换 `192.168.33.76:9000` 的静态前端资源。

### 已确认事实

- 复现环境：`http://192.168.33.76:9000/#/resources/devices/products`。在同一新会话中询问“如何创建产品？”并追问“给我创建 MQTT 直连产品的详细步骤。”，两次回复均错误地要求在新增产品表单中选择接入方式或 MQTT 选项。
- 实际新增弹窗包含名称、产品分类、设备类型、品牌、型号、说明和图片；名称与设备类型必填。设备类型为直连设备、网关子设备、网关设备。没有接入方式或手工填写产品 ID 的表单项，接入配置位于保存后的产品详情“设备接入”页。代码入口为 `Save/index.vue`、`DialogTips/index.vue` 和 `Detail/DeviceAccess/index.vue`。
- 已查看复现环境中的现有零设备产品：设备数量 0 为普通文本；物模型“属性定义”使用可编辑表格，填写标识、名称、数据类型等并保存，没有“新增属性”按钮。代码入口为 `Detail/components/ProductDetailSummary.vue` 和 `../components/Metadata/Base/Base.vue`。
- 修复前 `homeAgentProvider.ts` 仅声明产品查询及产品 ID 解析流程；`agentCapabilities/deviceGuidance/homeAgentProvider.ts` 只声明功能入口。实际会话请求的系统提示包含“详细引导留给目标功能，不展开步骤”，没有产品创建的页面事实。第三轮追问物模型及首台设备步骤时，回复仍只推荐功能入口；本轮没有重现历史截图中另外三项错误步骤的完整长回答。

### 影响范围与实施内容

Owning module：仅 `runtime-ui/modules/device-manager-ui`，复用 core 现有 `getWorkflowGuides` 和系统提示注入机制。

1. `homeAgentProvider.ts` 的 `getPrivateProductCreationGuides` 补充私有化产品创建流程；使用现有 `isPrivateDeployment()` 和产品菜单可见性控制声明范围，保留已有产品搜索与 ID 解析行为。`getProductSystemPromptLines` 同时将关键页面事实放入每次请求的系统提示。
2. 流程依据实际组件说明：在产品列表点击“新增”，填写名称、设备类型及可选字段并确定；保存后进入详情选择设备接入配置；物模型通过表格逐格填写并保存；添加首台设备从已授权设备列表的“接入设备”入口选择所属产品继续，不依赖设备数量 0 的跳转。
3. 中英文说明同步明确三种设备类型、产品 ID 非手填项，以及 MQTT 接入配置所在阶段；协议、Topic、认证和连接参数只依据已选接入配置或其使用引导回答，不编造通用参数。
4. 细化 `DeviceFunctionGuidance.prompt` 的入口导览规则：用户明确要求详细步骤、且当前已声明对应页面流程时，按流程回答；缺少流程事实时继续推荐入口，不自行补全。具体改动落点为产品 provider、`locales/lang/zh.json` 和 `locales/lang/en.json`。
5. 首台设备步骤通过 `createDeviceGuidanceCapabilities` 复用 `DEVICE_GUIDANCE_MENU_CODES.onboarding` 的现有菜单身份，只在当前账号可访问设备列表时提供；权限撤销后不再返回该步骤。已有产品从用户所问阶段继续，不重复创建。`tests/productCreationGuidance.test.mjs` 覆盖这些边界，并接入现有 `scripts/run-agent-tool-tests.mjs`。
6. 本地真实对话复验发现模型仍会把产品弹窗“确定”写成“保存”，将成功提示框误说成自动跳转，并按设备列表标题猜测不存在的 `device/Device` 菜单。进一步在每次请求中明确“确定”、成功后点击“查看详情”及“物模型→属性定义”路径，并复用现有设备功能声明及 core 的 `compactHomeAgentCapability` 提供真实受控入口链接，供模型直接引用。

边界：不调整产品表单、设备数量跳转、物模型编辑器、菜单与路由、后端接口或 `ui/`；不将该私有化创建流程应用到 SaaS 模板创建场景。

### 风险与验证

- 权限与部署：验证私有化且可访问产品菜单时可提供流程；无产品菜单权限和 SaaS 环境不声明该流程。默认入口推荐与明确追问详细步骤分别验证，避免提示规则互相矛盾。
- 内容与交互：用新会话依次验证“如何创建产品”“创建 MQTT 直连产品的详细步骤”“如何定义属性”“产品还没有设备如何添加第一台设备”，并对照实际字段、按钮和页签；模型输出存在不确定性，静态契约验证不能代替实际会话验收。
- 本轮只读验证：已确认上述实际错误回复、表单字段、三种设备类型、物模型表格和零设备数量行为；未保存产品、物模型或设备数据。
- 在模块目录执行 `node --test tests/productCreationGuidance.test.mjs`，8 项定向验证通过，覆盖实际 provider 的私有化/SaaS 分支、产品菜单权限、设备菜单身份、权限撤销、文案占位符及四类页面事实；测试只加载 provider、真实部署判定函数和必要依赖，不连接后端。
- 在模块目录执行 `node scripts/run-agent-tool-tests.mjs`，145 项助手工具回归全部通过，包含上述 8 项新增验证；既有功能入口导览、设备查询和工具契约保持通过。
- 中英文 JSON 校验通过：两侧各新增 16 个产品指引键，修改 1 个入口提示键；变更键集合与占位符一致，新增英文文案无中文残留。`git diff --check` 通过。
- 开发模块验证：现有 Vite 服务正常转换修改后的 provider 并返回 HTTP 200。本次进一步使用用户新启动的 `http://localhost:9200`，连接 `192.168.33.76:9000` 的同一后台复验，不再以先前 `.env` 文件的静态值判断该运行进程。
- 实际请求验证：刷新本地前端并新建会话后，抓取发送给模型的系统提示，确认包含私有化表单事实、“确定”按钮、成功后手动点击“查看详情”、“物模型→属性定义”路径以及真实的 `#feature=device-entry%3Aonboarding` 受控入口。
- 真实对话验证：先后验证“如何创建产品”和 MQTT 详细步骤；补齐复验发现的按钮文案、成功提示与入口链接后，使用最终代码新建独立会话，一次完整提问涵盖 MQTT 产品创建、创建后进入详情、物模型属性定义及零设备产品的首台设备入口。最终回复正确说明必填/可选字段、选择直连设备、点击“确定”、在成功提示中点击“查看详情”、创建后进入“设备接入”页配置 MQTT，以及在物模型表格空白行填写并保存；没有要求填写产品 ID、在新增弹窗选择接入方式、点击“新增属性”或通过设备数量 0 跳转。
- 链接交互验证：实际点击最终回复中的“接入设备”，成功进入 `http://localhost:9200/#/resources/devices/list?type=all`，并自动打开“请选择要接入的设备”产品选择弹窗；完成检查后取消。整个复验只创建问答会话并打开/关闭页面弹窗，没有保存产品、物模型或设备业务数据。
- 按设备性能限制，未执行应用生产 build、完整 typecheck 或 lint。需要时待执行命令为 `pnpm --dir runtime-ui exec vue-tsc --noEmit -p modules/device-manager-ui/tsconfig.json` 和 `pnpm --dir runtime-ui --filter jetlinks-web-core build -- --module-name device-manager-ui`；完整 lint 命令当前未在工作区或模块脚本中提供。
- 交付依赖：本地新前端连接现有 AI 服务和模型已完成上述复验；正式使用 `192.168.33.76:9000` 的页面仍需发布新的 runtime-ui 私有化前端资源并刷新。本次没有后端服务修改，不需要因本次改动重启后端。

帮助位置细化：同一路由下的设备类型点位复用新增/编辑表单，登记 location 为“新增、编辑”；同步缓存登记为“列表”。注册表的 page 保留菜单分组名，location 仅供管理页补充展示，不改变 code/key 或存储配置。

物模型帮助入口：四类定义页签、字段表头、分组、数据类型选项、指标配置与存储选项、脚本导入说明均关联可配置文档点位。按稳定字段和类型标识匹配，帮助交互不修改选项或触发页签切换；产品与设备物模型共用这组说明。

本批验证：物模型 SFC 与列定义 TSX 编译通过；设备模块生产构建通过。浏览器已确认设备的页签、表头、分组及继承提示展示帮助，点击功能定义问号后仍停留在属性定义。完整类型检查仍有 1740 项工作区诊断，未配置独立 lint；存储下拉和导入弹窗尚未逐项真机验证。

物模型帮助补齐：产品和设备共用同一组物模型说明，设备继承限制单独在只读提示旁说明；数据类型按固定类型标识、存储选项按接口枚举标识匹配。统一注册后通过文档管理配置，验证编译、配置读取及帮助点击不切换页签/选项。

存储策略标题的旧 tooltip 改用 `device/Product` / `access.storagePolicy` 文档帮助，保留策略选项与保存行为；文案说明修改策略后的历史数据迁移与查询范围。组件脚本和模板编译、差异检查通过；真实页面帮助交互待整批验收。

## 第三阶段的产品业务样板

产品入口继续使用本目录的 `index.vue` 和 `Detail/index.vue`。页面负责组合状态、组件与事件，业务命令由对应 hook 持有。

| 场景 | 生产入口 | 状态与行为归属 |
| --- | --- | --- |
| 产品目录与状态缓存 | `index.vue`、`components/ProductDirectoryResults.vue` | `hooks/useProductPage.ts` 组合筛选、分类、数量与操作，`useProductDirectory.ts` 管理分页、请求取消、补充字段及 KeepAlive 恢复 |
| 条件搜索与分类范围 | `hooks/useProductFilters.ts` | 编辑条件与接口条件分别持有，分类后代、未分类及资产条件只在请求侧转换，字段标题响应语言切换 |
| 行操作与运行时扩展 | `hooks/useProductListActions.ts` | 原权限编码、确认流程与 `getActions` 注入入口保留，逐产品提交锁避免重复状态写入 |
| 产品分类管理 | `hooks/useProductCategoryManagement.ts` | 分类树读取、分类弹窗和刷新归此 hook，查询竞态由请求代次隔离 |
| 新增编辑 | `Save/index.vue` | `useProductSaveDraft.ts` 持有独立草稿，`useProductSave.ts` 编排保存与创建引导，`services/productEditSource.ts` 只读取编辑所需明细 |
| 单字段编辑 | `Detail/components/ProductDetailSummary.vue` | `Detail/hooks/useProductHeaderActions.ts` 校验字段、提交 patch 并同步服务端枚举及国际化展示值 |
| 详情导航与创建引导 | `Detail/hooks/useProductDetailPage.ts` | 导航、读取与创建引导各由独立 hook 管理，事件订阅在停用与销毁时释放，异步接入引导不会在停用页面弹出 |
| JSON 与资源包导入 | `ResourcePackage/index.vue` | `useResourcePackageWorkflow.ts` 组合文件准备、资源选项、环境预检与进度处理，换文件或关闭推进会话代次 |
| 产品与设备物模型映射 | `Detail/MetadataMap/index.vue` | 复用 `../../shared/standard-model/` 中的映射会话、纯转换与表格，产品入口提供协议字段和项目端只读边界 |
| 历史阈值入口 | `Detail/Threshold/index.vue` | 保留兼容入口，复用共享阈值转换、编辑会话、摘要和弹窗，领域 hook 负责接口范围 |

编辑草稿使用完整明细，不再为了编辑弹窗修改共享产品详情 Store，也不会把前一个产品的可选字段带入下一个产品。取消会丢弃当前草稿，失败保留当前草稿以供重试。关闭、重开与卸载后，旧请求结果不会触发当前会话的成功事件。

资源包关闭时取消 NDJSON 订阅，所有异步解析和导入结果同时校验会话代次。未收到终态的已结束导入流显示错误并释放执行中状态。确认提交使用当前草稿的独立快照。

产品映射保留项目端只读、私有化可编辑和历史默认映射离开保存语义。存在尚未确认完成的映射提交时，离开不会另行提交默认映射，避免覆盖正在保存的选择。设备映射只保存已有原始属性的默认条目，设备阈值仍按设备覆盖优先、产品继承次之的规则展示。

`utils/managementRecords.ts` 提供产品与设备共用的列表信封提取和时间格式化。旧设备 service 入口保持兼容。时间戳 `0` 已修正为有效 Unix 时间，布尔值及无法解析的值保持原文。

回归入口为模块根目录下的 `node --test tests/productArchitectureBehavior.test.mjs tests/productManagementRecords.test.mjs tests/productHeaderEditing.test.mjs tests/productImportDeviceType.test.mjs tests/productCreatedGuide.test.mjs tests/productDirectoryCache.test.mjs`。这些测试执行真实 hooks、服务接线与数据转换，覆盖提交锁、失败恢复、竞态、订阅释放、零值、翻译草稿隔离与阈值继承。完整构建、浏览器与模块类型结果由模块级治理验证文档统一记录。
