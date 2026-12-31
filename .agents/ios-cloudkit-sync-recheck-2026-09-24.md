# CloudKit 二次复核 — 2026-09-24

结论：代码中的本轮已知问题已修复，但仍不满足 Production 放行条件。未上传新构建，未部署 Production schema。

## 本次新增发现与修复

1. 同步开始后的账号变化可能让旧账号的本地设置进入新账号。同步协调器现在固定账号身份，跨网络边界再次核对；原生 load/save 同样接收 expectedAccount，并在读取、写入前及返回数据前核对。删除使用相同保护。
2. 重新启用同步原本授予宽泛的“可重建”权限，可能覆盖尚未看到的删除或重试期间发生的新删除。现在授权仅针对已观察到的账号与具体删除 change tag。授权凭据仅在 device-only Keychain 中保存，不改变云端 schema。
3. 收紧授权后补测 App 重启：删除收据持久化，重启后显式开启仍可恢复同步，不必连续开启两次。
4. 未登录时开启同步，原本可能预先授权后来登录的另一个账号。现在仅授权点击开启时实际存在的具体账号，之后账号不同会暂停，必须再次显式开启。
5. 暂时无法获取账号与真正的账号变化分别处理：暂时故障有界重试，不错误关闭同步。原生桥拒绝账号变化后，协调器保留本地副本并暂停。

复现证据：

- [四个新增失败场景](../output/cloudkit-audit/second-review-reproductions.log)
- [重启恢复复现](../output/cloudkit-audit/second-review-restart-reproduction.log)
- [离线账号授权复现](../output/cloudkit-audit/second-review-account-consent-reproduction.log)
- [修复后同步回归](../output/cloudkit-audit/sync-regression-second-review.log)

## 验证范围

- 完整 core 103/103，同步专项 30/30；core 与 mobile TypeScript 通过。
- Mobile parity 575 项、release readiness 203 项、App Store 静态材料 51 项通过。
- Expo Web interaction smoke、Web production build 通过。
- iOS Release 模拟器 settings-config 与加密配置 round-trip smoke 通过；最终重跑见 [原生 smoke 日志](../output/cloudkit-audit/second-review-ios-smoke-final.log)。
- 签名 Release iPhone 构建、安装和启动通过。安装的是本地验收构建，版本仍为 0.1.0 (1)，不是重新上传的 TestFlight build。
- 实际签名包含 `PB8H83VL3Z.com.alkinum.tabitomo` 与原 container `iCloud.com.backrunner.tabitomo`。
- 通过 opt-in 原生诊断日志实际观察到账号 `available`、私有设置记录读取返回 `empty`。日志只包含状态/错误代码，不输出账号标识、API key、payload 或服务器错误内容。[真机读取日志](../output/cloudkit-audit/signed-device-cloudkit-read.log)
- 该读取已在最终补丁重新构建、安装、启动后再次获得相同结果。它证明账号与真实读取链路工作，不证明加密写入、双设备合并、删除、离线恢复或重装通过。

## Schema

再次向 Apple 导出并比较，Development 与 `schemas/cloudkit/development.ckdb` 完全一致。新增修复不需要任何 CloudKit 字段或类型变更。`TabitomoSettings.payload` 仍为 `ENCRYPTED STRING`，`updatedAt` 仍为 `DOUBLE`，record 权限仍为 creator-only。[后台核对](../output/cloudkit-audit/schema-check-second-review.json)

严格 Production 门禁实际返回失败：Production 尚未定义 `TabitomoSettings`，与 canonical schema 不一致。这是预期的发布阻断，不能计作通过。[Production 门禁](../output/cloudkit-audit/production-gate-second-review.json)

## 尚缺的放行证据

真实加密写入/读取、两台同账号设备并发修改、断网重连、账号切换、删除与重装验收；随后部署 Production schema 并验证包含修复的新 TestFlight 构建。当前仅有一台可用的配对 iPhone，设备镜像未配置，Xcode DeviceHub 访问超时，尚未完成真机交互验收。没有改动用户的 iCloud 登录或镜像权限，也没有为完成测试覆盖真实设置。

Web 行为不变；共享 core 增加账号与删除授权边界；mobile 增加 Keychain 删除收据；native 增加账号参数校验和显式启用的脱敏诊断；测试增加八项时序回归。Web 不提供 CloudKit，是已记录的平台例外。

完整结果与源码/签名产物 SHA-256：[验证清单](../output/cloudkit-audit/second-review-validation.json)。
