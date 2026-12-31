# 设备与边缘节点列表

## 页面入口与数据范围

- `/resources/devices/list` 打开设备页。旧链接 `type=all` 和 `type=device` 进入同一页。列表默认不附加接入方式排除条件，展示当前用户有资产权限的全部设备（含普通设备、视频设备及边缘网关/边缘媒体网关），并在授权且后端支持对应扩展分类时展示分类标签、进入对应详情及校验对应编辑/删除权限。视频设备仍可通过 `type=video` 直达。
- `/resources/devices/edge-nodes` 打开边缘节点页，菜单编码为 `iot-user-edge-node-list`。需要独立的查看权限和边缘服务支持。详情、批量和插件下发分别使用该路径下的 `/detail/:gatewayId`、`/batch`、`/plugin-distribution`。
- 设备页与边缘节点页独立注册，共用列表布局，均不展示分类页签。旧设备列表的网关收藏链接只做授权后的地址替换，移除类型参数并保留搜索、状态、分组和接入动作。旧设备角色不会自动获得节点权限。
- 详情与视频编辑页按来源入口返回：从设备列表进入网关详情或视频编辑页时携带受白名单校验的 `from` 来源菜单编码，普通/视频详情透传列表原 `query` 不强加 `type`；返回时剥离详情内部参数（`tab`/`sub`/`from`/`edgeType`），保留原列表筛选与范围条件并按返回目标切换返回文案，未授权或无来源时回退各自默认列表。
- 列表、状态计数、空间与分组计数、按筛选范围批量操作共用当前页面的固定条件。产品列表和详情按接入方式选择目标页，继续携带产品 ID 筛选。
- 变更记录（归属 `device-manager-ui`、`edge-master-ui`、`jetlinks-media-ui`）：关键落点为 `deviceListProvider.ts`、`views/device/list/unified/{useUnifiedDeviceList,useUnifiedDeviceWorkspace,useUnifiedDeviceActions}.ts`、`views/device/list/hooks/{useIotDeviceRouting,useIotDeviceDetailActions}.ts`、`views/device/list/components/IotDeviceDetailView.vue`、`edge-master-ui/views/workbench/gateway/{GatewayDetailPage.vue,hooks/gatewayDetailBackTarget.ts}` 与 `jetlinks-media-ui/views/Device/Save/index.vue`。验证：三模块单元测试分别 137/137、9/9、26/26 通过，三模块生产构建通过，修改文件 `vue-tsc` 0 新增诊断，`git diff --check` 通过；无独立 lint 脚本，真实浏览器联调待部署环境复验。

## 当前状态与持续时长

设备状态由设备类型级目录声明提供，无需先选择产品。筛选“离线时长 > 1 天”表示设备当前离线，且本次连续离线已经超过 24 小时；状态变化后重新计时，连续起点未知时不匹配时长条件。状态标签来自声明元数据，在线等其他状态复用相同查询能力。

组合筛选中的最新值、记录时间 `timestamp`、状态开始时间 `valueSince` 和已持续时长 `duration` 必须来自同一条最新记录。记录时间表示最近一次记录该值的时间，状态开始时间表示本次进入当前状态的时间。筛选和分享使用原字段的 `latest` 复合条件。旧链接中的简单条件简洁回显，复杂条件保持完整。历史区间、累计时长和复杂统计仍使用历史查询或指标。

属性、标签和指标的候选与回显按当前语言读取元数据中的字段名，缺译时沿用目录名称。候选标题显示单位，说明标明来源和数据含义。选中或从链接恢复时，产品名或指标模板名跟随字段名显示，数值单位只跟随比较值显示。跨产品条件始终标明“不限产品”。

状态时长候选由枚举或布尔元数据生成。内置状态使用“离线时长”等短标题。产品状态同时显示字段名和适用范围，例如“故障时长 · 电机状态（产品 A）”和“故障时长 · 电机状态（不限产品）”。选择、检索和分享回显沿用同一范围，说明使用对应的状态标签解释从何时开始计时。

帮助先说明查询口径。指标按最近一次计算结果筛选。涉及统计时段时，以该次计算使用的时段为准。只有注册了帮助组件的来源才显示标题和详情。可展示的来源有多个，或还有后续分页时，分组帮助提供折叠入口。

最新数据列优先呈现当前值与“已持续”的可读时长，例如“在线 / 已持续 40 分钟 34 秒”；使用服务端返回的 `durationMillis`，不根据页面时钟重新计算。悬浮、聚焦或点击时长显示可读时长与“开始于”的完整时间，记录时间与开始时间按秒显示相同时只显示一次；计算截点仍独立保留。完整时间按用户语言排版，时区放在时间之后。没有持续时长时，普通读数显示“记录于…”，有计算截点的结果显示“截至…”，缺少时间时显示“暂无时间信息”；不按来源类型或字段名称推断时间含义。未知起点不补成零，筛选与分享仍保留毫秒精度。

## 接入设备帮助点位

本轮补充：概览上/下行消息、关键属性快照、近期告警、通信链路与读写/功能调试、设备告警和无效数据页签，以及网关批量配置、系统/数据/视觉事件和云端设备列表。复用 `DocumentHelp`，按稳定事件标识匹配，说明由文档管理配置。核对真实数据口径后编译组件并执行详情、批量操作回归；点击帮助不得切换页签或执行业务动作。

本轮验证：7 个新增帮助组件 SFC 脚本和模板编译、`git diff --check` 通过；`deviceDetailDashboard`、`unifiedDeviceBatchActions`、`eventHistoryDetail`、`deviceDetailTabs` 和 `iotDeviceTraceMessageLink` 共 31 项回归通过。真实页面帮助弹层和点击隔离由整批验收验证。主页签帮助依赖本批 core 的 SlantedTabs tab-extra 插槽，帮助与页签按钮保持兄弟关系；必须配套发布。最终构建与类型检查边界见下文整批验证。

设备接入认证卡片的 MQTT 提示改为 `access.mqttPrincipal` 可配置帮助，按后端认证元数据类型匹配；保留其它认证类型提示及凭据展示、复制、重置行为。

“批量操作 → 同步状态”在菜单文字后增加可配置帮助，标识为 `iot-user-device-list` + `batch.syncStatus`，复用 `DocumentHelp` 的独立点击、键盘事件隔离。说明当前分类与筛选范围内设备的状态校准，不把范围描述成勾选项；原同步接口、进度弹窗与列表刷新保持不变。实施后验证页面编译、点位注册及批量操作回归。

同步状态点位验证：统一设备列表 SFC、注册文件 TypeScript 编译和现有中英日标签校验通过；`node --test tests/unifiedDeviceBatchActions.test.mjs` 4 项通过，`git diff --check` 通过。完整 build/typecheck/lint 本次未执行；浏览器需验证已配置时显示问号，点击帮助不启动同步，原菜单动作仍打开进度窗口。

接入弹窗的“设备库模板”标签通过 `DocumentHelp` 展示可配置说明，标识为 `iot-user-device-list` + `onboarding.libraryTemplate`。模块启动注册，文档管理可直接扫描；未配置或禁用隐藏，帮助点击不改变接入来源。沿用现有模板查询和接入步骤，实施后检查组件编译及接入步骤回归。

验证：接入弹窗 SFC 编译、模块注册与中英日标签检查通过；接入步骤及产品相关回归合计 12 项通过。来源选项使用标准 segmented `label` 插槽，保留库模板/产品标签；帮助容器阻止 label 的默认切换行为。真实配置后悬停和来源不变待整体验收，未单独运行完整构建或类型检查。

## 详情页交互

设备启停成功后以详情回读为准。`hooks/useIotDeviceDetailRealtime.ts` 在设备身份验收后立即订阅状态，属性通道继续等快照完成后同步。旧状态回调失效，快照加载期间的新连接变化仍能更新详情。回归见模块 `tests/deviceDetailPeerModules.test.mjs` 中的延迟快照用例。详情与导航定向测试、联合构建通过，定向类型检查及架构审计无新增问题。真实设备推送时序仍需联调。

消息趋势按时间区间使用柱状图。关键属性与近期告警为空时，分别提供物模型与物联告警规则的配置入口；设备告警复用物联告警的卡片和操作。

设备接入、物模型和设备指令共用 `DeviceDetailTabs`。连接凭据保持掩码并支持复制；接入参数随页面滚动，右侧文档单独滚动。指令名称列宽于值列，数据类型使用紧凑列；功能与属性沿用统一行布局，长内容保留悬浮查看。

设备物模型可管理自建分组，继承产品的分组只读。分组右侧菜单提供编辑和删除；删除自建分组会连同组内属性从草稿移除，保存物模型后生效。

设备 JavaScript 解析默认继承产品配置并只读，点击编辑后可保存独立配置；还原需确认，并恢复产品配置。保存不要求先调试。未执行调试时不显示结果，重新加载恢复服务端配置、清空结果并保留模拟输入。未保存提示仅拦截应用内导航，不拦截浏览器刷新和主动重新加载；解析编辑器关闭自动格式化以避免首次加载或失焦造成误判。报文模拟为独立页签，仍按支持的传输方式控制入口。


可视详情只为当前视口补充运行态和分类 Provider 字段，保留有界并发并在滚动停稳后读取。可见范围变化、重载或卸载时沿 `AbortSignal` 取消旧查询，被取消的回执不覆盖新范围或显示为当前错误。Provider 的 `enrich` 可选接收该信号，并将其传递给实际请求。

## 统一详情摘要

边缘节点详情通过组件注册资源 `DeviceDetailTagsHost` 复用标签展示与单项编辑。宿主传入当前设备 ID、已加载的原始详情及更新权限；保存成功回传设备 ID 和新详情，宿主仅更新匹配设备的摘要。初始化不重复查询，清除使用实例标签记录 ID，产品定义保留供再次填写；无更新权限时只展示。

当前实现：设备头部复用 core `DetailHeader` 摘要模式与 `DetailMetaItem`，保留对象图片和缺省图标，设备类型移至名称/状态同行；ID、产品、空间、业务分组、最后上报使用统一语义图标。物模型标签保留展开与编辑入口，动作继续由 `DeviceDetailActions` 管理。实现入口为 `components/device-detail/IotDeviceDetailHeader.vue`；已有 `PageChrome flush` / `SlantedTabs`、Provider、权限、复制和跳转行为保持不变。

所属产品、所属父设备、所属空间、所属分组和最后上报在 `components/device-detail/IotDeviceDetailHeader.vue` 启用 `DetailMetaItem` 的 `mergedTooltip` 模式。悬停图标、间距或文字都显示同一条“字段名：完整值”提示，空间与分组的提示不随可见文字省略；没有配置时，文字和提示统一使用“未配置”，最后上报缺失时统一使用“未上报”。链接跳转及禁用状态、ID 复制和标签编辑保持不变。

合并提示验证：Chrome 中用真实 `DetailMetaItem` 和 Ant Design Vue 组件验证图标→间距→文字持续显示同一条提示、完整空间与分组值、可点击链接与禁用按钮。摘要与复制回归共 22 项通过；工作区执行 `pnpm -F jetlinks-web-core build --outDir /tmp/jetlinks-merged-tooltip-build -- --module-name device-manager-ui` 成功。没有独立 lint 脚本；`pnpm exec vue-tsc --noEmit -p modules/device-manager-ui/tsconfig.json` 有其他文件的类型诊断，本次两个修改的 Vue 文件无诊断。指定设备的登录态页面尚未复验（新浏览器会话重定向至登录页）。 空值文案回归覆盖空绑定、`--` 上报占位和多个已配置值；相关测试 36 项与设备模块构建均通过。完整类型检查仍有原有诊断，修改行无诊断。

