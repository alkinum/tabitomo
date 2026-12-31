# 翻译、语音与旅行模型接入契约

更新于 2026-12-31。Web 的 Settings 和首次 AI 设置与 Expo 使用同一套选项。旅行问答、景点推荐、路线排序和会话生成由通用对话模型完成。专用翻译模型只在翻译时调用。

## 模型选择

- `inference.mode` 的取值为 `provider`、`local`、`device`。旧配置默认沿用原有远程配置。远程密钥、局域网配置和 `inference.searchKey` 分开保存。仅当用户主动请求时加载模型目录。
- 参考相邻 Patter 的小型通用模型、专用翻译和语音分工。可用本机或局域网 OpenAI 兼容服务承载 Qwen3、Hy-MT3、TranslateGemma、Qwen3-ASR，手机需要可达地址。此处没有在 iPhone 上移植 Patter 的桌面 MLX 运行器。
- `On device` 使用可用的浏览器语言模型或 Apple Foundation Models。端侧和本地连接失败不会自动切换远程通用模型。单独设置的翻译、ASR、OCR、VLM 和 DeepSeek 联网搜索仍可使用各自的服务。
- DeepSeek 预设的模型标识以[官方定价和模型表](https://api-docs.deepseek.com/quick_start/pricing/)为准。联网搜索使用[官方搜索接口](https://api-docs.deepseek.com/api/search/)，优先使用独立密钥，也可以复用直连 DeepSeek 配置。配置在线服务后不另设逐次同意弹窗。
- `translationModels.ts` 识别带供应商前缀、连字符及量化后缀的 Hy-MT2、Hy-MT3、TranslateGemma。专用翻译模型建议纯文本。Hy-MT3 在涉及中文时使用中文目标语言名，其他方向使用英文提示。TranslateGemma 需要服务支持带语言代码的分段文本。普通对话模型可使用结构化译文。参考 [Hy-MT3](https://huggingface.co/tencent/Hy-MT3-1.8B) 和 [TranslateGemma](https://huggingface.co/google/translategemma-4b-it)。
- Web 实时语音按停顿切分，每段编码为可独立解码的 16 kHz 单声道 PCM16 WAV，再按说话顺序处理。停止时提交尾段，离开翻译页取消请求。整段录音保留浏览器原容器，iOS 继续使用原生录音文件。
- 语音服务使用 `openai-compatible` 和 `audio/transcriptions`。保留旧设置迁移。Qwen3-ASR 0.6B 和 1.7B 由服务端提供，用户可改模型名。原生离线识别包见[资产说明](mobile-model-assets.md)。

## 验证边界

核心、浏览器和 Expo 测试检查模型分流、请求、响应校验和加密配置往返。开发机通过 MLX 的本地 HTTP 服务实际运行过 Qwen3 4B 和 Hy-MT3 1.8B。TranslateGemma、Qwen3-ASR 服务和 DeepSeek 付费调用仍需要对应服务验证。iOS 模拟器无法替代启用 Apple Intelligence 的真机。
