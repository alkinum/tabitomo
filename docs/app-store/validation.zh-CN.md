# 本轮验证记录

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
