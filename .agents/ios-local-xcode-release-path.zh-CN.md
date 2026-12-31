# tabitomo iOS 本地 Xcode 发布路径

状态：首个 RC canonical path 默认采用本地 Xcode；原生工程已纳入源码管理并启用 Xcode Managed Signing；本机仍需登录 Apple Developer 账号，然后执行真实 iPhone QA
脚本：`pnpm test:mobile:ios-xcode-preflight`
Workspace：`apps/mobile/ios/tabitomo.xcworkspace`

## 目的

这个路径用于在本机用 Xcode workspace 构建、签名、安装和 archive Expo iOS app。它适合：

- 快速验证 prebuilt native project 没有和 `app.json` 漂移。
- 在真实 iPhone 上安装本地签名 build 做 Device QA。
- 在不使用 EAS 的情况下走 Xcode Organizer / Transporter / App Store Connect 交付。

当前决策：首个 RC 默认走 `local-xcode`。`pnpm test:mobile:release-evidence` 在未设置 `TABITOMO_IOS_RELEASE_PATH`、本机 Xcode 可用且 EAS CLI 不可用时，会记录 `releasePath.selected=local-xcode` 和 `releasePath.selectionSource=default-local-xcode`。RC/CI 环境仍建议显式设置 `TABITOMO_IOS_RELEASE_PATH=local-xcode`。

## 工程与签名的 source of truth

- `apps/mobile/app.json` 保存 bundle id、build number、CloudKit entitlements 和默认 Apple Team `PB8H83VL3Z`。
- `apps/mobile/plugins/withXcodeManagedSigning.js` 在每次 Expo prebuild 后为 signable target 写入 `CODE_SIGN_STYLE=Automatic`、Team ID、空 profile specifier 和 Automatic provisioning。
- `apps/mobile/ios/tabitomo.xcodeproj`、shared scheme、workspace、Podfile 和 Podfile.lock 纳入源码管理；Pods、build、xcuserdata、证书、profile 和私钥继续忽略。
- 不要手工固定证书或 provisioning profile。账号、managed certificate 和 profile 由 Xcode > Settings > Accounts 与 Signing & Capabilities 管理。
- 原生项目需要刷新时运行 `pnpm ios:sync-project`。该命令执行 Expo prebuild、恢复 App Store export options 并运行 `pod install`。

## Preflight 覆盖

`pnpm test:mobile:ios-xcode-preflight` 会检查：

- `apps/mobile/ios/tabitomo.xcworkspace` 存在。
- `xcodebuild`、`xcrun` 和 iOS SDK 可用。
- workspace 暴露 `tabitomo` scheme。
- Release/iphoneos build settings 可读取。
- `PRODUCT_BUNDLE_IDENTIFIER` 为 `com.alkinum.tabitomo`。
- `IPHONEOS_DEPLOYMENT_TARGET` 为 `16.4`。
- `MARKETING_VERSION` 与 Expo version 一致。
- `CURRENT_PROJECT_VERSION` 与 Expo iOS buildNumber 一致。
- `SDKROOT` 指向 iPhoneOS SDK。
- `PRODUCT_NAME`、Info.plist display name、Info.plist version/build、App Store encryption flag 与 release 配置一致。
- Xcode target 和 Expo 源配置都使用 Team `PB8H83VL3Z`、Automatic signing，且没有固定 provisioning profile。

## 常用命令

本地 preflight：

```bash
pnpm test:mobile:ios-xcode-preflight
```

刷新 Xcode project、workspace 和 Pods：

```bash
pnpm ios:sync-project
```

打开正确的 CocoaPods workspace：

```bash
pnpm ios:open
```

把 build number 同步到 `app.json` 和 Xcode project：

```bash
pnpm ios:set-build-number 2
```

使用 Xcode-managed signing 创建 archive：

```bash
pnpm ios:archive --build-number 2
```

直接 archive 并上传到 App Store Connect/TestFlight：

```bash
pnpm ios:upload-testflight --build-number 2
```

archive/upload 默认传 `-allowProvisioningUpdates`，让已登录的 Xcode 账号创建或下载 managed signing assets。需要其他 Team 时传 `--team-id YOUR_TEAM_ID` 或设置 `TABITOMO_DEVELOPMENT_TEAM`。CI 的 `-authenticationKeyPath`、`-authenticationKeyID`、`-authenticationKeyIssuerID` 可放在脚本参数 `--` 之后；`.p8`、`.p12`、`.mobileprovision` 和任何 Apple 凭据不得提交。