标签交互调整：已填值以“名称＋值”标签展示，点击后就近弹出单项编辑；地理位置继续使用 `SelectAMap` 地图选点。删除叉号使用 `--jet-theme-error`，绝对定位叠加在标签右侧的值文本上方，不为删除按钮预留空间；标签最小宽度为 `1rem`，仅鼠标移入标签时显示删除，移出即隐藏；标签与删除按钮在悬浮时均不改变背景色，删除按钮下方使用 `4px` 局部背景高斯模糊，覆盖的值文本变模糊，叉号本身保持清晰。名称使用较淡的 `--jet-theme-text-secondary`，值使用较深的 `--jet-theme-text`。保存/删除沿用设备标签接口、更新权限与加载反馈，失败保留原值和编辑草稿。删除仅清除已保存的设备标签值，物模型定义仍可从“＋标签”入口重新填写。新增实现收敛在 `components/device-detail/tags/`，单项与原批量编辑复用同一类型控件及值转换，验证类型往返、删除目标、失败重试、权限与地图弹层。

新增标签当前行为：“＋标签”使用下拉选择，选项仅包含当前物模型标签中尚未填写的项，`0` 和 `false` 视为已填写；选择后复用单项编辑，保存成功后从候选中移除，删除后恢复候选，全部填写时禁用新增。下拉宽度固定为 `10rem`，标签名称超出时单行省略，悬浮显示完整名称；新增与编辑弹层的标题均限制在表单宽度内，超长单行省略并保留完整名称悬浮提示。`components/device-detail/tags/DeviceDetailTags.vue` 负责下拉与弹层组合，`useTagEditor.ts` 维护候选和草稿，`TagEditorForm.vue` 复用新增/编辑表单，两个 Vue 文件均少于 300 行；仅修改运行时设备模块，不调整接口、权限、路由及运营端。

新增下拉验证：模块内执行 `node --test tests/deviceTagEditorTime.test.mjs tests/deviceDetailHeaderActions.test.mjs`，10 项通过；两个 Vue 文件通过现有样式门禁，模块差异空白检查通过。实际组件配合模拟接口的浏览器检查覆盖仅显示未填写项、排除零值/布尔值、单项保存、取消、失败重试、保存后移除候选、删除后重新添加、全部填写时禁用、只读及 390/320px 弹层边界；复用表单的地图弹窗经模拟地图引擎验证，显式保存前不提交标签。`runtime-ui` 中执行 `pnpm -F jetlinks-web-core build --outDir /tmp/jetlinks-tag-dropdown/build -- --module-name device-manager-ui`，首次资源复制遇到 `ENOTEMPTY`，重试成功（30.66 秒），保留已有资源路径与大包告警。定向 `vue-tsc` 仍有 205 项依赖文件诊断，本次三个改动源码文件无诊断；工作区无独立 lint 脚本。真实账号下的保存/删除及在线地图仍待验收，完整类型检查命令为 `pnpm exec vue-tsc --noEmit -p modules/device-manager-ui/tsconfig.json`。 本轮宽度与省略调整通过样式门禁、差异检查及实际组件浏览器验证：1280/320px 视口下菜单均为 `10rem`（当前根字号对应 160px），长名称单行省略、原生悬浮提示保留全文且无横向溢出。弹层标题补充验证覆盖新增/编辑、中英文长文本及 1280/320px 视口共 8 种组合：标题与表单宽度一致（272/256px），单行省略、完整悬浮提示及输入/取消正常，弹层无横向溢出，样式门禁与差异检查通过；纯样式调整未重跑完整构建和类型检查。

标签验证：模块内执行 `node --test tests/deviceTagEditorTime.test.mjs tests/deviceDetailHeaderActions.test.mjs`，10 项通过，覆盖日期/时间/JSON 往返、零值、保存草稿、实际设备标签 ID 删除、权限与设备切换保护。真实组件配合模拟接口的浏览器检查通过：鼠标悬浮红色叉号、单项取消/保存/失败重试、删除失败后重试、删除后从原批量入口重新添加、只读权限及 1280/390/320px 无横向溢出；真实 `SelectAMap` 弹窗使用模拟地图引擎点选，确认坐标后外层编辑保留，点击保存才提交。短名称配合短值完整显示，长标签允许省略。 右侧删除样式复验通过：仅鼠标移入显示，移出及单独聚焦均隐藏；删除绝对定位覆盖值的右侧，未预留删除占位，移除删除按钮前后标签宽度一致，最小宽度 `1rem`（当前根字号为 16px），标签及删除按钮悬浮前后背景一致，名称与值分别使用有效的浅/深主题色。局部背景模糊经实际组件确认计算值为 `blur(4px)`，删除图标自身无模糊，仍透明覆盖且不占位。模拟接口删除点击和 390/320px 无横向溢出检查通过，样式门禁与差异检查通过；本轮仅局部样式调整，未重跑完整构建/类型检查。

标签交付检查：5 个变更样式文件通过现有样式门禁，三种语言 JSON 解析与差异空白检查通过；在 `runtime-ui` 执行 `pnpm -F jetlinks-web-core build --outDir /tmp/jetlinks-detail-summary/build-tags -- --module-name device-manager-ui`，生产构建通过（27.55 秒，保留已有资源路径与大包告警）。包含单项与批量编辑器的定向 `vue-tsc` 检查仍被依赖文件既有诊断阻断，本次标签组件、模型、hook 与宿主无诊断；工作区无独立 lint 脚本。尚未在真实账号下提交标签请求或加载在线地图，部署前需复验真实保存/删除与地图选点；完整模块类型检查可在 `runtime-ui` 执行 `pnpm exec vue-tsc --noEmit -p modules/device-manager-ui/tsconfig.json`。

验证：头部动作、数量跳转、设备页签、权限及产品切卡确认合计 20 项测试通过；设备模块生产构建和三个相关模块联合构建通过。真实组件浏览器检查覆盖宽屏、1280px、窄屏及长中英文，ID 复制保留完整字符串，操作区允许窄屏换行。样式门禁通过；全模块类型检查仍有依赖文件错误，本次修改文件无诊断。真实账号下的设备入口和权限组合尚待验收；命令及公共契约见 core `src/components/DetailHeader/README.md`。

## 通信链路列表滚动

当前行为（S 级局部样式修复）：`views/device/list/components/device-detail/IotDeviceTraceTab.css` 为 `.trace-list-panel` 增加随视口变化的高度上限与 `min-height: 0`，标题栏保留在滚动区外；`.trace-list` 继续承担内部滚动，并以 `overscroll-behavior-y: contain` 阻止列表到达边缘后带动整页。仅调整列表面板样式，沿用已有双栏与窄屏单栏布局，不改变数据订阅、排序、清空或设备指令。

验证：scoped CSS 编译、在 `runtime-ui` 执行 `node ../ui/scripts/check-ui-style.mjs --files modules/device-manager-ui/views/device/list/components/device-detail/IotDeviceTraceTab.css` 及模块 `git diff --check` 通过；模块生产构建通过（54.56 秒，命令同下节）。真实本地 9200 页面在 1280×720 视口下接收超过 20 条链路记录，列表可见高度 242px，滚动位置可从 0 移到 526px 及底部 904px；标题顶部保持 408px，调试区顶部保持 407px，窗口与外层面板滚动位置均为 0，列表边缘不会带动整页。链路详情抽屉打开、760px 宽度、核心头部渐变样式及关闭通过。仅有 CSS 变化，复用下节类型检查限制，未重复执行完整类型检查；工作区无 lint 脚本。原 1513×899 页面已恢复到通信链路页签，面板高度为 467px、列表可见高度为 421px；窄屏单栏未另行复验。

## 统一复用核心抽屉组件

当前结论：运行时 `device-manager-ui` 中所有现有 `JlDrawerShell` 调用统一使用 `runtime-ui/jetlinks-web-core/src/components/JlDrawerShell/index.vue`。核心组件已经通过组件插件全局注册；本模块沿用相邻组件的显式路径导入方式，直接从 `@jetlinks-web-core/components/JlDrawerShell/index.vue` 导入，便于核对依赖来源。

实现入口：

1. `views/device/list/components/IotTodoHandlerDrawer.vue` 和 `views/device/list/components/device-detail/` 下的 `IotDeviceDetailOverlays.vue`、`IotDevicePropertyCardsTab.vue`、`IotDeviceRuntimeTab.vue`、`IotDeviceTraceTab.vue` 共 5 处已直接导入核心组件，保留各自的开关、宽度参数、标题、业务内容、事件与插槽。
2. 已删除 `views/device/list/components/common/JlDrawerShell.vue`，模块源码无残留本地导入，不保留转发包装；后续抽屉壳层修复与样式调整由 core 统一维护。

范围边界：仅修改 `runtime-ui/modules/device-manager-ui`；不修改核心组件实现、运营端 `ui/`、其他业务弹层、接口、权限或路由。当前工作区已有的概览趋势图等改动不属于本次迁移。

兼容性：核心组件支持现有调用方的 props、事件与插槽；迁移后采用核心组件头部样式及其视口宽度约束（通常预留 32px）。

验证结果：交付复核中，7 个变更 Vue SFC 的脚本、模板与内联样式编译及核心导入解析通过，1 个 TypeScript 文件语法编译通过；core 中 `node --test tests/drawerShell.test.mjs` 1/1 通过，覆盖关闭期间宽度保持、400px 视口响应及监听清理；模块中 `node --test tests/deviceDetailContent.test.mjs tests/deviceDetailTabs.test.mjs tests/iotDeviceTraceMessageLink.test.mjs tests/deviceDetailDashboard.test.mjs tests/unifiedDeviceTabs.test.mjs` 28/28 通过。模块 `git diff --check` 通过。在 `runtime-ui` 执行 `pnpm -F jetlinks-web-core build -- --module-name device-manager-ui`，模块生产构建通过（约 63 秒；仍有资源解析、Rollup 配置、循环依赖、CSS 注释及大包告警）。

