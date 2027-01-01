<div align="center">
  <img src="./public/icons/buddy.png" alt="带行李箱的 Buddy" width="96" height="96">
  <h1>tabitomo · 旅友</h1>
  <p>安排行程、找路，出发前练几句到当地用得上的话。</p>
  <a href="./README.md">English</a>
</div>

![京都手动行程和交通时间](./docs/travel/web-plan.png)

## 从第一天的行程开始

进入 **Plan**，可以新建空白旅行，也可以试用京都、巴黎或新加坡的一日行程。全程手排不需要旅友账号、AI 配置或定位权限。目前应用界面为英文。

1. **安排日程**。点目的地下的日期可修改日期和当地语言。在 **Route & maps** 里设置出发时间。按自己的顺序添加地点，设置停留时长和预约时间。支持跨天移动、上下调整和删除。时间轴会标出空档、缺失的交通时间和可能迟到的预约。全部标好地点后，可以离线试排附近站点，比较总直线距离再应用。
2. **途中调整**。点站点旁的圆圈记录到访或撤销。点 **… → Skip stop** 可临时跳过，稍后在列表下方恢复。编辑站点可以改日期和顺序。点 **Adjust times** 选择当天或次日的出发时间，[预览后续到达时间和预约冲突](docs/travel/ios-adjust.png)。当天点 **Use location** 查看[附近站点](docs/travel/web-progress.png)，可用 **Make next stop** 设为下一站，或点 **Navigate** 打开 Apple 地图。接入地图服务后，还能查预计耗时，[按时段找附近的店铺或景点](docs/travel/ios-nearby-shop.png)。
3. **查询交通**。点相邻两站间的交通行，选择步行、驾车、公交或骑行，手填已知耗时，打开 Apple 地图，或在接入路线服务后点 **Compare travel times** 比较各方式。只想从当前位置出发时，点任意一站的 **… → Directions**。iOS 使用 MapKit 搜地点、绘制路线、比较可用时长和预计到达时间。公交限预计耗时，班次与换乘请在地图确认。
4. **问当地向导**。在 **Guide** 选择站点、输入街区或获取一次位置，询问附近哪里值得去。接入地图服务并标好相邻两站后，可以问“顺路找家咖啡馆，最多多走 5 分钟”。结果会区分走到店里的时间与全程多走的时间。可启用 DeepSeek Web Search 查看来源。AI 推荐的地点逐个勾选后才加入日程，也可以只让 AI 重排自己选好的地点。
5. **练场景对话**。在市场这站点 **… → Phrases**，练习用日语或英语点餐，逐句朗读、复制或收藏。英语、日语、法语和中文内置示例无需模型即可查看。
6. **随时翻译**。在 **Translate** 输入文字、语音或照片，使用翻译、语言解释、日语读音和快速问答。翻译、语音识别、OCR 和视觉模型可以单独设置。
7. **回看旅行**。在 **Plan** 点历史图标打开[旅行记录](docs/travel/ios-history.png)，按年份、月份或地名查找，用 **Record trip** 补记过去的旅程。**Footprints** 汇总已确认到访的站点，也可以单独添加地点。点开[足迹地图](docs/travel/ios-footprints-map.png)上的标记可查看日期和备注。没有定位权限也能记录。

## 界面语言

界面提供 English、简体中文、繁體中文、日本語、한국어、Français 和 Español，默认跟随浏览器或设备语言。可在首次设置或 **Settings → AI** 顶部更改，选择只保存在当前设备。向导回复和会话释义默认使用界面语言，也可单独选择。翻译功能支持的语言更多。隐私政策和安装说明页没有全部译成各界面语言。

## 本地启动

使用兼容工作区的 Node.js 和 [package.json](package.json) 指定的 pnpm 版本。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开 Vite 输出的地址。`/welcome` 始终可查看介绍，回访时从 `/app` 进入行程。执行 `pnpm build` 和 `pnpm preview` 可检查生产模式 PWA。离线重开应用需要先联网完成首次加载和 Service Worker 安装。