2026-09-24 已通过本地 Xcode Release archive：版本 `0.1.0 (1)`、bundle ID `com.alkinum.tabitomo`、最低 iOS `16.4`，签名 entitlement 保留 `iCloud.com.backrunner.tabitomo`，产物包含 Hermes `main.jsbundle`。归档路径为 `build/ios/archives/tabitomo-sandbox-fix.xcarchive`。

iOS 构建例外：app target 的 Debug/Release 必须设置 `ENABLE_USER_SCRIPT_SANDBOXING = NO`。Metro/CocoaPods 脚本动态发现输入和输出，启用 Xcode 的脚本沙盒会在 Metro 完成转换后阻止写入 `main.jsbundle`，报 `EPERM`。`withXcodeManagedSigning.js` 持久化该设置，本地 preflight 检查实际解析值；不要把部署目标替换成 Xcode 的推荐值，应继续固定为 `16.4`。该修复仅影响 iOS 构建，Web、共享 core 和产品行为无变更。

本次本地 preflight 通过 24 项检查，release-readiness 通过 203 项静态检查。命令行导出报告 `Failed to Use Accounts`，但 Xcode Organizer 能访问 App Store Connect，并已完成上传，显示 `Uploaded to Apple`，build number 为 `1`。新建应用记录使用名称 `tabitomo`、SKU `com.alkinum.tabitomo`、主语言 `en-US`；创建后首次读取失败，重新进入分发流程后正常。因此不能将命令行错误直接等同于账号未登录或缺少团队权限。

上传带有 6 项非阻断 dSYM 警告：`ExpoCameraBarcodeScanning`、`ExpoImageManipulator`、`React`、`ReactNativeDependencies`、`SDWebImage`、`hermesvm`。这些预编译依赖的缺失符号影响对应崩溃堆栈的符号解析；不影响本次二进制上传成功。Apple 后续处理、出口合规问卷和 TestFlight 测试人员放行状态需在 App Store Connect 单独确认，上传成功不等于通过审核或已可安装。

也可以在 Xcode 中选择 `tabitomo` scheme、`Any iOS Device`，检查 Signing & Capabilities 后执行 Product > Archive，并通过 Organizer 上传。

生成 release evidence：

```bash
TABITOMO_IOS_RELEASE_PATH=local-xcode \
TABITOMO_PROVIDER_SMOKE_REQUIRED=all \
pnpm test:mobile:release-evidence -- \
  --strict \
  --device-report /path/to/tabitomo-ios-device-qa-report.json \
  --out output/tabitomo-ios-release-evidence.json
```

## 放行规则

2026-09-24 的 [CloudKit 生产审计](ios-cloudkit-production-readiness-2026-09-24.md)发现的同步问题已完成[代码修复与 Development schema 初始化](ios-cloudkit-sync-fix-2026-09-24.md)。当前 build `0.1.0 (1)` 已上传但不包含修复；下次需新 build。CloudKit Production 暂不放行，仍需签名设备验收、schema 部署及 `pnpm test:mobile:cloudkit-schema --require-production` 检查。

本地 Xcode preflight 通过不等于 Expo parity 完成。

release-candidate 还必须满足：

- 使用真实 provider credentials 跑完 `TABITOMO_PROVIDER_SMOKE_REQUIRED=all pnpm test:provider-smoke`。
- 用签名构建安装到真实 iPhone。
- 真机执行 `.agents/ios-real-device-qa.md` 并导出脱敏报告。
- `pnpm test:mobile:device-qa-report /path/to/report.json` 通过。
- `pnpm test:mobile:release-evidence -- --strict --device-report /path/to/report.json` 通过。

当前本机 preflight 已能证明 Release build settings、Automatic signing 和 Expo 配置对齐；Apple Developer/App Store Connect 后台仍需存在 `com.alkinum.tabitomo` App ID、`iCloud.com.backrunner.tabitomo` CloudKit container 和对应 App Store Connect app record。真机安装、SecureStore kill/relaunch 和真实 provider/device flows 仍是最终放行门槛。


### 二次同步复核（2026-09-24）

以 [二次复核记录](ios-cloudkit-sync-recheck-2026-09-24.md) 为最新结论。账号与删除授权边界已进一步修正，本地签名 iPhone 构建已安装启动，并取得真实 iCloud 账号及空记录读取结果。完整双设备/离线/账号切换/删除/重装仍未验收，Production schema 严格门禁实际失败（尚未部署）；不能把静态 203 项 readiness 或 103 项 core 通过当成生产放行。