交付入口：抽屉复用、链路列表滚动、消息趋势及统一列表省略显示的代码提交为 `70a6a4c`，合入 `2.20` 的 PR 为 [#363](https://github.com/jetlinks-v2/device-manager-ui/pull/363)。

验证限制：工作区与模块未配置 lint 脚本。在 `runtime-ui` 执行 `node node_modules/vue-tsc/bin/vue-tsc.js -p modules/device-manager-ui/tsconfig.json --noEmit --pretty false`，完整类型检查未通过，共 1824 项诊断，涉及未修改文件中的依赖声明、API 泛型、共享组件及页面类型；本次 5 个组件与核心抽屉组件均无诊断，类型基线修复后仍需重跑。浏览器已确认本地 9200 的设备详情、设备数据及通信链路空态可打开；后续在真实链路数据下补充验证，链路详情已采用核心头部渐变样式，打开、760px 宽度及关闭均通过。其余迁移抽屉的开关、底栏及长内容滚动仍需有可用入口时复验。发布需要更新运行时前端静态资源。

## 边缘节点大模型仓库查询权限

目标：修复边缘节点大模型仓库 Search 命令因缺少 `ai-agent-llm-provider:query` 返回 403。影响范围：运行端 `device-manager-ui/baseMenu.json` 的统一设备列表菜单初始化权限，不修改后端接口或运营端菜单。

实施：在设备列表菜单附加模型供应商 `query` 权限；该权限也覆盖同一资源的其他查询接口，影响所有获得该菜单的用户。已有环境需重新初始化菜单并验证授权生效，具体认证刷新要求以环境实际行为为准。

验证：检查菜单权限配置及差异；部署后由用户在现有环境确认初始化和大模型仓库查询，尚未验证真实账号或权限边界。

## 设备详情启停权限

目标与范围：修复统一设备详情中视频设备缺少启用/禁用按钮的问题，归属运行时 `device-manager-ui`，入口为 `views/device/list/hooks/useDeviceDetailPermissions.ts`。启停调用设备实例接口，使用当前设备列表入口或 `device/Instance:action` 授权；业务 Provider 的菜单不一定定义 `action`，例如 `video/resources`，不能把该按钮作为额外前提。编辑、删除继续保留原有设备实例与业务模块权限检查。

实现：启停在完成设备实例授权判断后直接返回结果；编辑、删除继续检查业务 Provider 的对应按钮。`tests/deviceDetailPermissions.test.mjs` 增加真实 Provider 存在时的权限场景，覆盖视频、有无设备实例授权及编辑/删除权限边界。仅调整详情权限判定，不新增菜单权限，不改变接口、路由、启停请求和运营端 `ui/`。

验证：模块根执行 `node --test tests/deviceDetailPermissions.test.mjs`，10/10 通过；新增的两个视频授权用例在修复前失败、修复后通过，媒体权限或编辑权限不能代替设备实例启停授权，网关与原物联入口行为保持兼容。`git diff --check` 通过。在 `runtime-ui/jetlinks-web-core` 通过现有 Vite CLI 执行 `node --max_old_space_size=8192 --max-semi-space-size=64 ../node_modules/vite/bin/vite.js build -- --module-name device-manager-ui`，模块生产构建通过（44.12 秒，保留资源路径和大包告警）。本地 `http://localhost:9200/#/resources/devices/list/Detail/34020000002000000159?type=video&tab=overview` 已显示“启用”，点击后确认弹层正常，未提交真实设备状态变更。

验证限制：工作区与模块均无 lint 脚本。完整类型检查在 `runtime-ui` 执行 `node node_modules/vue-tsc/bin/vue-tsc.js -p modules/device-manager-ui/tsconfig.json --noEmit --pretty false`，被未改动的 `views/device/Product/ResourcePackage/index.vue:187:23` 与 `views/link/Certificate/type.d.ts:2:30` 的 TS1005 语法错误阻断；修复这些基线错误后需重跑。尚未执行真实设备启用/禁用请求联调。

## 网关设备详情初始化权限

节点菜单在 `device-manager-ui/baseMenu.json` 中与「产品与设备」同级，使用设备资产范围。列表、详情和插件下发按 `iot-user-edge-node-list` 的按钮授权校验。远程调试与算法配置分别使用 `remote`、`algorithms`，插件下发使用 `update`。设备菜单的同名按钮不能授权节点操作。

已有项目上线时需同步菜单，为原来管理节点的角色分配「边缘节点」的查看、所需操作及对应数据范围。仅管理设备的角色无需分配节点菜单。重新登录后，用只有节点权限的账号验证列表、状态、分组、详情和已授权操作。节点详情由 `edge-master-ui/views/workbench/gateway/GatewayDetailPage.vue` 承载。

| 网关详情调用 | 补齐的菜单权限 |
| --- | --- |
| 解绑和同步启停子设备（含批量） | `edge-action-sync:save` |
| 删除网关子设备 | `edge-action-sync:delete` |
| 视频设备详情、视频通道同步（含扫描接入后的同步） | `media-device:query/save` |
| 视觉任务目标、通道绑定、模型部署、设备事件算法配置 | `ai-edge-task:query/save`、`ai_model:save`、`ai_device_event_mapping:query` |
| 绝对地址的算法事件媒体 | `edge-manager:proxy_request`，相对地址仍走原有 API 代理 |
| 固件升级失败重试 | `firmware-upgrade-task-manager:deploy`，由 `/firmware/upgrade/task/_start` 校验 |

原有的网关启停、边端 API 代理、媒体通道列表、大模型仓库和固件任务查询权限保持不变。网关直播、录像、云台及扫描继续复用原边端代理，不引入独立视频菜单的权限。

## 网关列表引导扩展

当前方案：Provider 提供可选列表引导组件，统一列表传递激活状态与手动接入意图，接收列表刷新事件；弹窗、待办、偏好和轮询由 edge-master-ui 持有。每次进入或切回边缘节点页均检查待办，仅存在待完善项时显示“网关待完善配置”，无待办时不弹窗，保留“不再提示”偏好；点击“接入网关”或 `action=create` 时优先显示扫码说明，确认、关闭或 Esc 后等待关闭动画完成，再按待办结果决定是否显示配置弹窗。创建后检查、页面恢复和轮询遵循相同规则，已打开弹窗重新查询为空时关闭。普通进入不自动弹扫码说明，筛选／翻页不重开；其他分类沿用原有新增入口。跨模块复用走注册表，不修改菜单权限、后端和运营端。关键入口为 deviceListProvider.ts 与 views/device/list/unified/，弹窗触发及优先级由 edge-master-ui 的 `views/workbench/gateway/guide/useGatewayListGuide.ts` 负责。

当前契约：`DeviceListProvider.listGuide?: Component` 接收 `active`、递增的手动接入 `request`、可选 `projectId`，发出 `refresh`。`useUnifiedDeviceActions.ts` 优先将扩展分类的手动按钮及 `action=create` 交给引导；无扩展时继续使用原组件／路由入口。`unified/index.vue` 传入 `resolveIotProjectId(route, '')`，避免默认示例项目进入偏好键。引导实际逻辑及独立视频详情由 edge 模块负责，查询不附带设备列表的搜索、分页或范围条件。

触发与优先级验证：edge 待办引导测试 44/44 通过，含所有空结果入口不弹出及已打开弹窗在重新查询为空时关闭；与扫码测试合计 47/48 通过，唯一失败是修改前已存在的设备列表旧下拉菜单正则。edge 完整 typecheck 前后均为 378 条既有诊断，无新增；edge 与 device 联合生产构建、两模块差异检查通过，未配置 lint。本模块仅更新说明，源码与接口保持不变；真实浏览器联调仍待执行。命令与验证限制见 [网关功能说明](../../../../edge-master-ui/docs/设备资产我的网关列表说明.md) 的“网关接入与待完善配置引导”。

原接线验证：edge 模块的网关引导与详情定向测试 37/37 通过，包含本模块激活状态、项目上下文、刷新及手动接入接线契约；本模块现有分类、状态与批量回归 6/7 通过，批量权限测试的旧 `<table-actions>` 正则在 HEAD 同样失败，本次未改变权限行为。`pnpm -F jetlinks-web-core build -- --module-name device-manager-ui` 生产构建和 `git diff --check` 通过；工作区／模块未配置 lint。`pnpm exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit` 仍被既有 `views/link/Certificate/type.d.ts:2` TS1005 阻断，修复后需重跑。浏览器用模拟接口验证引导宿主的顺序、跳转和偏好；真实统一列表、用户／项目切换与权限联调仍待部署环境验收。详见 [网关功能说明](../../../../edge-master-ui/docs/设备资产我的网关列表说明.md)。

## 设备详情物模型继承提示

目标与范围：运行时 `device-manager-ui` 的设备详情物模型页使用 `j-ellipsis` 展示继承提示，超出可用宽度时单行省略，悬浮查看完整文案。实现入口为 `views/device/components/Metadata/index.vue`，由 `views/device/list/components/IotDeviceDefaultDetailContent.vue` 复用。

实施：使用现有 `j-ellipsis`，保留既有宽度计算、翻译和物模型操作。真实 Tabs 页中，组件文本节点未带当前 SFC 的 scoped 标记，原 `.desc` 样式未命中，继承的 `white-space: nowrap` 导致只有横向溢出，无法触发基于高度的省略和 Tooltip；提示容器也缺少居中约束。通过容器内的 `:deep(.desc)` 将换行与宽度约束作用到实际文本节点，容器使用 flex 垂直居中，并移除文本固定上边距。仅修改运行时前端，不调整运营端、接口、权限或路由。

验证结果：同步最新 `2.20` 基线后，Vue 脚本、模板与 scoped Less 编译通过，确认编译后的后代选择器能跨越组件边界，组件为 233 行；`git diff --check` 及在 `runtime-ui` 执行 `node ../ui/scripts/check-ui-style.mjs --files modules/device-manager-ui/views/device/components/Metadata/index.vue` 通过。`pnpm run build:modules device-manager-ui` 通过（11,169 个模块，1 分 2 秒），保留现有资源路径、输出配置、循环分块、CSS 注释及大包告警。此前已在真实页面 `http://localhost:9201/#/resources/devices/list/Detail/2112790596200452096?type=device&tab=thing-model` 验证省略号、悬浮完整英文 Tooltip 和垂直居中：1479×899 视口下文本宽 456px、可见高度 20px、内容高度 41px；默认较窄视口下宽 146px、可见高度 20px、内容高度 123px。两种尺寸中，文本与页签导航的垂直中心偏差均小于 0.01px，旁边 Model TSL 操作保持可见；临时视口设置已恢复。先前的独立预览未覆盖 Tabs 的 scoped 样式和继承规则，不能作为真实页签的验收依据。

验证限制：工作区和模块未配置 lint 脚本；本次重新执行 `pnpm exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit --pretty false`，完整检查仍被未改动的 `views/link/Certificate/type.d.ts:2:30` TS1005 语法错误阻断，修复后需重跑，不能据此宣称完整类型检查通过。浏览器复用上述真实页面记录，本轮未重跑；无接口或业务行为变更。

交付：功能提交 `7b263e6`；分支 `codex/2.20-device-metadata-ellipsis-fix`；PR：[device-manager-ui#335](https://github.com/jetlinks-v2/device-manager-ui/pull/335)，目标分支为 `2.20`。

## 设备接入详情数据源

目标与范围：运行时 `device-manager-ui` 的设备详情按设备 ID 查询接入信息，统一使用后端 `GET /device/instance/{deviceId}/access/detail`。接口在设备资产权限边界内返回接入网关、协议、传输配置、通道信息及启用状态，前端不再通过产品接入 ID 查询 `/gateway/device/{accessId}/detail`，从而避免设备详情依赖网关管理权限。

实现入口：`api/instance.ts#queryDeviceAccessDetail` 供旧版设备详情与诊断页使用；新版设备详情由 `views/device/list/services/iotDeviceDetailReal.service.ts#getDeviceAccessDetail` 封装，`useIotDeviceAccessDetail.ts`、`deviceDetailAccess.service.ts` 分别提供页面与智能体摘要数据。调用方直接消费接口返回的 `protocolId`、`protocolDetail`、`transportDetail`、`channelInfo` 和 `enabled`。

边界与验证：只调整设备详情的接入信息查询，不替换设备库产品同步等以接入配置 ID 为语义的网关接口，也不修改运营端 `ui/`。运行端生产构建已通过；本地 Vite 源码已确认生成 `/device/instance/${deviceId}/access/detail` 请求。该接口依赖配套后端版本，前后端未同时部署时会返回资源不存在，仍需在集成环境验证资产权限允许与拒绝两条路径。

## Modbus 映射组件与国际化

当前结论：已按业务职责原样拆分原 6,897 行组件，主入口缩减为 56 行，补齐 396 对中英文国际化资源。以 Git 基线中的原文件为事实来源，保持原业务逻辑、中文内容、DOM 结构、控件参数、样式值及顺序；英文布局扩展仅在英文语言条件下生效。

影响范围：运行时 `device-manager-ui` 的 `views/device/Instance/Detail/Parsing/ModbusMapping.vue`、相邻 `modbus/` 子组件与 hooks、列表详情共用入口，以及模块中英文资源。旧解析页只接入国际化，中文仍使用其原文。

实现入口：

1. `views/device/Instance/Detail/Parsing/modbus/mapping/`：映射表、属性/地址/解析编辑、配置抽屉和地址说明。`modbus/debug/`：编解码调试、报文可视化及响应导入。共 15 个子组件，每个均少于 300 行；原模板片段与空白保留。
2. `modbus/useModbusMapping.ts` 负责组合状态；业务 hooks 与 `modbus/protocol/` 按原声明搬迁地址、解析类型、字节布局、配置序列化、报文分析、模拟报文、解码、编码与导入规则，保留原事件、watch、防抖、生命周期及请求顺序。
3. 中文资源逐字对应原文件，保留富文本标签、标点和格式；英文使用 Holding Register、Input Register、Coil、Discrete Input、Unit ID、Function Code、Mask Write Register 等行业术语。
4. 原选择器、声明值和顺序保存在各组件 scoped less 中。`modbus/responsive.less` 仅在 `.mm-locale-en` 或 `.mm-fill-modal-en` 下提供英文换行、窄调试栏与弹窗滚动适配，中文不使用这些规则。

边界：不调整业务规则、缓存策略、请求时序、错误处理、拖拽行为、中文措辞或中文视觉；不修改运营端 `ui/`、后端、路由、菜单、权限与物模型。`loadConfig`、`saveConfig`、`addMapping`、`loading`、`saving` 对外契约保持原样。

验证结果：

- 在模块根执行 `node --test tests/modbusMappingRules.test.mjs`，13 项通过，覆盖原地址规则、类型筛选、字节布局、持久化契约、报文格式、位/字可视化、响应导入、编解码接口及国际化资源。
- 18 个 Vue SFC 的脚本与模板编译通过；396 对资源键及占位符核对通过；196 段业务声明与生命周期代码在反解国际化后，与原文件 AST 对照无差异；`git diff --check` 通过。
- 使用真实组件及模拟 API，在同一浏览器页签、1440×900、相同数据与状态下对照原版和拆分版：初始页面 475 个元素、新增空行 541 个元素、寄存器解码 633 个元素、线圈解码 536 个元素的文本、属性、位置尺寸及 29 项计算样式无差异；配置抽屉 206 个元素、多寄存器导入弹窗 92 个元素的文本、位置尺寸及所核对的 15 项样式无差异。最终英文适配完成后，再次确认中文空行页面与导入弹窗无差异。
- 英文页面在 1440×900、1280×720 和最窄调试栏下完成检查，无页面横向溢出；抽屉正文滚动正常，导入弹窗的底部按钮保持可见，多寄存器拆行预览与读写模式切换可用。列表详情共用入口在模拟 API 下成功调用 `loadConfig`、`saveConfig`，保留对外 ref 方法。
- 在 `runtime-ui` 执行 `pnpm -F jetlinks-web-core build -- --module-name device-manager-ui`，最终生产构建通过（11,157 个模块，1 分 55 秒）；保留既有资源路径、输出配置、循环分块与大包告警。

验证限制：完整 `pnpm exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit` 被未改动的 `views/link/Certificate/type.d.ts:2` TS1005 语法错误阻断；另对上述 18 个 SFC 及其依赖运行定向 typecheck，本次文件无诊断，依赖链仍有既有类型与声明错误，不能据此宣称完整 typecheck 通过。工作区和模块未配置 lint 脚本。实际设备详情页的接口受 403 限制，本次浏览器对照使用模拟 API，尚未完成真实后端和设备联调。

### 调试标签栏宽度

设备详情共用的 `views/device/Instance/Detail/Parsing/modbus/layout.less` 为两个调试标签预留 1px 的测量余量，避免 Ant Design Vue 使用取整后的容器宽度与标签的小数像素坐标比较时误判溢出。

原页面在 1394×900 视口复现「更多」按钮反复显隐，标签栏高度在 30px 与 52px 之间跳变。本地使用实际调试组件与模拟设备状态，在 1394×900 和 1024×768 视口完成 66 项布局与切换检查，覆盖中英日文、相邻宽度、分隔条拖动和窄屏堆叠。鼠标点击和键盘回车均可切换面板。

模块根运行 `node --test tests/modbusMappingRules.test.mjs`，13 项通过。Scoped Less 编译、`git diff --check` 及设备管理模块生产构建通过，构建仍有资源路径、输出配置、循环分块、CSS 注释和分块体积告警。运行时工作区未配置独立 lint 脚本，`pnpm exec vue-tsc --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json` 仍报告 `jetlinks-web-core/src/api/account/center.ts` 等位置的类型诊断。实际设备详情页待部署后复验。


## 按部署方式配置设备搜索项（已实施）

目标与范围：运行时资源中心设备列表的搜索项按部署方式区分。归属 `device-manager-ui`，字段事实源为 `deviceListFilter.ts#getDeviceListFilterFields`，由 `views/device/list/unified/useUnifiedDeviceList.ts` 传给 `components/IotDeviceAssetSearchBar.vue`；条件查询、URL 解码及批量操作继续复用同一份字段配置。

实现规则：

1. 复用 `jetlinks-web-core/src/utils/deployment.ts#isPrivateDeployment`；`VITE_APP_ENVIRONMENT` 为空时使用私有化字段，非空环境保留现有精简字段。
2. 私有化搜索项与 `views/device/Instance/index.vue` 对齐：设备 ID、设备名称、产品名称、创建时间、状态、产品分类、接入方式、设备类型、所属组织、标签、说明。“所属组织”沿用参考页的动态显示条件，仅非社区版且存在 `system/Department` 菜单时提供。复用现有产品、分类、设备接入及组织树查询和国际化资源；产品与接入配置支持远程名称搜索、按已选 ID 回查显示名称，分类和组织保留树形层级。
3. SaaS 保留设备名称、设备 ID、设备类型、接入方式、产品五项；设备类型使用直连设备、网关子设备、网关设备选项，接入方式使用已安装设备库中的 `accessProvider/accessName` 去重选项，继续按 `accessProvider` 查询。私有化的接入方式则按参考页选择具体接入配置，提交 `accessId`。
4. `getDeviceListSearchTerms` 将分类、具体接入配置和接入 Provider 转为 `productId$product-info` 关联条件；说明映射为 `describe`，标签展开为保留 AND / OR 关系的条件组。标签复用 `views/device/Instance/components/TagSearch.vue`，同时补全其 `change` 事件值，并修复超过三项、清空及逻辑连接符回显。
5. 所属组织复用 `api/product.ts#queryOrgThree`，按组织名称展示完整树路径；节点值为 `id$dim-assets` 所需的设备资产关联条件，`assetType` 为 `device`、目标类型为 `org`。查询列已携带 `dim-assets` 操作符，提交时移除编辑器使用的 `eq`，与实例页查询协议一致；URL 回显继续使用同一份树形字段配置。
6. 私有化筛选字段仅依赖部署、权限和语言；空间 / 分组侧栏、设备分页结果及设备库加载不重建字段，避免清空已选产品名称并重复按 ID 回查。SaaS 产品与接入方式选项继续响应已安装产品和当前设备的名称补齐。

影响边界：仅修改 `runtime-ui/modules/device-manager-ui` 的搜索配置、共享标签编辑器及相关回归测试；参考页复用的标签编辑器同步获得回显修复，未调整其搜索字段配置。通用搜索外壳、运营端 `ui/`、后端接口、菜单、权限和左侧范围筛选保持原有行为。

验证结果：

- 在模块根执行 `node --test tests/deviceListFilterDeployment.test.mjs tests/deviceSearchQueryContract.test.ts tests/deviceProductQuery.test.mjs`，10 项通过，覆盖部署字段集合、组织的版本与菜单显示边界、组织层级和设备资产查询、远程选项、URL 编解码、关联条件、日期、说明及标签编辑器回显和提交。
- `TagSearch.vue` 与 `IotDeviceAssetSearchBar.vue` 的 Vue 脚本和模板编译通过；`git diff --check` 通过。
- 补齐所属组织后，在 `runtime-ui` 执行 `pnpm -F jetlinks-web-core build -- --module-name device-manager-ui --VITE_APP_ENVIRONMENT=`，私有化生产构建通过（11,138 个模块，1 分 27 秒）；产物输出到模块 `dist/`，保留既有资源路径、大包与输出配置告警。
- SaaS 页面已确认仍有五项筛选，设备类型展示三个中文选项；选择直连设备后结果由 4 条变为 3 条，刷新仍回显且保留筛选，清空后移除 URL 的 `q` 并保留原有范围参数。

验证限制：在 `runtime-ui` 执行 `pnpm exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit`，被未改动的 `views/link/Certificate/type.d.ts:2` TS1005 语法错误阻断，修复后需重跑；工作区和模块未配置 lint 脚本。尚需在对应部署环境验证 SaaS 接入方式选择及私有化筛选（含所属组织）的完整页面交互；这些条件的字段配置与查询转换已有上述自动化检查。部署方式在构建时确定，切换需要重新构建。

## 范围树计数量词

目标与范围：运行时 `device-manager-ui` 左侧空间 / 分组树的中文计数保留“台”，英文只展示数字，避免将量词译为 `devices` 后挤占计数列并换行。按 S 级局部修复，调整 `locales/lang/en.json` 的 `IotDeviceList.scope.deviceCount` 为 `{count}`，沿用 `views/device/list/hooks/useIotDeviceScopeSidebar.ts#countText` 与现有侧栏布局；不改筛选、统计、接口或运营端 `ui/`。

验证结果：所有模块语言资源 JSON 解析通过；实际 Vue I18n 中英文计数渲染 8 项检查通过，覆盖 `0`、`1`、`36`、`9999`，英文无量词，中文保留“台”；`git diff --check` 通过。

验证限制：在 `runtime-ui` 执行 `pnpm exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit` 被未改动的 `views/link/Certificate/type.d.ts:2` TS1005 语法错误阻断，修复后需重跑。本模块与工作区无 lint 脚本；本次仅调整翻译资源，未运行生产构建或浏览器验证，发布前可执行 `pnpm -F jetlinks-web-core build -- --module-name device-manager-ui`，并在英文设备列表的空间 / 分组树确认计数单行展示。

## 概览累计活跃时长

目标与范围：运行时 `device-manager-ui` 设备概览的累计活跃时长按“天、小时、分钟”完整显示，例如 `2621h 00m` 显示为 `109天 5小时 0分钟`；卡片与趋势提示复用 `components/device-detail/iotDeviceOverviewCharts.ts#formatDuration`，入口为 `components/device-detail/IotDeviceOverviewTab.vue`。

实施与边界：按 S 级局部调整，将毫秒值截取为整分钟，再拆分为天、剩余小时和剩余分钟，并同步中英文文案。累计时长卡片的数值横跨两列，窄宽度下按时长分段换行，小趋势图移到说明行，避免分钟被截断；对应展示与样式现位于 `visDashboard/DeviceDetail/components/StatPanel.vue`，默认布局为紧凑宽度预留足够高度。保留零值与负值归零行为；不改变累计在线时长数据来源、接口和其他时长指标，不修改 `ui/`。验证跨小时、跨天与零值，并检查卡片完整显示。

验证结果：实际 `formatDuration` 函数的 10 个中文边界值与 1 个英文文案检查通过，覆盖零值、负值、整分钟截取、跨小时、跨天及长时长；TypeScript 语法检查与 `git diff --check` 通过。在 `runtime-ui` 执行 `pnpm -F jetlinks-web-core build -- --module-name device-manager-ui` 生产构建通过（1 分 14 秒，保留大包告警）。本地 `http://localhost:9200/#/resources/devices/list/Detail/2064898513186066432` 已确认累计时长完整显示为“109天 5小时 7分钟”，小趋势图保留。

验证限制：模块与工作区未提供 lint 脚本；`pnpm exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit` 被未改动的 `views/link/Certificate/type.d.ts:2` TS1005 语法错误阻断，修复后需在 `runtime-ui` 重跑该命令。尚未验证其他视口下的换行效果。

## 设备数据属性卡片趋势

目标与范围：`device-manager-ui` 的设备数据属性卡片始终保留趋势区域，在 `components/device-detail/IotDevicePropertySparkline.vue` 中按物模型声明类型决定是否绘制折线。复用 `components/device-detail/useIotDevicePropertySparklineData.ts#isNumericProperty`，仅 `int`、`float`、`double`、`long`、`number` 显示趋势；字符串（包括纯数字字符串）、密码、时间、地理位置等非数值属性统一显示“暂无趋势”占位。

实施与边界：按 S 级局部修复，导出现有数值类型判断；趋势组件对非数值属性返回空展示数据，复用原有空态。`components/device-detail/IotDeviceDataTableTab.vue` 保持渲染趋势组件；不改变属性值、数据详情弹窗、读写操作、聚合查询或订阅，不修改 `ui/`。主要风险是将纯数字文本误判为数值，判断依据必须保持为 `valueType.type`，缺失时回退到 `dataType`。

验证结果：属性卡片与趋势组件的 Vue 脚本、模板编译和 TypeScript 语法检查、`git diff --check` 均通过；在 `runtime-ui` 执行 `pnpm -F jetlinks-web-core build -- --module-name device-manager-ui` 生产构建通过（47.94 秒，保留既有 CSS 注释、资源路径与大包告警）。本地 `http://localhost:9201/#/resources/devices/list/Detail/2097962396260003840?type=device&tab=data` 已确认地理位置、密码、时间、字符串均显示“暂无趋势”，没有图表；A/B/C 三个数值属性保留原有未上报空态。

验证限制：模块与工作区未提供 lint 脚本；`pnpm exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit` 被未改动的 `views/link/Certificate/type.d.ts:2` TS1005 语法错误阻断，修复后需在 `runtime-ui` 重跑该命令。当前设备的数值属性尚未上报，浏览器已验证趋势区域保留，未覆盖有历史数值时的实际曲线。

### 多数值属性实时与聚合趋势修复

Zentao #42612 的修复覆盖 `services/iotDeviceDetailReal.service.ts` 和 `components/device-detail/useIotDevicePropertySparklineData.ts`。单属性 WebSocket 帧先按 `property` 字段归一化，避免订阅属性名为 `value` 等测量字段时串值。实时点优先读取有限的 `rawValue`，格式化数值会移除千分位逗号并拒绝空值、布尔值和空引用。趋势窗口允许服务器时间略超浏览器时间，聚合查询在多属性模式下只接受属性作用域字段，单属性模式保留通用聚合字段回退。

回归验证在模块根执行 `node --test tests/deviceDetailRealtimeRequestWatchers.test.mjs tests/devicePropertySubscriptionLifecycle.test.mjs tests/iotDeviceDetailP0.test.mjs tests/iotDeviceWorkbenchP0.test.mjs`，75 项通过。`git diff --check` 通过。模块级 `vue-tsc` 因仓库既有内存占用达到 Node 上限，尚未完成。

## 设备数据属性详情弹窗

`device-manager-ui` 的 `components/device-detail/IotDevicePropertyDetailModal.vue` 底栏仅显示「确认」，点击直接关闭，不提交数据；保留右上角关闭入口。不改变属性历史查询、列表、图表或单条记录详情。

验证：设备管理模块生产构建通过；属性历史请求回归 7 项通过。Chrome 组件测试使用模拟的 B11 历史数据，确认底栏无「取消」，点击「确认」可关闭，重新打开及右上角关闭正常；未连接真实设备联调。模块无独立 lint 命令；在 `runtime-ui` 执行 `pnpm exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit --pretty false` 未通过（既有核心 API 泛型与共享组件等类型错误），类型基线修复后需重跑。

## 范围树名称搜索

目标与范围：在 `device-manager-ui` 的范围侧栏分段器与树之间增加 `a-input`，通过 `prefix` 插槽展示搜索图标，支持清空。`components/IotDeviceScopeSidebar.vue` 负责展示，`hooks/useIotDeviceScopeSidebar.ts` 复用公共树过滤能力按名称筛选，保留匹配节点的父级路径并展开结果；清空后恢复完整树，无匹配时展示空态。搜索文案同步补齐中英文资源。

实施边界：搜索仅作用于已加载的空间 / 分组树，不改变设备列表查询、范围选择事件、统计或后端接口，不修改 `ui/`。按局部 S 级改动实施。

验证结果：侧栏 Vue 脚本、模板、样式编译与新增中英文文案检查通过；`git diff --check` 通过。本地 `http://localhost:9200/#/resources/devices/list?scopeType=area` 已确认搜索框位于分段器与树之间、左侧显示搜索图标；搜索“接待”展示“北京南华区 → 富国街 → XX大厦 → 1楼接待”路径，清空恢复完整树，无匹配时展示“暂无匹配结果”；分组搜索“项目”仅显示两个匹配分组，切换范围清空关键词，搜索期间设备列表仍为 33 条。

验证限制：`pnpm exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit` 被未改动的 `views/link/Certificate/type.d.ts:2` TS1005 语法错误阻断，修复后需重跑。本模块与工作区无 lint 脚本；`pnpm -F jetlinks-web-core build -- --module-name device-manager-ui` 生产构建通过（9,633 个模块转换，保留既有 CSS 注释与输出配置提示）。

交付入口：提交 `924e423`；PR https://github.com/jetlinks-v2/device-manager-ui/pull/315。

## 范围树滚动区布局

目标：将 `views/device/list/components/IotDeviceScopeSidebar.vue` 的侧栏内容改为纵向弹性布局，使范围树滚动区占用剩余高度，分组创建按钮保留在底部。仅调整样式，不改范围筛选、树节点、权限或接口；样式差异与 `git diff --check` 已核对。按本次交付要求不执行构建，也未运行 lint、typecheck 或浏览器验证，长列表及不同容器高度下的实际滚动效果仍需人工复核。

## 统一列表状态快捷筛选（2026-09-22）

目标：将“在线 / 离线 / 禁用”从自定义切换外观收敛为与工具栏一致的 Ant Design 按钮组；仍然只有三个状态，默认均不选中，重复点击已选状态清除筛选，不增加“全部”选项。影响范围仅为 `views/device/list/unified/index.vue` 的状态控件展示，保留 `useUnifiedDeviceList.ts#changeStatus`、状态计数、URL 筛选及其他工具栏操作。

实施：复用 `a-button-group`、`a-button` 和 `a-badge`，显示三种状态、各自计数及明确的选中反馈；不改 API、列表字段、范围侧栏或公共 `SwitchGroup`。验证：定向测试、页面逐项点击与重复点击、差异检查；考虑本机性能，不运行全量构建。

验证结果：`node --test modules/device-manager-ui/tests/unifiedDeviceStatusFilter.test.mjs modules/device-manager-ui/tests/unifiedDeviceTabs.test.mjs` 4 项通过，包含页面脚本／模板编译与三状态、再次点击清除筛选的源码契约；本模块 `git diff --check` 通过。`unified/index.vue` 原本已超过 300 行，本次只是局部替换，现为 309 行。浏览器窗口正在由用户操作，本次没有切换或刷新其 SaaS 页签；实际三种状态切换、宽度与颜色仍需在 `http://localhost:9200/#/resources/devices/list?type=gateway` 人工复核。未运行完整 typecheck、lint 或生产构建；发布环境需更新运行时前端静态资源，无后端变更。

## 设备库模板选择弹窗

设备库使用 `api/device-library/index.ts` 从市场模板 `icon` 提取的原图。设备库卡片、选中模板和设备信息中的原图预览按市场返回的完整地址展示。项目产品、自行上传的图片和相对文件路径继续由项目文件服务读取。这里的来源只用于展示，不改写保存字段。回归时用同样的文件路径分别验证市场模板与项目产品。

工作台点击设备模板后，统一设备列表 `unified/useUnifiedDeviceActions.ts` 从 `type=device&action=create&templateId=<能力资源 ID>` 读取一次性意图，按列表的新增按钮权限校验并清理创建参数。`hooks/useIotAddDeviceDrawer.ts` 复用设备库的精确回查，匹配后将模板带入可修改的设备信息步骤，用户确认前不安装、不创建设备。模板失效时保留正常选择路径。验证覆盖跨页模板、重复进入、无权限、选择失效、取消和旧产品引导。

更换模板时，`api/device-library/index.ts` 在 SaaS 环境通过 `_query` 读取总数。私有化部署通过 `_search` 获取数组页，满页时额外查询下一条记录，不加载版本资源，仅用于判断能否继续翻页。此时分页中的总数为当前已知下限。

工作台入口验证通过 `node --test tests/{workbenchDeviceTemplate,gatewayProductCreateFilter,productCreatedGuide,iotAddDeviceStepNavigation,unifiedDeviceBatchActions,deviceCreationExtension}.test.mjs` 共 33 项，Vue SFC、TypeScript 语法、三语 JSON 与 `git diff --check` 检查通过。额外运行 `tests/deviceLibraryMarketplaceSupport.test.mjs` 时，网关保存逻辑位置与模板副标题写法的两条既有断言仍失败。未执行完整类型检查、构建和部署环境联调。

`components/IotAddDeviceDrawer.vue` 的设备库模板选择步骤随筛选和卡片内容收缩；`components/IotAddDeviceDrawer.css` 不再为模板列表或空状态预留固定高度。视口较矮时，沿用设备导入弹窗的正文限高与滚动方式，页脚操作保持可见。模板卡片保留统一的最小高度，标签或接入信息换行时可随内容增高，避免压缩底部内距。

验证：本地 Edge 夹具使用真实模板列表、卡片和 Ant Modal，模拟模板数据；同等桌面条件下六张卡片到分页的间距从 120px 降至 16px，确认末页和空结果不会保留整页高度。1280×600、390×780 验证正文可滚动、分页可达且页脚在视口内。`node --test tests/iotAddDeviceStepNavigation.test.mjs tests/productCreatedGuide.test.mjs` 10 项通过，Vue SFC 编译和 `git diff --check` 通过。无独立 lint 脚本；未重新运行全量 typecheck、产物构建或在部署环境联调，完整构建命令为在运行时根目录执行 `pnpm --config.verify-deps-before-run=false build:modules device-manager-ui`。

卡片内距复核：本地 Edge 使用含长说明、标签和接入信息换行的模板验证，桌面与窄屏卡片均保留 `--space-4`（16px）底部内距，同一行卡片保持对齐；窄屏分页及选择卡片后启用「下一步」通过。模板 SFC 编译和上述 10 项回归测试通过。

## 接入设备回退并保留表单

首步按钮修正：`IotAddDeviceDrawer.vue` 的“上一步”显示条件已增加 `currentStep > 0`，仅在非编辑、非创建中的配置步骤显示；选择设备的第一步保留“取消”和“下一步”。已同步调整已有步骤导航检查，表单保留和返回逻辑沿用现有实现。

首步按钮修正交付：修复提交 `db9f67d8`，PR：https://github.com/jetlinks-v2/device-manager-ui/pull/410 ，目标分支 `2.20`。

首步按钮修正验证：在 `runtime-ui/modules/device-manager-ui` 执行 `node --test tests/iotAddDeviceStepNavigation.test.mjs`，两个子检查通过；Vue 模板编译、显示条件执行检查（首步、配置、编辑、创建中，4/4）和 `git diff --check` 均通过。`pnpm --dir runtime-ui exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit` 未通过，报告大量类型错误，包括本次未修改的 `jetlinks-web-core/src/api/account/center.ts` 的 TS2347 和 `visDashboard` 下的类型错误。完整构建及本次浏览器交互未验证，仍需在实际页面确认首步按钮展示与回退体验。

目标：在运行时前端“接入设备”弹窗的设备配置步骤，将取消操作替换为“上一步”；返回设备库模板或产品选择后，用户重新选择设备时继续回显本次打开弹窗期间已经填写的设备信息。

影响范围与 owning module：

- `runtime-ui/modules/device-manager-ui/views/device/list/components/IotAddDeviceDrawer.vue`：在非编辑、非创建中的配置步骤触发回退，不关闭抽屉也不清空表单；回退后的下一次模板或产品选择不应用来源默认名称和图片。
- `runtime-ui/modules/device-manager-ui/views/device/list/components/IotAddDeviceModalFooter.vue`：支持在配置步骤隐藏关闭按钮，仅展示“上一步”和确认动作；编辑模式与安装进度异常时保持现有取消关闭行为。

不做：不修改 `ui/`、后端接口、设备创建提交字段或跨弹窗的表单缓存；关闭弹窗后仍按既有逻辑重置全部临时状态。

实施步骤：

1. 为页脚补充可控的关闭按钮可见性，在新增设备的配置步骤用“上一步”替换“取消”。
2. 回退时仅清除当前选择与专属创建扩展状态，保留本地 `form`、区域和分组配置；重新进入配置步骤复用原有表单。
3. 通过一次性保留标记调整来源默认值写入逻辑，使首次选择保留默认体验、后续更换设备不覆盖用户已经输入的名称或上传图片。
4. 通过模块 typecheck/lint 与浏览器手工验证产品、设备库两条路径的回退、重选和关闭重置行为。

风险与待确认：

- 重新选择的设备不应静默覆盖用户输入；以一次性保留标记跳过回退后的来源默认值。设备 ID、名称、图片、区域、分组、说明、国际化名称均始终回显。
- 专属创建扩展的内部字段由扩展自行管理；通用抽屉只保证通用设备基础信息回显。

验证结果：

- `git -C runtime-ui/modules/device-manager-ui diff --check`：通过。
- `pnpm --dir runtime-ui --filter device-manager-ui test:device-search`：通过（1/1）。
- `node --test tests/iotAddDeviceStepNavigation.test.mjs`：通过（1/1）；覆盖配置页按钮、回退行为与来源默认值不覆盖表单的回归约束。
- `pnpm --dir runtime-ui exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit`：未通过，未触及的 `views/link/Certificate/type.d.ts:2` 存在 TS1005 语法错误。
- `node --test tests/deviceCreationExtension.test.mjs tests/deviceLibraryMarketplaceSupport.test.mjs`：8/9 通过；失败断言来自已修改的 `../jetlinks-media-ui/views/Device/Save/index.vue` 与既有断言不一致，和本次抽屉回退改动无关。
- 浏览器（`http://localhost:9200/#/resources/devices/list`）：产品路径中，配置页仅展示“上一步”和“确定”；填写“回显验证设备”“回显验证说明”后返回产品选择并改选另一产品，名称和说明均按输入值回显，未提交创建请求。

## 范围树固定节点（已实施）

目标：在运行时前端设备列表的“区域”和“分组”范围树顶部，以带图标的固定子节点展示“全部设备”及对应的“未绑定区域”或“未分组”；固定节点使用统一的设备图标，关闭树的内置叶图标，点击后沿用现有范围筛选语义。

影响范围与 owning module：

- `runtime-ui/modules/device-manager-ui/views/device/list/components/IotDeviceScopeSidebar.vue`：移除树外“全部设备”按钮，将固定范围节点交由树统一渲染，并为固定节点与普通范围节点使用可辨识图标。
- `runtime-ui/modules/device-manager-ui/views/device/list/hooks/useIotDeviceScopeSidebar.ts`：将已存在的全部、未绑定区域、未分组筛选 ID 组装为当前树的最顶部固定节点；不改变现有 `change` 事件。

不做：不修改 `useIotDeviceAssetFilters.ts` 中既有的查询条件与路由同步，不调整范围计数、不改变分组维护入口，也不修改 `ui/`。

实施步骤：

1. 在范围树数据的根节点开头添加“全部设备”和与当前 tab 对应的未绑定范围节点，保留现有区域或分组树及其计数。
2. 使用树节点 title 插槽统一渲染图标、名称、计数和仅分组节点可见的管理菜单，固定节点不暴露管理操作；关闭树的内置叶图标，避免与标题图标重复。
3. 验证切换区域/分组、选择全部/未绑定范围/普通范围时，筛选和 URL 参数保持既有语义。

风险与验证：

- 风险：Ant Design Vue 的树节点渲染及选中态需同时覆盖固定叶子和可展开节点，避免固定节点显示无效展开控件。
- 验证：对 `runtime-ui` 执行相关 typecheck/lint（以仓库脚本为准），并在设备列表手工验证两个 tab 的树顺序、图标、计数、选中态与筛选结果。

验证结果：

- `git -C runtime-ui/modules/device-manager-ui diff --check`：通过。
- `pnpm --dir runtime-ui --filter device-manager-ui test:device-search`：通过（1/1）。
- `pnpm --dir runtime-ui --filter jetlinks-web-core build -- --module-name device-manager-ui`：按实际模块目录名执行，当前生产构建通过（9,629 个模块；仍有既有 CSS 注释、资源路径与大包告警）。
- 先前浏览器验证（`http://localhost:9200/#/resources/devices/list`）：区域和分组 tab 均在树顶部显示两个固定节点，未绑定区域和未配置分组与全部设备使用同一设备图标；选择“未绑定区域”后 URL 为 `scopeType=area&scopeId=__iot-unbound-area__`、列表共 12 条，选择“全部设备”后移除 `scopeId`、列表恢复 33 条；选择“未配置分组”后 URL 为 `scopeType=group&scopeId=__iot-unassigned-group__`、列表共 31 条。关闭内置叶图标与回退分段控件自定义样式后的视觉效果仍待复核。

剩余风险：已完成本模块生产构建；范围树的筛选、选中态已在上述本地页面验证，尚未覆盖更多数据层级与浏览器环境。

本模块与工作区均未提供 lint 脚本，未单独执行 lint；模块 `vue-tsc --noEmit` 仍被未改动的 `views/link/Certificate/type.d.ts:2` 语法错误阻断。

本次视觉收敛提交：`0aee5af`；PR：[device-manager-ui#303](https://github.com/jetlinks-v2/device-manager-ui/pull/303)。


## 设备详情概览仪表盘组件化

实现范围（M 级，已实施）：仅修改运行时 `device-manager-ui`，将新版设备详情概览接入资源中心使用的 core `DashBoardCanvas`。主要用户为设备管理员和运维人员，首屏查看单台设备的在线时长、消息、流量、关键属性和近期告警，并保留属性历史入口。

- 组件拆分：在 `visDashboard/DeviceDetail/` 新建独立分组，提供累计活跃时长、今日上行、今日下行、今日流量、消息趋势、关键属性快照、近期告警七个稳定类型。沿用 manifest、运行组件 / 配置组件 / 默认配置三组导出、懒加载及缩略图协议。四张指标卡共用展示面板，不复制请求与图表实现。
- 页面入口：`views/device/list/components/device-detail/IotDeviceOverviewTab.vue` 只负责提供当前设备上下文和装配画布；`IotDeviceDefaultDetailContent.vue` 保持设备详情接线。组件运行不依赖硬编码设备 ID 或路由参数，详情宿主统一绑定当前设备，独立使用时可显式配置设备 ID；缺少设备上下文时展示 CloudEmpty。
- 数据归属：将原 SFC 中的请求、统计归一化和近期告警映射移入分组 services / hooks；复用 `iotDeviceDetailRealApi.queryOverviewSummary`、`queryAlarmByDevice`、现有关键属性选择 / 实时值、属性历史弹窗和格式化。四张指标及消息趋势共享同一次概览统计，错误不伪装为业务零值；上下文按当前项目 / 设备隔离，切换设备立即撤销旧结果，暂停页面 / 卸载清理刷新和订阅。现有累计时长格式与当天统计范围不因组件拆分改变。
- 交互方案：沿用监控感知页及当前三层密度，布局为 `[活跃时长][今日上行][今日下行][今日流量] / [消息趋势整行] / [关键属性快照][近期告警]`；末行默认横向均分；可用宽度不足 900px 时指标按两列排布、趋势与末行卡片占满整行，不足 560px 时提高指标卡高度以完整展示长时长。以设备运行数据为主要视觉锚点，保留加载、失败重试、真实零值和空态，所有文案沿用模块 i18n，样式使用主题 token。
- 消息趋势：`visDashboard/DeviceDetail/components/MessageTrendPanel.vue` 将累计消息数放到标题下方、流量放到右上方，移除底部汇总条；`views/device/list/components/device-detail/iotDeviceOverviewCharts.ts#createMessageTrendOption` 使用右上角原生 ECharts 图例控制上行、下行曲线，绘图区为图例预留空间。沿用现有 `JEcharts`、i18n、数据、统计口径、配色和画布布局。
- 近期告警局部调整（S 级，已实施）：在 `visDashboard/DeviceDetail/components/AlarmsPanel.vue` 将每行排为左侧分色级别、中间名称与原因、右侧完整告警时间；以 `services/alarms.ts` 保留的级别数值选择 `shared.ts#alarmLevelColors` 定义的 Ant Design 标签颜色（超紧急红、紧急橙、严重黄、一般蓝、提醒青；未知级别使用中性标签），文案沿用当前级别字典，原因使用既有 `actualDesc` / `triggerDesc` 映射。移除行内持续时长和独立卡片边框，改用分隔线；不调整接口、查询、画布配置或运营端。名称与原因单行省略，悬浮保留完整名称、触发条件和原因；卡片正文不足 420px 时，右侧日期和时分秒分两行显示。
- 近期告警验证：在设备模块执行 `node --test tests/deviceDetailDashboard.test.mjs`，10/10 通过；目标 Vue 脚本、模板、scoped CSS 和修改的 TypeScript 语法编译通过，`git diff --check` 及在 `runtime-ui/` 执行 `node ../ui/scripts/check-ui-style.mjs --files modules/device-manager-ui/visDashboard/DeviceDetail/components/AlarmsPanel.vue` 通过，SFC 为 45 行。真实 `http://localhost:9201/#/resources/devices/list/Detail/2097962396260003840?type=device` 的名称、原因、蓝色“一般”标签及右侧完整时间已核验；1528px 视口下行宽 568px、660px 视口下行宽 295px，均无横向溢出，窄屏时间高 34px、分两行，临时视口已恢复。完整 `pnpm exec vue-tsc --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json` 在最终分支与最新 `origin/2.20` 基线均返回 1762 条诊断，完整诊断文本归一化行号后完全一致，三个修改的实现文件无诊断，整体类型检查未通过；修复类型基线后需重跑。工作区与模块无独立 lint 脚本；交付复核的模块生产构建通过（11,663 个模块，56.52 秒），命令入口为 `pnpm -F jetlinks-web-core build -- --module-name device-manager-ui`，本次通过 `--outDir` 将产物写入临时目录。
- 近期告警交付：实现提交 `a1c31f1d99b4e80fc4989ed9a5a97b60e9c4866b`；[PR #396](https://github.com/jetlinks-v2/device-manager-ui/pull/396)，目标分支 `2.20`。
- 消息趋势验证：真实 `9200` 页面已确认两条曲线可独立隐藏和恢复；660px 视口下趋势内容宽 295px，汇总行与面板均无横向溢出，临时视口已恢复。目标 SFC 的脚本 / 模板 / scoped CSS 及图表 TypeScript 语法编译、`node ../ui/scripts/check-ui-style.mjs --files modules/device-manager-ui/visDashboard/DeviceDetail/components/MessageTrendPanel.vue` 和模块 `git diff --check` 通过；组件为 28 行。`pnpm exec vue-tsc -p modules/device-manager-ui/tsconfig.json --noEmit --pretty false` 未通过，包含共享依赖声明与未改动 API、系统监控页面等类型诊断，不能据此宣称完整类型检查通过；工作区 / 模块未配置 lint。交付复核已在 `runtime-ui` 执行 `pnpm -F jetlinks-web-core build -- --module-name device-manager-ui`，模块生产构建通过（约 63 秒，告警见上文）。
- 画布能力：与资源中心一致，正式设备详情默认展示上述七项，支持拖动、缩放和本地布局恢复；本次不开放正式页增删组件或全功能设计入口。布局保存复用 core，按账号与项目上下文隔离，切换设备只更新数据，避免串设备请求和状态。组件配置支持标题、刷新间隔及业务展示项，设计预览不发真实设备请求。
- 范围边界：保留详情头部、其他 Tab、设备读写权限、物模型、接口和后端不变，不修改 `ui/` 或资源中心所属模块。不将整个旧页面包成单一大组件，避免无法独立装配和调整。
- 验证计划：先验证注册发现与七种默认配置，再验证共享请求去重、两设备切换及迟到结果丢弃、预览请求隔离、错误 / 零值 / 空态、关键属性分页与历史入口、告警等级及请求次数、宽窄布局和缓存恢复。执行定向 Node 测试、目标 SFC / TypeScript / CSS 语法与 diff 检查；按本机性能约束不执行全量构建。本地 `http://localhost:9200` 通过 Vite 连接 `http://192.168.33.76:9000/api`，已使用登录会话复验设备详情。

关键代码入口：

- `visDashboard/DeviceDetail/manifest.json`、七个子目录的 `index.ts` / `config.ts`：独立发现、默认配置、配置组件与缩略图。
- `visDashboard/DeviceDetail/hooks/context.ts`、`resourcePool.ts`、`useDeviceDetailWidget.ts`：设备 / 账号 / 项目 / API 上下文、共享请求、轮询和订阅生命周期。
- `visDashboard/DeviceDetail/hooks/deviceDetailLayout.ts`、`useDeviceDetailDashboard.ts`：24 列默认布局、组件目录和按账号 / 项目 / 宽度模式隔离的布局缓存。
- `visDashboard/DeviceDetail/services/`、`components/`：统计 / 属性 / 告警边界、展示面板、业务配置和独立编辑预览。
- `views/device/list/components/device-detail/IotDeviceOverviewTab.vue`：仅提供当前设备 / 实时属性上下文并装配画布；旧专用样式已移除。

验证结果：

- `node --test tests/deviceDetailDashboard.test.mjs tests/deviceDetailContent.test.mjs tests/deviceDetailThingModel.test.ts`：25/25 通过；新增 10 项覆盖真实 core 发现协议、默认布局、共享请求、迟到响应、上下文切换、合法零值、失败重试、独立属性订阅、告警映射及资源释放。
- 目标 Vue SFC 的脚本 / 模板 / 样式编译、TypeScript 语法、相对导入、manifest / 中英文 JSON 和 `git diff --check`：通过。
- 本地真实后端页面：七组件正常呈现；五个统计消费者首次仅发一次请求，手动缩放后仍仅一次。卡片高度由 152px 调整到 220px，刷新后恢复 220px；近期告警由右列拖到左列，刷新后保持 x=0。两台真实设备切换与 660px 视口通过，页面无横向溢出。
- 数据缺失场景仅在临时测试页拦截只读响应：8 个关键属性按 6+2 分页，属性 7 历史弹窗请求指向当前设备 / 属性并展示样本值；切换设备关闭旧弹窗并重置分页。非空告警的触发条件 / 原因提示正常；紧凑布局完整显示 `109天 5小时 7分钟`；模拟 503 后五个组件展示错误，点击一次重试仅发一次共享统计请求。
- 临时独立画布复验：配置取消不改变运行值，应用后标题 / 设备 ID / 0 秒刷新配置正确；编辑预览无真实统计请求，切到运行模式只请求配置的设备。上述测试页无 JavaScript 页面异常，测试布局缓存与用户真实缓存隔离并已清理。
- 定向 `vue-tsc --noEmit`：本次新增分组及概览宿主无诊断，但传递依赖链仍有 314 项类型诊断，整体退出码为 2，不能视为类型检查通过；临时检查配置已移除。需在依赖类型基线修复后执行 `pnpm exec vue-tsc --noEmit -p modules/device-manager-ui/tsconfig.json` 复验。
- 本模块 / 工作区没有可用 lint 脚本，未执行单独 lint；按本机性能限制未运行生产构建。生产环境仍需构建并部署 runtime-ui 前端静态资源，无后端服务重启要求。未创建 commit / PR。

## 概览的设备列表入口

SaaS 与私有化概览、资源中心的普通设备入口直接进入“全部”。`unified/useUnifiedDeviceList.ts` 不再根据 `type=device` 临时添加“物联设备”Tab 或附加物联范围；旧链接与详情返回中的该参数同样按“全部”处理，状态和搜索条件继续生效。边缘节点、视频等已有 Provider 的分类入口保持不变；新增设备继续使用统一列表原有抽屉，概览物联指标仍使用 `getIotDeviceScopeTerms()` 的统计口径。物联应用 `/iot-center/` 的独立入口规则保持原有行为。

状态列标题使用 `list.status` 说明在线、离线和禁用状态，与批量同步状态入口分别配置。

文档帮助整批验证：状态列、概览消息、关键属性、近期告警、通信调试、设备告警/无效数据、网关事件和批量操作点位已启动注册。浏览器确认同步状态帮助显示在菜单上方，点击设备告警问号不切换页面。设备模块生产构建通过；本批 31 份 SFC 和修改的 TS/JSON/差异检查通过，core 帮助与页签溢出回归 30/30。此前完整 vue-tsc 有 1740 项工作区诊断，新增存储选项与 segmented 插槽的两项诊断已修正；本模块完整类型检查尚未重跑，可在运行时根目录执行 `pnpm exec vue-tsc --noEmit -p modules/device-manager-ui/tsconfig.json`；无独立 lint。本次六模块联合构建通过（1 分 14 秒），设备接入/地图 26 项、详情/批量操作 31 项、告警 200 项回归均通过；66 个注册点位三语标签键检查通过，公式点位补齐日文标签。联合构建使用当前本地工作区，仍需干净检出的 CI 与未覆盖入口的实机验收。

## 设备分组按钮权限

- 目标与方案（已确认）：为设备列表左侧分组栏的新增分组（含新增子分组）、编辑分组和删除分组补齐独立按钮权限控制（`group-add` / `group-update` / `group-delete`），对齐产品列表分类树 `ProductCategoryTree.vue` 的 `category-*` 模式；无权限时隐藏对应按钮和节点菜单项，且全部无权限时隐藏节点「…」操作入口。
- 影响范围与 owning module：仅修改 `runtime-ui/modules/device-manager-ui` 的 `baseMenu.json`、`views/device/list/hooks/useIotDeviceGroupManagement.ts`、`views/device/list/hooks/useIotDeviceScopeSidebar.ts`、`views/device/list/components/IotDeviceScopeSidebar.vue`、`views/device/list/unified/index.vue`、`views/device/list/components/IotDeviceAssetListView.vue` 及定向权限测试；不修改后端接口、运营端 `ui/`、设备自身的增删改及批量分配分组权限，以及仅消费只读范围树的跨模块页面（如 `edge-master-ui` 的 `showGroupActions=false`）。
- 菜单权限边界：`iot-user-device-list` 菜单级 `device-group` 权限收敛为仅 `query`，移除菜单级 `save`；新增 `group-add`（`device-group: query, save`）、`group-update`（`device-group: query, save`）、`group-delete`（`device-group: query, delete`）三个独立按钮；保留设备 `add` / `update` 按钮原有 `device-group` 权限以支持设备创建/编辑及批量分配分组。已有部署环境需重新初始化菜单并为角色勾选对应分组按钮后生效。
- 验证结果：
  - 定向权限与菜单回归：`node --test runtime-ui/modules/device-manager-ui/tests/deviceGroupPermissions.test.mjs runtime-ui/modules/device-manager-ui/tests/deviceMenuPermissionInitialization.test.mjs runtime-ui/modules/device-manager-ui/tests/unifiedDeviceBatchActions.test.mjs runtime-ui/modules/device-manager-ui/tests/unifiedDeviceAlgorithmPermissions.test.mjs runtime-ui/modules/device-manager-ui/tests/deviceDetailPermissions.test.mjs runtime-ui/modules/device-manager-ui/tests/deviceListAlarmConfigPermission.test.mjs runtime-ui/modules/device-manager-ui/tests/resourcePackageMenuPermissions.test.mjs` 40/40 通过，覆盖 `baseMenu.json` 菜单级 `device-group` 仅 `query`、三个独立按钮的多语言与接口权限声明、真实 `filterMenuByPermission` 过滤、无关权限/菜单别名拦截、弹窗打开后撤销授权的提交拦截、`/iot-center/device/list` 入口兼容及三个修改 SFC 的脚本/模板编译。
  - 生产构建：`cd runtime-ui/jetlinks-web-core && node --max-old-space-size=8192 --max-semi-space-size=64 ../node_modules/vite/bin/vite.js build --outDir /tmp/device-group-permissions-build -- --module-name device-manager-ui` 通过（27.58s，仅保留既有 Baseline 数据、资源路径与大 chunk 警告）。
  - 类型与差异检查：`node runtime-ui/node_modules/vue-tsc/bin/vue-tsc.js -p runtime-ui/modules/device-manager-ui/tsconfig.json --noEmit --pretty false` 仍有模块既有基线诊断，本次改动的 `useIotDeviceGroupManagement.ts`、`useIotDeviceScopeSidebar.ts`、`IotDeviceScopeSidebar.vue`、`IotDeviceAssetListView.vue` 无诊断，`unified/index.vue` 仅保留既有 3 项（`deviceScope.ts` `activeType: string`、156 行 `scope` 插槽隐式 `any`、跨模块 `@edge-master-ui` 类型导入），无新增诊断；工作区无独立 lint 脚本；`git -C runtime-ui/modules/device-manager-ui diff --check` 通过。
  - 待验证项：已有环境重新初始化菜单并配置角色按钮后，需在浏览器中实测不同权限组合（仅查看、仅新增、仅编辑、仅删除、全部拥有）的按钮显隐与实际接口调用。
  - Commit / PR：pending

## 概览展示扩展

设备概览默认使用 Dashboard 推荐页：属性分组按原顺序在同一栏连续呈现，通信概况与指标放在另一栏；当前读数与曲线同屏，告警摘要在通信面板内按需展开。统一时间窗、全部属性与布局动作并入首个属性面板标题区；底部“展开更多分组”按批追加内容，每组可独立收起，已显示图表保留。属性趋势与通信统计共用 1h/24h/7d 范围，默认近 24 小时。窄容器改为单列。空历史收起坐标，数据多时自然增高，不裁切成员以强制一屏。原七组件、个人画布和设备数据链路继续兼容。

属性值消费 web-core 的公共成员/值展示及已有 `objectPresentations` 扩展，输入来自设备原物模型与快照/实时更新；类型、单位、精度、枚举、布尔编码和明确语义由原 metadata 解释。`deviceOverviewPropertySemantics.ts` 统一构造公共 metadata/member，并复用 `objectMemberContentGroup`；保留原字段及 valueType 的 expands，只透传实际声明的 sourceSemanticTypes，不把整台设备默认声明为观测。状态、引用和非结果角色的数值不进入数值趋势；未声明语义的普通数值沿原属性历史能力回退均值，不推导 Counter/Gauge、速率或阈值。聚合口径由卡头菜单及图表tooltip表达，tooltip同时说明实际桶粒度。结构化观测将完整原值交给公共 renderer，采样时间/质量只沿正式声明路径解释；普通属性的上报时间与聚合桶时间分别保留口径。宿主拥有展开、加载与失败状态、历史和导航；图表组件只渲染传入点，不自行查询。

复用边界是展示机制，设备不嵌入本体对象类型整页，不使用本体字段布局或个人视图存储。原始值与兼容用的格式化文本分开保留，不能从字符串猜测结构或编码；未知语义和展示失败沿公共组件回退，缺少采样时间时保持未知。

设备业务页的本体适配器 `components/DeviceOverview/ObjectDeviceOverviewPage.vue` 提供标准内容留白，设备管理详情沿原宿主 gutter，不在公共本体宿主里按设备加边距。`DeviceOverviewDefault.vue` 统一组合业务数据、紧凑告警与通信趋势，按实际内容宽度并列或堆叠；空态不撑成固定高卡。`useDeviceOverviewLayout.ts` 以独立的作用域偏好选择推荐页或原个人画布，已有保存布局首次仍走个人画布；用户可切回推荐页，也可从推荐页进入自定义布局。原七组件 ID、坐标及 `device-detail-dashboard-v1` key 保持不变，不把新组合交给旧 key 恢复。属性与告警卡头分别进入原设备详情的 `data/alarm` 页签，预览不导航。

`utils/deviceThingModel.ts#selectOverviewProperties` 按生效物模型的 `expands.groupId/groupName` 分组：组内全部星标优先，不足两项按模型数组顺序补普通属性；多于两项的星标全部保留，未分组属性归默认组。`presentation.primary:false` 不作为重点，仍可参与普通预览，历史关注标记不能覆盖它；属性按精确 ID 去重。两个入口的展示、快照查询与实时订阅共用该选择结果，不因缺值、0 或 false 改变集合。原个人画布的 `PropertiesPanel.vue` 通过 `propertySnapshotPages` 以完整组分页，内容区独立滚动、分页器固定在卡片底部；星标保留明确标识，历史由独立按钮打开，结构值沿公共成员展示交互。

推荐页的 components/DeviceOverview/DeviceOverviewProperties.vue 按完整组批次渐进展开，首批容量六项预览；分组星标仍完整保留。主趋势从首批适用候选中按重点、已声明观测和物模型顺序稳定选择，不因追加分组或历史到达而替换。各组可收起/恢复，趋势缓存仅在当前设备、作用域与时间范围的组件生命周期内保留；追加只查询新属性，聚合调整只查询改变的序列，迟到结果隔离，失败保留其它分组的有效图。后台快照刷新已有资料时不卸载卡片。属性时间使用时钟图标和短时间，跨天保留日期，完整上报时间可悬浮/聚焦阅读；名称、当前值、单位与历史动作保留。

普通设备的推荐概览将指标固定放在属性下方，通信概况与告警保留在右栏；窄屏按属性、指标、通信概况的顺序堆叠。分组数、图表数量及采样状态不影响指标的位置。告警和指标顶部保留标题、图标、统计及全部入口，展开更多和收起位于各自列表底部。推荐布局默认显示最多五项指标，共享重点优先、普通指标补位，组内沿用指标页排序；初次显示或点击“展开更多”新增的指标直接展示可用图表和辅助读数，不提供单项折叠。个人布局默认显示两项，条目样式和展示行为与推荐布局一致，只在列表底部展开更多。每项以 14px 显示指标名称，与浅色小字号的主状态标题区分，结果时间右对齐。左侧把主状态标题放在大字号结果上方，结果与附带读数、计时、诊断同排。右侧先展示趋势或状态时间轴，辅助读数在其下方无边框展示；无有效历史时不预留图表空间，辅助读数与左侧结果区底部对齐。窄屏右侧内容移到主状态下方。条目内部间距紧凑，条目之间用留白与细线分隔。区块顶部提供近 1 小时（默认）／近 24 小时与图标刷新。时段只作用于图表；概览默认每 15 秒更新已展示的指标结果和历史，不提供频率选项、不在后台更新，不订阅实时结果或触发指标重算。诊断复用设备指标诊断入口。“全部指标”进入同一设备的 `metrics` 页签；自定义布局底部也提供独立的“指标”卡片，复用同一预览，支持拖动和缩放。对已有布局只补新卡片：原组件仍恢复已保存的坐标和尺寸，新卡片首次位于已保存组件下方，调整后按原机制保存。边缘节点在独立运行看板底部复用同一指标预览，默认两项，仅显示当前节点的指标；没有可见指标时隐藏区块。

`useDeviceOverviewCapabilities.ts` 按设备与用户/项目/API作用域读取实际`device-data`来源模型，`deviceOverviewAggregation.ts`仅将正式`dataAccess.operations`中已声明的操作开放为候选；通用枚举不构成能力。当前来源声明均值/极值/求和/计数，没有末值；未声明或能力发现失败只保留原有AVG视图。卡头可统一组内口径，也可按属性设置；不同口径显示自动，tooltip逐项说明。聚合输出类型由来源声明解释，计数曲线移除原单位，当前读数保持原metadata。只有真实分组内正式声明且可确定匹配的输出单位才共享纵轴；复用core单位登记表，同单位每条泳道最多四序列，不同/未知单位或百倍量级差异使用独立纵轴，同一图内共用时间轴与光标。多泳道自然增高，窄卡减少刻度，不裁切成员。

DeviceOverviewCommunication.vue 复用同一摘要资源，将所选时段累计消息/流量与上下行消息柱形、字节流量曲线放在同一面板，两个泳道共享时间轴和提示；可与属性组同排。24h/7d使用最新24个小时桶/7个日桶，从自然格点开始、截至当前时刻；资源身份包含范围，切换时隔离旧响应。API未提供采样粒度和覆盖率契约，细粒度补零不能证明无通信，因此1h保留统一选择但通信统计明确暂不可用，不发分钟请求、不显示伪零累计或曲线；当前观测、告警和生命周期读数保留。各来源按真实时间对齐，已知粒度内缺桶保留null；只有来源提供的方向流量才画方向曲线，否则使用真实总流量。未知总数和桶不强转0，明确零活动时收起坐标；累计活跃时长保留生命周期口径。原个人画布的消息曲线同样按时间并集对齐，未知峰值显示--，不改变原七组件与坐标。

DeviceOverviewObservation.vue 在通信面板中单列“当前通信”，使用与详情摘要相同的收发、消息和待处理语义图标，展示实际连接采样时间、通信活动与速率；不再重复显示收发合计。`api/deviceConnection.ts#queryDeviceConnectionSnapshot_api` 在原单一采样生命周期中读取会话详情和平台正式的 `device-data.$connectionObservation`，速率复用公共snapshot decoder及逐连接真实采集时间/代次差分；旧sessions仅作为连接详情和无正式能力时的兼容来源。设备详情的状态入口与概览共享一份观测，资源入口由设备业务页拥有采样；预览不查真实设备。观测沿既有权限、可见性和卸载清理规则，用户/项目/API作用域变化清除旧样本；正式属性不支持、覆盖不完整、缺少连接身份/计数器采集时间与合法零值分别处理，不从历史累计量或页面刷新时间推导实时速率。

`services/alarms.ts#loadAlarmOverview` 只查询 `state=warning` 的未恢复告警。推荐布局和个人布局共用告警摘要：默认显示最近触发的一条；预览有更多记录时可展开全部预览，没有当前告警时提示“当前无告警”。标题统计只使用可信服务端分页 total，未知总数不以列表长度代替，失败不显示为零。完整列表及已恢复记录从“全部告警”进入，不再在概览中重复展示。告警缺少显式属性关系和窗口完整性时不贴到属性曲线上。

统计口径分别表达：推荐页消息与流量使用统一的所选范围，原个人七卡未显式传入范围时仍为当天自然日；当前观测独立标注采样时间。活跃总时长由后端 `DeviceSummaryService.queryOverview()` 的 `applyLifetimeActiveDuration()` 使用生命周期汇总加当前会话时长覆写，不随查询窗变化。

## 边缘节点列表与详情骨架屏加载优化

- **目标与范围**：优化 `/resources/devices/edge-nodes` 列表页从入口能力探测到首屏表格/卡片、侧栏范围树及行内异步字段（监控、活跃度、通道数）的全链路骨架屏加载，并将 `/resources/devices/edge-nodes/detail/:gatewayId` 详情页与设备详情（`/resources/devices/list/Detail/:id`）的 `DetailWorkspace` + `DetailWorkspaceSkeleton` 加载体验统一对齐。
- **Owning modules 与关键落点**：
  - `runtime-ui/modules/device-manager-ui`：
    - 新增 `views/device/list/unified/UnifiedDeviceListSkeleton.vue` 与 `UnifiedDeviceResultsSkeleton.vue`，替换 `EdgeNodeListPage.vue`（能力探测 `pending` 期间）与 `ListEntry.vue`（旧链接重定向态）中的裸 `<a-spin>`，并保留探测前置守卫（不提前挂载列表或发起查询）。
    - `UnifiedDeviceResults.vue`、`deviceListPresentation.ts`、`useUnifiedDeviceWorkspace.ts`：桌面表格首载改为按当前 `columns` 与 `tableRowHeight`（边缘节点 88px 含 3 行监控条占位 / 普通设备 72px）对齐的列骨架，紧凑视口改为对齐 `.device-results__card` 的卡片骨架；新增 `totalLoading` 与 `hasDetailEnrich` 修复底栏总数骨架提前消失及通道列 `— → 骨架 → 数值` 闪烁，对齐状态列次行活跃时间骨架间距。
    - `views/device/list/components/IotDeviceScopeSidebar.vue`：将 `loading && !hasData` 加载态升级为含搜索框、缩进树行与定宽计数占位的树形骨架。
  - `runtime-ui/modules/edge-master-ui`：
    - `index.ts` 为 `GatewayDetail` 补齐 `routeLoadingComponent: DetailWorkspaceSkeleton` 与 `routeLoadingOnQueryChange: false`；`views/workbench/GatewayDetail.vue` 补齐按 `gatewayId` 键控的 `<Suspense>` 与 `DetailWorkspaceSkeleton` fallback。
    - `views/workbench/gateway/hooks/useGatewayDetailPage.ts`、`GatewayDetailPage.vue`、`GatewayDetailPage.less` 接入共享 `DetailWorkspace`，区分 `loading / ready / error / not-found` 四态（消除首载 `<a-spin>` 下闪现 `CloudEmpty`、补齐加载失败重试），保留 `firmwareTasks` 帮助、数据处理二级胶囊页签及视觉/算法满高面板；`components/GatewayDeviceDetailPanel.vue` 改用嵌入式 `DetailWorkspaceSkeleton`，`components/GatewayRuntimeOverview.vue` 首载数值使用 `SkeletonText`。
    - `hooks/useGatewayRuntimeMetricsLoader.ts` 在可见窗口滚动时保留身份未变的已加载快照、60 秒后台刷新不闪回骨架、拉取改为上限 4 的有界并发并用 `onScopeDispose` 清理定时器；`components/GatewayDeviceMonitorCell.vue` 进度条骨架高度调为 `6px`。
- **验证结果**：
  - `device-manager-ui` 定向单测：`node --test tests/edgeNodeSkeletonLoading.test.mjs tests/unifiedDeviceTabs.test.mjs tests/unifiedDeviceStatusFilter.test.mjs tests/unifiedDeviceRows.test.mjs tests/deviceScopeSidebarView.test.mjs tests/deviceListBackendSupport.test.mjs tests/deviceDetailAgentLifecycle.test.mjs` 67/67 通过，`git diff --check` 通过。
  - `edge-master-ui` 定向单测：`node --test tests/gatewayDetailSkeleton.test.mjs tests/gatewayDetailSummary.test.mjs tests/gatewayVisionDirectEntry.test.mjs tests/gatewayVisionDetailTab.test.mjs tests/gatewayBackendSupport.test.mjs tests/deviceListRouteOwnership.test.mjs tests/gatewayConfigurationGuide.test.mjs` 85/85 通过，`git diff --check` 通过。
  - 样式门禁：`node ../ui/scripts/check-ui-style.mjs` 检查全部 12 个新增/修改样式文件通过。
  - 联合生产构建：`cd runtime-ui/jetlinks-web-core && node --max_old_space_size=8192 --max-semi-space-size=64 ../node_modules/vite/bin/vite.js build --outDir /tmp/edge-node-skeleton-build -- --module-name edge-master-ui,device-manager-ui,authentication-manager-ui` 通过（18.33s，临时目录已清理）。
  - 验证限制：工作区无独立 lint 脚本；完整模块 `vue-tsc` 存在既有基线诊断，本次改动文件类型核验见下述记录；尚未在登录态浏览器实机验证真实网络慢速加载动画与交互。
- **Commit / PR**：pending
