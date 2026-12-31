# 旅行助手验证记录

请参考[本地验证与平台边界](../travel-assistant.md#verification)及[当前发布清单](README.zh-CN.md)。旧的 Pages 部署、DNS 及 R2 均已撤下，线上地址和当时的授权流程已经失效。新版本尚未部署或上传。

### 2027-01-01 旅行记录与足迹

| 验证 | 结果 |
| --- | --- |
| 记录与同步 | 共享核心 246 项通过，覆盖旧记录迁移、跨月及跨年查找、改期、补记、删除和本地恢复。[模拟两台设备](../../packages/tabitomo-core/src/travel-sync.test.ts)验证离线合并、冲突重试、账号切换、存储不足、删除后重连和关闭同步失败后的重试，也验证了包含 850 条多语言足迹、超过 1 MiB 的记录。 |
| Web | 生产构建 77 个文件通过体积检查。五组 Playwright 项目关闭重试，563 项通过。Firefox、WebKit 和移动 Safari 按原配置跳过 12 项模拟摄像头用例。旅行记录 20 项全部通过。 |
| iOS 与 Expo | iPhone 16 浅色及深色、iPhone SE 辅助字号和增强对比度、13 英寸 iPad 模拟器检查通过。[原生交互测试](../../scripts/ios-navigation/Tests/History.swift)覆盖定位选点、筛选、同步入口、删除与重启。Expo Web 两种手机宽度及 843 项跨端检查通过。 |
| 地图与存储 | iOS 模拟器使用公开地点和真实 MapKit 响应验证步行、驾车、公交时间及单次模拟定位，骑行没有返回路线。原生本地旅行记录写入和读回通过。Web 使用模拟地图接口。 |
| 签名与 CloudKit | 本机 iPhoneOS Release 开发签名校验通过，包标识为 `com.alkinum.tabitomo`，保留容器 `iCloud.com.backrunner.tabitomo`。CloudKit Development 导出与[存储契约](../../schemas/cloudkit/README.md)一致。Production 尚未部署，同一 iCloud 账号的双真机、断网重连和重装需按[真机验证清单](../../.agents/ios-real-device-qa.md)验收。 |

### 2026-12-31 本地结果

| 验证 | 结果 |
| --- | --- |
| 共享核心与类型 | 192 项测试通过，含跨设备延迟、首次离线编辑、取消与恢复。Web、移动端、共享包和浏览器测试的 TypeScript 检查及零警告 ESLint 通过。 |
| Web | 生产构建的 76 个文件通过体积检查。本机使用 Node 24 和三个进程运行 Playwright，关闭重试，五个项目共 515 项，503 项通过。独立目录使用冻结锁文件重新构建，全部 76 个文件逐字节一致。12 项跳过均为 Firefox 和 WebKit 下不支持的 Chromium 模拟摄像头用例。五个项目均通过离线重启和资源恢复测试。 |
| 地图与问答 | 地理接口 6 项测试、本地 Pages Worker、模拟 Geoapify REST 和 MCP、模拟 MapKit JS 通过。iOS 真实 MapKit 使用北京公开地点，返回 8 个候选、步行和驾车线、公交 ETA，骑行无结果。Web 本地 Qwen3 4B 与模拟步行数据验证绕行筛选。 |
| 语音和图片 | Web 生产版使用合成音频和真实 Whisper、SenseVoice、PP-OCR 权重复测首次使用和断网重启，图片识别后的翻译使用模拟接口。另用合成麦克风、本机 Qwen3-ASR 与 Hy-MT3 验证连续两句中译日。 |
| Expo | 390 × 844 与 320 × 720 交互场景通过，跨端静态检查 747 项通过。 |
| iOS 模拟器 | iPhone 16 的 52 个场景完成浅色和深色回归。iPhone SE 辅助字号和增强对比度 10 个场景、13 英寸 iPad 8 个场景通过。XCUITest 验证问答转入向导、地点上下文、跨标签阅读位置、保存和重启。 [路线](../travel/ios-route.png)和[交通选项](../travel/ios-options.png)使用公开测试地点和真实 MapKit 响应。 |
| 离线模型与商店材料 | 8 个上游运行文件校验通过，3 个识别模型在模拟器运行。图标一致性、本地商店材料 70 项及工程配置 215 项通过。加密二维码从 iPhone 和 iPad 明暗主题截图解码，并在 Web 导入成功。 |

### 本轮修复与回归入口

| 风险 | 已验证的行为 |
| --- | --- |
| 行程被旧页面覆盖 | [多标签页与离线测试](../../e2e/travel.spec.ts)覆盖同时保存、过期表单、删除、离线重启和版本切换。冲突可见，旧页面不会把已删除的行程写回。 |
| 交通时间沿用错误 | [日程测试](../../packages/tabitomo-core/src/travel.test.ts)核对插入、移站、改坐标、换交通方式和预约冲突，只清除受影响的路段耗时。 |
| 推荐超出步行限制 | [附近推荐测试](../../packages/tabitomo-core/src/nearby.test.ts)区分总步行和额外绕行。缺少对应估算时不将地点当成满足时限的候选，问路用语也不会自动查地点。 |
| 请求重复或泄露配置 | [服务商测试](../../packages/tabitomo-core/src/provider.test.ts)覆盖中止、超时、分块解码与截断。[浏览器测试](../../e2e/workspace-recovery.spec.ts)核对更改服务地址后清理旧密钥、保留失败输入和保护原有草稿。 |
| 配置迁移丢失或重复写入 | [云同步测试](../../packages/tabitomo-core/src/settingsSyncStore.test.ts)使用模拟存储检查延迟、分组冲突和离线首次修改。[扫码测试](../../e2e/settings-qr.spec.ts)核对密码错误、重试和相机释放。 |
| 录音中断或残留 | [语音测试](../../e2e/travel-voice.spec.ts)检查音频片段顺序、切到后台、停止与取消。[本地识别测试](../../scripts/web-local-media-smoke.mjs)覆盖声音和图片。 |

### 实测边界

在同一本地站点把 `4cc69eb` 的翻译版升级到旅行助手，Chromium、Firefox、WebKit 均保留了测试配置，关闭站点服务器后仍可重开。旧客户端有时会显示第二次更新提示。新版等待服务工作线程接管后才重载，其他标签页保留草稿。如果旧入口脚本已被移除且应用尚未渲染，页面最多自动恢复一次，之后改由用户点按重载。WebKit 桌面与移动配置各重复验证输错密码后再次扫码 10 次，均只写入一次并释放两条视频流。

将翻译页 Markdown 和辅助界面留在按需加载的模块后，用 Chromium 390 × 844 从 `/app` 开始，在关闭 Service Worker 的新会话中记录请求。按每个脚本的 gzip 字节数相加，行程页从 250,664 降到 191,738，接着打开翻译后的累计量从 283,832 变为 284,648。此处统计前台请求，安装离线应用另有预缓存。

本机 MLX 的 Qwen3-4B-Instruct-2507 在日语问答和解释中曾把去机场的车票说成机票。共享提示现在仅在明确的日语机场交通购票场景补充原句涉及的词汇。通过应用的调用路径再测，京都车站购票、两张机场火车票和从机场到车站的巴士票均保留了交通含义。另有回答把关西机场简称为空港，退票问法也出现过不自然的用词。行前应核对地名、班次和票种。上述抽查没有衡量所有语言的准确率。

iPhone SE 的 iOS 26.2 模拟器上中日文出现方框，独立 UIKit 对照也有同样现象。相同机型的 27.2 模拟器正常。实机测试需复核文字显示。

未使用真实 Geoapify 密钥、付费 DeepSeek 凭据或生产 MapKit JS 令牌，未执行签名实机或 TestFlight 验收。适用的第三方数据授权、最终许可清单及上架隐私问卷见[发布清单](README.zh-CN.md)。

运行 `pnpm test:mobile:release-evidence --strict` 得到两项未完成事项。全套真实服务商联测缺少配置，签名 iPhone 的[设备验收报告](../../.agents/ios-real-device-qa.md)也尚未提供。开发模式检查通过。

## 2026-09-23 旧版存档

日期：2026-09-23。代码版本：现有 0.1.0 / build 1 加当前工作区修改。已按用户要求覆盖部署官网；未提交 Git，未上传 TestFlight 或 App Store。主体信息按要求跳过。

## Web

- 新访客 `/` 显示 landing；进入 `/app` 后在当前浏览器记忆，后续 `/` 自动进入 `/app`。旧配置用户也直接进入应用。`/welcome` 始终可查看介绍；法律静态页不受此跳转影响。存储不可用时仍可进入应用，但无法保证跨会话记忆。
- 延续 Buddy、靛紫色、圆角和有层次的轻阴影；支持系统暗色、键盘焦点及减少动画。1440、390、320 宽度均检查；应用及设置覆盖 390×844、320×720。
- Landing 的交互示例是展示内容，不连接模型。PWA 起始路径为 `/app`，导航回退限定应用路由；`_redirects` 保留法律文件路径。
- 生产部署前重新运行 Playwright 全部 5 个项目，**266 通过、9 跳过**。9 个跳过来自仅 Chromium 支持的合成摄像头测试，不计为相机真机验证。此前缺失的 Firefox 浏览器已补装，最新完整运行没有启动失败。
- Web `tsc --noEmit`、ESLint、Vite production build 通过。OpenCV 依赖的 Node fs/crypto 浏览器 externalization 提示仍存在，未将其当作 OCR 实机通过证据。
- 视觉截图：[桌面浅色](../../output/store-review/landing-1440-light.png)、[390 暗色](../../output/store-review/landing-390-dark.png)、[320 浅色](../../output/store-review/landing-320-light.png)。
- 后续官网视觉精简：移除 Hero 印章、虚线框和重复装饰标签，加入低饱和渐变及暗色适配，更新上述截图。Landing 在 5 个浏览器项目的 40 项检查全部通过，390×844 / 320×720 已查看；共享核心 77 项、core/mobile 类型检查、parity 561 项、Expo Web smoke 与 Web 构建重新通过。此轮仅改官网，不涉及原生界面或共享行为。

## Shared core

- **77 项测试通过**；core TypeScript 检查通过。覆盖翻译、provider 格式、导出配置、图片/语音请求，以及新增的隐私边界。
- 授权边界覆盖：没有 handler 默认不发送；拒绝不触发传输；按接收方 origin 和数据类型区分；撤销后重新询问；待授权请求取消/撤销后不发送；URL 不泄露密钥；HTTPS / 本地网络规则；禁止自动重定向。
- Web SDK、自有 provider/OCR/ASR、模型列表统一通过此边界。移动端安装 Expo fetch，以在原生端实施 `redirect: error`；静态核查其 iOS 实现，不将 mock fetch 测试当作真实服务认证。

## Expo 与 iOS 原生

- Mobile TypeScript、Expo Web smoke 通过；验证取消、旧请求结果隔离、同语言解释/问答、保存重试、图片重跑及错误恢复。Expo Web 只是辅助，不代替原生。
- parity audit **561 项通过**，release-readiness **203 项通过**，本机 Xcode preflight **23 项通过**。这些是仓库配置/结构门禁，不是商店审核证据。
- Xcode 27.0（27A266a），iOS 27 SDK。原生 Release 模拟器在 iPhone 17 Pro Max 和 iPad Pro 13-inch (M5) 构建、安装、启动、深链切换和截图通过。检查主界面、Data/Privacy、首次设置（iPhone）及真实系统授权弹窗；Safe Area 检查通过。
- 两种设备各准备 Translate / Explain / Q&A 3 张截图候选。实际原生 UI、代表性手写内容；**没有在线推理**。见 [截图说明](screenshots.zh-CN.md)。
- 相机/麦克风硬件、系统权限真实拒绝恢复、Apple Speech 联网/本地能力、CloudKit 生产同步/冲突/跨设备/删除/重装、TestFlight 仍待签名设备验收。

## 商店材料与公开页面

- `rtk pnpm store:check`：**51 项通过**，包括元数据字数及文本一致性、版本、隐私配置、后台权限、法律页、1024px 图标、6 张截图像素/RGB/哈希、路由规则。脚本不认证法律结论。
- 软件声明整理为 336 组许可文本，内置于移动端并生成公共页。补齐 30 个包版本的、按已发布包 gitHead 固定的上游原文，并读取嵌入的第三方声明。19 个 workspace 条目仍缺已验证的主许可原文（含工具链及 Web 子包），在 `license-inventory.json` 单列；须随最终 Archive 核对实际纳入的 SDK、许可和签名。不能仅凭 npm 的 license 字段断言已具备全部分发权利。
- 官网已部署为 https://f9e470f7.tabitomo.pages.dev ，生产域名 https://tabitomo.alkinum.io 已生效；`store:check -- --live` **57 项通过**。首页、`/app`、`/welcome`、隐私中英文、支持、开源声明及入口 JS/CSS 已核对 SHA-256 与构建一致。
- 处理部署中发现的平台问题：CPU/WASM OCR 使用匹配的 ONNX 入口，将 25.58 MiB 的未使用 JSEP 文件换成 12.86 MiB CPU 文件；新增 Pages 资产大小门禁。`_redirects` 重写到 `/`，避免指向 `index.html` 被 Cloudflare 308 规范化回首页。许可证页面加 `no-transform`，保留版权原文中的公开邮箱，不被边缘邮件混淆改写。
- 线上桌面 Chromium / 手机 WebKit 验证首页渐变与精简 Hero、进入和刷新 `/app`、回访首页转 `/app`、主动访问 `/welcome`、隐私阅读均通过，无页面错误或横向溢出。本地和生产站的实际 PP-OCR worker 均用真实模型识别测试图得到 HELLO WORLD，生产站跨源隔离开启且没有资源请求失败；不以单个合成样例推断普遍识别质量。证据位于 [deployment](../../output/store-review/deployment)。
- Provider smoke 无配置时为 **0 通过、7 跳过（dry-run）**，不代表真实功能通过。release-evidence 的非 strict 模式输出仅证明证据可生成；`readyForRequiredAll=false`，无 signed-device QA report，不能提交。

## 下一轮发行验收

1. 官网本轮发布与匿名检查已完成；以后修改使用 `pnpm run deploy`，继续验证路由、法律正文和版本资产。
2. 在安全环境准备真实服务配置，运行全部 provider smoke；给 Apple 私下提供专用、可撤销且有额度的审核配置，不在仓库或截图存真实密钥。
3. 签名 iPhone/iPad 与匹配的 TestFlight RC 完成设备 QA；CloudKit Production schema 和删除流程必须实测。
4. 对最终 Archive 运行 Validate App / 隐私报告 / 第三方 SDK 检查；完成加密、年龄、地区问卷并核对截图与元数据。
5. 提供真实设备报告并运行既有 release-evidence strict 门禁。详见 [审查清单](README.zh-CN.md) 和 [审核说明](review-notes.en.md)。
