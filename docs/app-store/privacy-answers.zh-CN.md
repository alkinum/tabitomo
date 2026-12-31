# App Privacy 填报工作表

按 2026-09-23 实现准备。最终回答须与上线服务条款、CDN 日志配置及 Archive 隐私报告一致。API key 属于用户提供并关联服务商账号的凭据，不能因没有 tabitomo 账号而把所有数据归为“未关联”。

| 数据 | 接收方 / 路径 | 建议申报 | 用途 / 关联 / 跟踪 |
| --- | --- | --- | --- |
| 输入文本、解释/问答内容、OCR/语音结果 | 用户配置的 AI 服务，可能经 OpenRouter 到模型厂商 | User Content → Other User Content | App Functionality / Linked to User / No tracking |
| 图片 | 用户选定的 VLM、Jina、Qwen 或兼容 OCR 服务 | User Content → Photos or Videos | App Functionality / Linked to User / No tracking |
| 录音 | 用户配置的 ASR 服务 | User Content → Audio Data | App Functionality / Linked to User / No tracking |
| API key 对应的服务商账号身份 | 对应 API endpoint；私有 CloudKit 同步保存密钥 | Identifiers → User ID（认证凭据关联） | App Functionality / Linked to User / No tracking |
| IP、请求元数据 | 服务商；模型下载 CDN/服务器 | 必须核实保留与用途；按 Diagnostics 或相关标识/位置的实际使用申报 | 目前无自建 analytics；不得据此假设 CDN 不保留日志 |
| 用户主动报告的问题 | GitHub issue，属于公开外站 | 在政策中说明公开性；如果未来加入应用内支持收集，再审核 Customer Support 类别 | 不收集私密信息；要求先申请私密联系渠道 |

**不选 Data Not Collected。** 自带 key、可取消、只在用户触发时发生，均不能自动豁免核心翻译功能的披露。Apple 定义“收集”为第三方能够访问且保留超过实时请求所需时间；当前无法保证所有任意自定义 endpoint 零保留，因此使用保守内容申报。不要承诺所有服务商不训练或零日志。

仅在设备处理且不离开设备的数据，不作为“收集”。Apple 自己提供的 Speech / CloudKit 服务依 Apple 文档，不由开发者重复申报 Apple 自身的收集；但仍必须在政策说明。云服务 API 请求携带账号凭据时，文本不能宣称匿名。

App Tracking：No。代码没有广告标识符或跨应用广告跟踪；不申请 ATT。不得在引入统计、广告、崩溃或客服 SDK 后直接沿用这个答案。

权限：Camera、Microphone、Speech Recognition、Photos（系统选择器）、Local Network（仅用户配置 LAN）。无通讯录、健康、定位、通知、后台音频需求。手工输入和可选权限拒绝不应互相阻塞。

Privacy Policy URL：`https://tabitomo.alkinum.io/privacy.html`。中文文案位于 `/privacy.zh-CN.html`。2026-09-23 覆盖部署后公网检查通过，均返回实际隐私正文；Cloudflare 将 `.html` 规范化为无扩展名的同一静态页面。桌面与手机浏览器均已验证可阅读。

政策由 `packages/tabitomo-core/src/legal.ts` 提供英文单一源，原生与 Web 内嵌阅读一致；静态页面通过 `rtk pnpm store:prepare-pages` 生成。权限决定只保存在运行内存，不存入配置或 iCloud。网站访问标记只在浏览器本地使用，不传给分析服务器。
