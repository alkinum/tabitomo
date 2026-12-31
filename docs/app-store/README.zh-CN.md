# tabitomo 上架材料与审查记录

检查日期：2026-09-23。版本：0.1.0。当前结论：**已修复本次确认的代码问题并准备材料；尚未达到可提交审核的状态。** Apple 最终审核结果不能由代码检查保证。主体、个人姓名、联系方式、税务、银行、合同与开发者账号资料按要求暂不填写。

## 材料入口

- [商店字段 JSON](metadata.json) 与 [英文](metadata/en-US)、[简体中文](metadata/zh-Hans)逐字段文本：名称、副标题、推广文案、关键词、描述、版本说明。应用 UI 目前是英文，中文商店文案没有宣称已本地化 UI。
- [审核说明](review-notes.en.md)：功能路径、数据流、权限、无内购、自带服务商、审核配置交付方法。
- [隐私申报](privacy-answers.zh-CN.md)：按实际数据接收方准备 App Privacy，不能勾选“未收集数据”。
- [分级、加密及销售设置](submission-answers.zh-CN.md)：尤其注意自定义模型和 JavaScript 配置加密。
- [截图清单](screenshots.zh-CN.md)、[iPhone 截图](screenshots/iphone)、[iPad 截图](screenshots/ipad)、[1024px 图标](assets/app-icon-1024.png)。两种设备各准备 3 张实际原生 UI 截图候选，示例内容与采集方式记录于 [manifest](screenshots/manifest.json)。
- [隐私政策（英文）](../../public/privacy.html)、[隐私政策（中文）](../../public/privacy.zh-CN.html)、[支持页](../../public/support.html)、[开源声明](../../public/licenses.html)。网站首页是产品 landing，应用位于 `/app`；`/welcome` 始终显示产品介绍。
- [验证记录](validation.zh-CN.md)。`rtk pnpm store:check` 校验材料和配置；`rtk pnpm store:check -- --live` 另外检查公网法律页面。

## 已修复

| 规则 / 主题 | 问题与处理 |
| --- | --- |
| 5.1.2(i) 第三方 AI | 原来直接发送。现在 shared-core 对文字、图片、录音、模型列表统一要求明确同意，显示接收方与数据类型，OpenRouter 说明下游路由。按本次会话保存决定，不导入、不同步。拒绝、撤销、请求取消都不得继续发送。 |
| 5.1.1 隐私政策与选择 | Web / iOS 首次设置和设置页均可离线阅读政策；设置提供撤销授权及删除保存设置。iCloud 副本删除独立于同步开关，错误可见并可重试；明确 Keychain 卸载后可能保留。 |
| 5.1.1 权限最小化 | 相机说明同时覆盖照片和二维码；标准 Apple Speech 说明可能向 Apple 发送音频并取得授权；照片使用系统选择器，不申请通讯录、位置或跟踪权限。 |
| 2.5.4 后台权限 | 移除未被产品使用的后台音频声明，Expo 插件同时关闭后台播放和后台录音。 |
| 2.3.1 隐藏 / 测试功能 | 非开发的物理 iOS 设备禁用 smoke 深链。Release 模拟器保留测试场景。模拟数据不作为真实服务或真机验收。 |
| 3.1.1 支付导流 | 移除原生 Jina “Get API key”外部注册导流，保留现有凭据连接。无内购、订阅或解锁付费功能。自带第三方服务的商业模式仍须向审核明确说明，不能保证一定获批。 |
| 5.1.1 安全与错误 | 公网 provider 要求 HTTPS；仅本地网络允许 HTTP。经同意后的请求禁止重定向和隐式 cookie。原生使用支持该规则的 Expo fetch。错误不再直接回显 Anthropic、Qwen、ASR 服务端正文。 |
| Privacy Manifest | Expo 源配置与原生清单对齐，保留 SDK 所需 API reasons；声明内容、照片、录音与关联账号标识的功能用途，无广告跟踪。最终须按发行包和服务条款复核。 |
| 5.2 权利与许可 | 打包依赖许可文本，应用内可展开查看，公共网站也可阅读。下载模型的许可证仍随模型文件保留。最终 Archive 的第三方 SDK 签名及声明需要验证。 |
| Export compliance | 应用包含 `@noble` 的 AES-GCM/PBKDF2 实现，不能声称只使用系统 HTTPS。移除未经确认的 `ITSAppUsesNonExemptEncryption=false` 自动回答，上传时按实际算法和销售地区完成问卷。 |
| 2.3 准确元数据 | 文案明确 API key / 第三方费用、英文 UI、本地识别不等于离线翻译、iCloud 默认同步密钥，未使用虚假下载徽章、评价或质量承诺。 |