iOS 使用 Expo、React Native 和 Swift 原生模块。在已安装 Xcode、CocoaPods 和 iOS 模拟器的 Mac 上，执行 `pnpm native-runtimes:prepare`，进入 `apps/mobile/ios` 安装 Pods，再回仓库根目录执行 `pnpm ios:open`。MapKit、Apple Intelligence、语音、视觉与 CloudKit 需在原生构建验证。Expo Web 用于界面和交互回归。

## 选择模型

| Settings → AI | 配置 |
| --- | --- |
| Remote | 选择兼容服务并填写模型和凭据。预设包含 DeepSeek Flash、V4 Pro。应用不附送账号或 API 密钥。 |
| Local server | 使用本机或局域网内已安装的对话模型，例如 Qwen3。电脑上可尝试 `http://localhost:11434/v1`，iPhone 应填电脑在局域网内可访问的地址。请核实服务本身是否转发请求。 |
| On device | 使用支持的浏览器内置语言模型，或已开启 Apple Intelligence 的兼容 iOS 26 及以上设备。语言支持因设备而异。 |

可另接 Hy-MT3、TranslateGemma 专用翻译服务和 Qwen3-ASR 语音服务。iOS 也有 Apple Speech、Apple Vision 和[本地识别模型包](.agents/mobile-model-assets.md)。离线识别语音或图片后，翻译文字仍需可用的翻译模型。

**网络与数据**。使用在线服务会将相应请求发给服务商，应用不逐次弹窗确认。联网搜索是独立工具，使用本地模型也可选择开启。定位、相机和麦克风仍受系统授权控制。Web 在当前浏览器保存旅行记录。iOS 可点旅行记录页右上角的云朵，或到 **Settings → Data → iCloud for travel** 开启同一账号下的行程、足迹、地图标记和备注同步，默认关闭。收藏的会话仅留在本机。旅行记录不会进入加密配置或 iCloud 设置同步。本机和云端副本可分别删除。详见[数据说明](packages/tabitomo-core/src/legal.ts)。

Web 默认使用 MapLibre GL JS 和 OpenFreeMap。**Show map** 看行程，**Pick on map** 选点，都不需要密钥。地点搜索、交通估时和附近问答使用服务端的 `GEOAPIFY_API_KEY`，开发时放在本地 `.env.local`，部署时使用 Pages Functions 密钥。已有域名受限的 `VITE_MAPKIT_TOKEN` 时沿用 MapKit JS，设置 `VITE_MAP_PROVIDER=maplibre` 可切回开放地图。详见[地图设置与覆盖范围](docs/travel-assistant.md#map-behavior)。当前项目未恢复线上部署。

## 开发和验证

- [旅行助手架构、平台差异与测试](docs/travel-assistant.md)
- [React Web 端](src/travel) · [Expo 移动端](apps/mobile/src/travel) · [iOS 原生地图和模型](apps/mobile/modules/tabitomo-travel/ios) · [共享 TypeScript 核心](packages/tabitomo-core/src/travel)
- [新增或修改界面文字](docs/travel-assistant.md#interface-languages)
- [品牌与插画](docs/travel-artwork.md) · [iOS 上架检查](docs/app-store/README.zh-CN.md)

```sh
pnpm typecheck
pnpm --dir packages/tabitomo-core exec tsc --noEmit
pnpm --dir apps/mobile typecheck
pnpm test:core
pnpm test:i18n
pnpm lint --max-warnings=0
pnpm test:mobile:parity-audit
pnpm test:mobile:web-smoke
pnpm build
pnpm exec playwright install
pnpm test:web:mapkit
pnpm test:web:geo
pnpm test:web:geo:pages
pnpm test:e2e
```

源代码使用 [Apache-2.0](LICENSE) 许可。Buddy、应用图标及相关专有素材按 [NOTICE](NOTICE) 处理，第三方模型遵守各自的许可。
