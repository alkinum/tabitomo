# 旅行助手截图

[截图清单](screenshots/manifest.json) 记录 0.1.0 / build 1 的像素、源截图和 SHA-256。采集使用 iOS 27.2 Release 模拟器，统一模拟器状态栏为 9:41 和满电，保留原生像素并移除全不透明的 alpha 通道。未做设备套壳、拉伸或文字合成。上架前请核对[当期尺寸要求](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)及签名发行包。

| 内容 | iPhone 17 Pro Max · 1320 × 2868 | iPad Pro 13 英寸 · 2064 × 2752 |
| --- | --- | --- |
| 手动创建和示例行程 | [首页](screenshots/iphone/01-day-trips.png) | [首页](screenshots/ipad/01-day-trips.png) |
| 京都一日游时间轴 | [日程](screenshots/iphone/02-itinerary.png) | [日程](screenshots/ipad/02-itinerary.png) |
| 原生 MapKit 标记 | [地图](screenshots/iphone/03-map.png) | [地图](screenshots/ipad/03-map.png) |
| 锦市场点餐 | [会话](screenshots/iphone/04-phrases.png) | [会话](screenshots/ipad/04-phrases.png) |
| 日语问路 | [翻译](screenshots/iphone/05-translation.png) | [翻译](screenshots/ipad/05-translation.png) |

地图与时间轴使用内置可编辑行程，会话使用离线示例。iPad 宽屏将行程与路线、会话选项与例句、原文与译文分别并排显示。翻译展示使用手工准备的公开示例和演示配置。截图不能证明线上服务可用、已完成路线查询或付费模型的输出质量。

## 重新采集

选择设备类型 `com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max` 或 `com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-12GB`，通过 `IOS_SMOKE_DEVICE_TYPE` 指定，使用以下场景。

```sh
rtk env IOS_SMOKE_KEEP_ARTIFACTS=1 IOS_SMOKE_SCENES=travel-home,travel-plan,travel-map,travel-phrases,store-translation pnpm test:mobile:ios-smoke
```

替换前逐张核对敏感信息、弹窗、方向、尺寸和真实内容。用两次运行输出的 artifacts 路径生成截图和清单。脚本检查原生尺寸，只有在原图不含透明像素时才会移除 alpha。需要安装 Pillow。

```sh
rtk proxy python3 scripts/prepare-store-screenshots.py --iphone-artifacts "$IPHONE_ARTIFACTS" --ipad-artifacts "$IPAD_ARTIFACTS"
rtk pnpm store:check
```