## 官网发布状态

2026-09-23 已按用户要求覆盖部署到 https://tabitomo.alkinum.io ，生产版本为 https://f9e470f7.tabitomo.pages.dev 。首页、`/app`、`/welcome`、四个法律/支持文件及入口 JS/CSS 均在线核对为当前构建。桌面 Chromium 与手机 WebKit 验证直接进入/刷新应用、回访跳转和法律页均通过；`store:check -- --live` 57 项通过。详细证据见 [deployment](../../output/store-review/deployment)。未上传 App Store。

## 提交前仍须完成的非主体事项

1. **真实服务与审核访问。** 在自己的安全凭据环境中验证翻译、解释、问答、日文注音、VLM、OCR、ASR，并提供有额度、有效期覆盖审核的专用配置。不能要求审核员自行购买 API key。真实服务测试入口见审核说明。
2. **签名设备 / TestFlight 验收。** 相机、照片、麦克风、系统权限拒绝与撤销、录音后台切换、iCloud 生产 schema、同步关闭/离线/跨设备、删除后重启和重装必须实测；同时测试 iPad，当前启用 supportsTablet。
3. **最终截图复核。** 已采集并查看 iPhone 6.9 英寸和 iPad 13 英寸各 3 张原生截图候选，RGB、无透明度、未缩放。画面中的翻译/解释/问答为人工准备的非敏感示例，实际原生 UI 渲染；不代表真实服务验证。提交前确认与最终 RC 和实际服务行为一致；照片/语音可在真机验收后补充。
4. **加密问卷、分级和地区。** 按专门表格完成；目前不代替主体做出口法律认定，不宣称 4+ 或全球所有地区可直接销售。
5. **最终 Archive 校验。** Xcode Organizer Validate App、SDK/隐私清单/第三方签名、实际 bundle version、Release 物理设备测试深链不可用、CloudKit Production schema。许可清单已包含 336 组原文，仍有 19 个 workspace 依赖条目需按实际分发包确认纳入情况并补齐主许可，见 `license-inventory.json`。Xcode 27.0 / build 27A266a 已检测，满足当前最低 Xcode 26 / iOS 26 SDK 门槛；还须核对实际 Archive SDK。

以上完成后，再运行仓库既有的 release-evidence strict 门禁。不要将此材料检查脚本或模拟器 smoke 视为 App Review 通过证明。

## 官方依据（本轮在线读取）

- https://developer.apple.com/app-store/review/guidelines/ — 1.4、2.1、2.3、2.5、3.1、4.2、5.1、5.2。
- https://developer.apple.com/app-store/app-privacy-details/ — 第三方处理、保留超过实时请求、关联用户身份、Apple 自身服务的申报边界。
- https://developer.apple.com/news/upcoming-requirements/ — 2026-04-28 起 Xcode 26 / iOS 26 SDK；2026-09-09 起最低部署 iOS 13，本项目 iOS 16.4 满足。
- https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/
- https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/
- https://developer.apple.com/help/app-store-connect/manage-app-information/determine-and-upload-app-encryption-documentation/
