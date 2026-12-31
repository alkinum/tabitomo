# 旅行助手上架材料

截至 2026-12-31，仓库已重新开放开发。旧网站、域名解析和 R2 下载服务已撤下。这批材料供本地复核，尚未发布到商店或公网。

## 审查入口

| 材料 | 复核重点 |
| --- | --- |
| [商店文案](metadata.json) | 旅行规划、地图、会话和翻译。公开地址待新站上线后填写。 |
| [iPhone 和 iPad 截图](screenshots.zh-CN.md) | 两种尺寸各五张原生界面，覆盖首页、行程、地图、会话和翻译。 |
| [审核说明](review-notes.en.md) | 无账号的手动路径、模型配置、位置权限、Apple 地图覆盖和测试凭据。 |
| [隐私问卷](privacy-answers.zh-CN.md) · [其他提交字段](submission-answers.zh-CN.md) | 按最终接入的服务、数据保留方式、分发区域和实际构建填写。 |
| [英文隐私政策](../../public/privacy.html) · [中文隐私政策](../../public/privacy.zh-CN.html) · [支持页](../../public/support.html) | 从应用的[数据说明](../../packages/tabitomo-core/src/legal.ts)和生成脚本更新。 |
| [软件与模型声明](../../public/licenses.html) · [清单](license-inventory.json) | 声明包含 Whisper、PaddleOCR 和 SenseVoiceSmall 的来源及模型条款。当前组数与待核对依赖见清单。`pnpm store:check` 逐条对照应用和网站的声明。 |
| [验证记录](validation.zh-CN.md) · [旅行助手设计与验证](../travel-assistant.md) | 区分模拟器、模拟接口、真实地图、实机和正式发布环境。 |

## 2026-12-31 分发范围复核

本地生成了 366 组声明，工作区生产依赖中仍有 12 项未找到可核实的主许可原文。用 Vite 的生产 source map 和 Expo 导出的 iOS Hermes source map 对照了模块路径。

- Web 使用 `speech-asr` 1.1.6 内的 sherpa-onnx 加载器和 WASM。包内只标了 MIT，需确认该版本的授权原文及其二进制依赖。另请核对 `clipper-lib` 6.4.2 内嵌的 JSBN。现有声明收录了 Clipper 的 Boost 许可和 JSBN 署名，原作者链接中的附加条款仍需确认。
- iOS 导出的 JavaScript 未命中上述 12 项。对 `fast-base64-decode` 1.0.0 核对了上游首次加入许可的提交，入口文件与安装版逐字节一致。签名归档里的原生依赖和资源仍需单独复核。
- 工作区包含工具链依赖，部分包（如 `fb-watchman`）的包元数据与源码声明不一致。source map 只能帮助定位代码，还要检查复制的静态文件、二进制和内嵌依赖。复验时在独立工作目录运行 `pnpm exec vite build --sourcemap hidden` 和 `pnpm --dir apps/mobile exec expo export --platform ios --source-maps external`，避免把检查用的 source map 发布到网站。

## 提交前

1. 确认新站的隐私政策、支持页、来源和联系方式可以公开访问。准备仅供审核的受限配置，通过 App Store Connect 私下提供。仓库内不放密钥、真实行程或可复用的配置二维码。
2. 应用目前在配置处说明联网服务的数据流，使用时没有逐次确认。依据 [Apple 审核指南 5.1.2(i)](https://developer.apple.com/app-store/review/guidelines/#data-use-and-sharing)，向第三方 AI 分享个人数据前须明确披露并取得明确许可。请逐项核对手动配置、导入、iCloud 恢复和自动翻译的实际流程。系统定位授权与第三方授权分开核对。
3. 在签名 iPhone 和 iPad 验证定位、拒绝和撤销权限、相机、相册、录音、后台切换、Apple Intelligence 的可用性和语言覆盖。核对实际服务的搜索、翻译、解释、语音和图片请求、密钥删除、弱网和无网体验。
4. 在两台签名设备核对[私有 iCloud 设置和旅行同步](../../schemas/cloudkit/README.md)的生产 schema、加密字段、账号切换、跨设备冲突、离线、重装和独立删除。确认旅行同步默认关闭，开启后只合并行程、站点、足迹及备注。行程与收藏均不进入配置同步或配置导出，收藏的对话始终留在本机。
5. 核对最终版本的截图、权利和署名、地区、加密和分级问卷。检查实际 Archive 的 SDK、隐私清单和签名，使用 Organizer 验证。按最终包补齐尚未核实的依赖声明。

`pnpm store:check` 检查本地材料。`pnpm test:mobile:release-readiness` 检查工程配置。新网站部署后再设置 `TABITOMO_SITE_ORIGIN`，运行 `pnpm store:check -- --live`。这些命令不提交数据到 App Store Connect。
