# 其他提交字段

## 版本、类别与价格

- 版本使用现有 `0.1.0`，本轮不擅自提升版本或 build number。归档前根据 App Store Connect 已用构建号选择新号。
- 主类别 Travel，副类别 Reference。主要语言 en-US；准备了 zh-Hans 商店本地化，UI 仍英文。
- 无内购、订阅、广告、价格页或应用内 API 充值。价格档位和销售区域等待正式发行决策。自带 API key 的客户端模式需在 Review Notes 明确，适用性最终由 Apple 审核确认。
- 不宣传“免费 AI”“完全离线翻译”“无限使用”或“100% 准确”。
- 无 tabitomo 账号创建，因此 5.1.1(v) 账号删除和 4.8 第三方账号登录并不因 API key 配置自动触发；仍提供配置/密钥删除。

## 年龄分级

填写更新后的 App Store Connect 问卷。Apple 根据答案计算分级，不能自行声称 4+。

固定功能：Parental Controls / Age Assurance = No；Advertising = No；User-generated broad distribution / social feed = No；user-to-user Messaging and Chat = No；Unrestricted Web Access = No（没有任意网页浏览器，地图、帮助和联网搜索来源使用系统外部链接）。无赌博、竞赛、战利品箱。

Guide、日程建议、场景会话和翻译问答使用 AI，支持任意用户模型和内容，没有经验证的儿童内容过滤。**建议首发使用 18+ 的手动最低年龄覆盖，不进入 Kids 类别**，并如实回答粗俗语言、成熟主题、医疗信息等生成内容问题；不能把“没有内置成人素材”等同于任意模型不可能生成相关内容。此建议不是已经完成的 ASC 分级。若希望低分级，应先明确模型范围及适龄保障并进行实际测试。

## 加密与出口

实际算法：TLS/HTTPS、Keychain、CloudKit；配置导出使用应用内 `@noble/ciphers` AES-GCM、PBKDF2-HMAC-SHA256 及 SHA-256。密钥由用户密码派生，用于 `.ttconfig` 与 QR 配置保护。不是自创算法，但也不只是 OS 提供的加密。

已移除未经验证的 `ITSAppUsesNonExemptEncryption=false`。上传后应在 ASC 问卷中说明标准算法在系统加密之外的使用，再按分发国家（特别是法国）、豁免资格和 Apple 提示判断是否提交文件。**不能按“只使用 HTTPS”回答。** 若最终确认豁免，再记录依据并设置 false；若需要文件，取得 Apple 批准代码并配置 `ITSEncryptionExportComplianceCode`。这项认定需要发布主体，不在本轮代填。

## 地区、权利、辅助功能

- 中国大陆分发可能需要 APP 备案及当地内容/AI 服务要求；当前没有备案证据，不在材料中承诺直接上架。欧盟 DSA 身份信息、主体资质暂按要求跳过。
- App Content Rights：自有 Buddy 图标在仓库 NOTICE 中明确为专有素材，提交前也要复核重新制作的图标和三幅目的地插画；提交主体应确认持有相应权利。模型许可证和软件声明随产品提供。API 服务使用仍须符合服务商条款。
- Accessibility Nutrition Labels：未完成 VoiceOver / Voice Control / 更大文字等真机验收前，不宣称支持对应标签。本轮响应式布局和 accessibilityLabel 不是整项证据。
- Privacy Manifest 与第三方 SDK 签名：用最终 Archive 的隐私报告和 Organizer Validate 验证，不能用 node_modules 源文件存在代替。
- 同步使用同一私有 CloudKit 容器，设置默认开启，旅行同步单独选择开启。提交前将 `TabitomoSettings` 的加密 payload 与 updatedAt、`TabitomoJournal` 的 contents 资产与 updatedAt 核对到 [Production schema](../../schemas/cloudkit/README.md)，并用签名设备核对容器授权、实际同步和分开删除两份数据的行为。
- EULA：当前可采用 Apple 标准 EULA；无订阅条款需求。隐私政策不代替 EULA。

主体、版权持有人姓名、电话、邮件、税务、银行、合同与地区贸易商信息不在本轮材料内填写。
