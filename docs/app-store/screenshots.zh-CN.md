# 截图与视觉材料

应用支持 iPhone 与 iPad，因此两类截图都必须准备。不要上传 Web/Expo Web 截图代替原生截图，也不要将纯图标、启动屏或首次设置页作为整组宣传图。

## Apple 当前规格

| 栏位 | 本项目建议像素 | 说明 |
| --- | --- | --- |
| iPhone 6.9 英寸 | 1320 × 2868 竖屏 | Apple 也接受 1290 × 2796，按真实模拟器/设备输出选其中一种，不拉伸。提供该组可供部分较小 iPhone 自动缩放。 |
| iPad 13 英寸 | 2064 × 2752 竖屏 | 同栏也接受 2048 × 2732；当前 supportsTablet=true，不能跳过 iPad。 |
| App icon | 1024 × 1024 | 已准备 `assets/app-icon-1024.png`，无 alpha。图标来自产品现有 Buddy。 |

每组 1–10 张，建议 4–5 张；PNG 或 JPEG，RGB、不带透明度。App Preview 视频可选，本轮不制作虚假宣传视频。

## 建议画面与文案

1. **Find the right words / 找到合适的表达**：完整文本工作台，英文问路与日文译文，显示语言切换及复制/朗读操作。
2. **Read the little details / 读懂每一处细节**：自行拍摄、无人物及商标的菜单或路牌，展示实际 OCR/图片结果。
3. **Understand the expression / 理解表达背后的意思**：Explain 展示一段礼貌语说明；不要写医疗、法律、准确率或全球全语种承诺。
4. **Speak, then translate / 说出来，再翻译**：真实语音识别结果与译文，不伪造波形或输入正在录音的状态。
5. **Your provider, your preferences / 使用自己的 AI 服务**：不含真实密钥、私人 endpoint 或账号信息的设置画面。不要把尚未验证的模型能力放入截图。

中英文商店可使用同一套真实英文 UI 截图，仅外围标题本地化；描述必须说明应用 UI 为英文。

## 已准备的截图候选

| 文件（iPhone 与 iPad 各一份） | 画面 | 可选外围标题 |
| --- | --- | --- |
| `01-translation.png` | 日文问路译成英文，完整语言选择与操作区 | Find the right words / 找到合适的表达 |
| `02-explanation.png` | 解释「すみません」的用途 | Understand the expression / 理解表达背后的意思 |
| `03-language-question.png` | 如何用日语礼貌地点咖啡 | A little more local / 表达得更自然 |

目录为 [iPhone](screenshots/iphone) 与 [iPad](screenshots/ipad)，共 6 张。来自 iOS 27 Release 模拟器运行的实际原生 UI，版本 0.1.0 / build 1，已逐张查看。没有套壳、外加标题、拉伸或重绘界面；仅采集前将系统状态栏设为 9:41 / 满电，导出时移除完全不透明的 alpha 通道。

画面内容是人工准备的非敏感语言示例，由仅模拟器可用的 `store-*` 场景注入界面；未调用 provider，不代表真实推理质量、延迟或可用性。物理 Release 设备不可进入该测试路径。提交前必须以实际服务和最终 RC 核对展示行为，版本有变化时重拍。截图来源、尺寸、版本与 SHA-256 记录于 [manifest.json](screenshots/manifest.json)。

`output/store-review/landing-*.png` 是官网视觉验收，不是 App Store 物料。原生 main、settings-config、setup-choice、privacy-consent 为工程验收；任何带 smoke 状态、模拟配置、授权弹窗或测试 URL 的工程画面均不作为宣传图。

## 重新采集

`scripts/capture-store-screenshot.mjs` 用于采集手动准备好的真实画面：

```bash
rtk node scripts/capture-store-screenshot.mjs --device <UUID> --family iphone --name 01-translation
rtk node scripts/capture-store-screenshot.mjs --device <UUID> --family ipad --name 01-translation
```

可用 `--device-set PATH` 指定隔离的 simulator set。脚本只覆盖本次 screenshot 的系统状态栏，结束即清除覆盖；不会生成界面内容。原始 PNG 仍可能带 alpha，上传前须检查所有像素完全不透明并转换为 RGB，再更新 manifest。尺寸不正确会失败，禁止拉伸修正。

重复本轮示例采集时，对 `IOS_SMOKE_DEVICE_TYPE` 分别使用 `com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max` 和 `com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-12GB`：

```bash
rtk proxy env IOS_SMOKE_DEVICE_TYPE=<device-type> IOS_SMOKE_SCENES=store-translation,store-explanation,store-qa IOS_SMOKE_KEEP_ARTIFACTS=1 pnpm test:mobile:ios-smoke
rtk proxy python3 scripts/prepare-store-screenshots.py --iphone-artifacts <iphone-artifacts-dir> --ipad-artifacts <ipad-artifacts-dir>
rtk pnpm store:check
```

导出脚本使用 Pillow，仅接受目标尺寸且 alpha 全不透明的原图；生成 RGB 文件和 manifest。任何自动检查都不代替逐图查看。正式截图必须在真实 Release UI、非敏感演示内容及正确尺寸下完成；provider 结果应先人工核实，并记录版本和构建号。最终图片不能掩盖功能失败，也不能将本地 OCR 宣传为离线翻译。

官方规格：https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/
