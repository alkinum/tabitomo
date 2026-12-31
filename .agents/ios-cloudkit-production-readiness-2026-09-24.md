# CloudKit Production 部署前审计 — 2026-09-24

最新结论见 [二次复核记录](ios-cloudkit-sync-recheck-2026-09-24.md)：额外时序问题已修复，103 项 core 通过，真实设备账号/读取已验证，但生产放行仍缺完整真机同步验收。

以下保留修复前的审计证据。用户随后授权修复；最新实现、Development schema 和通过的回归结果见 [同步修复记录](ios-cloudkit-sync-fix-2026-09-24.md)。Production 和签名设备验收仍未放行。

结论：**暂不放行 Production schema 部署；同步实现尚未通过生产验收。**

本次执行的是审计：读取真实 Apple 后台 schema，运行现有核心测试，并对实际 TypeScript 存储模块进行模拟 I/O 的故障复现。没有导入、重置或部署 CloudKit schema，没有读取用户的私有设置记录，也没有修改真机设置。本报告不把测试替身视为真机/CloudKit 服务验证。

## 后台实况

- Team：`PB8H83VL3Z`。
- Container：`iCloud.com.backrunner.tabitomo`，保持不变。
- App bundle ID：`com.alkinum.tabitomo`。
- `xcrun cktool get-teams` 成功；Development、Production 的 `export-schema` 均成功退出。
- [Development 导出](../output/cloudkit-audit/development.ckdb)和 [Production 导出](../output/cloudkit-audit/production.ckdb)都只有系统 `Users` record type；均没有 `TabitomoSettings`，所以目前不是“已有稳定 schema 等待部署”。
- 已上传的 `0.1.0 (1)` 证明签名和上传成功，不证明 CloudKit schema 已部署或同步可用。Production 不会像 Development 一样根据首次写入自动创建新 record type。

## 代码声明的存储契约

| 项目 | 当前实现 |
| --- | --- |
| Database | privateCloudDatabase |
| Zone | 默认 zone |
| Record type | TabitomoSettings |
| Record name | settings-v1 |
| payload | 通过 CKRecord.encryptedValues 写入的 String，内容为 JSON |
| updatedAt | Double / NSNumber，毫秒时间戳 |
| JSON envelope | version 2，settings、updatedAt、5 个设置分组的 groups 时间戳 |

以上是从客户端代码推导出的契约，**不是已存在、已经验证的后台 schema**。首次创建时必须确认 payload 是加密字段；Apple SDK 的 CKRecord 文档明确说明不能把 schema 中已有的普通字段改为加密字段，也不能为加密字段建立索引。按 record ID 读取不要求为 payload 增加索引。初始 schema 应经 Development 导出、版本化、校验和真机验证后再部署。

## 已确认的问题

### P1：较新的整包保存覆盖其他设备的独立修改

`apps/mobile/src/storage.ts:159` 先提交本地整包设置，只有原生模块返回更大整包时间戳时才尝试按分组合并。原生 `TabitomoNativeCloudKitModule.swift:47` 只比较整包 updatedAt；当本地整包时间更大时，会在未合并远端分组的情况下覆盖 payload。

复现：共同起点 100；设备 B 在 200 修改 OCR；设备 A 仍持有旧副本，在 300 只修改语音。A 保存后，B 的 OCR 选择被覆盖，而 A 的状态显示 synced。独立分组 merge 的单元测试通过并不能覆盖这个实际调用顺序。

修复要求：每次上传前合并最新远端分组；使用 CloudKit change tag 做条件保存；遇到 serverRecordChanged 读取服务端记录、重新合并并有界重试。不能仅靠设备墙钟的整包时间戳决定覆盖。

### P1：删除云端副本与进行中的保存缺少协调

`apps/mobile/src/storage.ts:204` 关闭同步后直接删除，但已进入 native save 的任务不会取消、等待或重新检查同步开关。合法的异步交错是：保存调用尚未完成 fetch，删除完成，fetch 得到 unknownItem，再创建同名记录；保存完成还可能把界面状态改回 synced。

模拟 I/O 的复现能够在关闭同步和删除成功后重新生成云端副本。该复现验证 TypeScript 流程的竞态，不宣称已在 Apple 服务上观测到该时序。

修复要求：串行化写入和删除；用操作代次阻止旧任务更新当前状态；删除应在当前设备的旧上传结束后执行。还需定义多设备仍有离线修改时的删除语义，避免旧副本重新上传。

### P2：CloudKit 写冲突没有自动恢复

原生 `TabitomoNativeCloudKitModule.swift:65` 把所有 saveError 统一转为普通错误；serverRecordChanged 的服务端记录和重试信息没有传回 JS。实际存储逻辑收到冲突后只保留本地并显示 error；没有有界重试。代码也没有网络恢复或 AppState 恢复时触发同步的机制，不能保证离线修改恢复联网后自动收敛。

### P2：未来 JSON schema 版本会被静默改写为 version 2

`packages/tabitomo-core/src/settingsSync.ts:114` 仅检测是否等于 version 2。未知显式版本仍进入旧格式归一化，最后生成 version 2，丢掉无法识别的字段。已用 version 99 的合成副本复现。

修复要求：区分已支持的旧格式迁移、非法数据和未来版本。未来版本应保留原始副本、拒绝覆盖并提示更新，不能当作损坏数据自动修复上传。

## 验证结果和边界

- 现有 `pnpm test:core`：77/77 通过，其中 settings sync 只有 4 个核心迁移/合并测试。
- [额外复现脚本](../output/cloudkit-audit/reproduce-sync.ts)：直接转译并执行当前 `apps/mobile/src/storage.ts`，Keychain、CloudKit、时间为测试替身；全部数据为合成设置，不含真实密钥。
- [复现结果](../output/cloudkit-audit/reproduction-results.json)：8 个场景中 4 通过、4 失败。通过项为单设备保存、启动时合并、离线保留本地、关闭同步后不发起新上传；失败项为上述独立修改覆盖、删除竞态、写冲突恢复和未来版本保护。
- 复现命令：`rtk proxy pnpm --dir packages/tabitomo-core exec tsx ../../output/cloudkit-audit/reproduce-sync.ts`；存在问题时退出码为 1。
- 本次没有完成两台签名真机/两个独立客户端的真实 CloudKit 并发、离线恢复、账号切换、删除和重装恢复验收。
- Web 和产品 UI 未修改；共享 core、原生模块与 mobile storage 本次仅审计；新内容是审计报告和可重放的复现材料。

## 生产放行条件

1. 修复上述覆盖、删除、冲突恢复和版本保护问题，加入实际存储流程的持续回归测试。
2. 在原 container 的 Development 建立预期 record type 和加密字段，导出可版本管理的 schema，校验字段类型、权限和加密属性。
3. 在签名设备上验证真实读写；使用独立客户端覆盖分组并发、同组冲突、离线重连、删除、账号切换、重装和 schema 版本兼容。
4. 对已验收的 schema 执行 Production 部署，并重新导出比较；上传包含同步修复的新 build，再验证 TestFlight 的 Production 同步。

在这些条件满足前，不应把现有 build 1 标记为同步验收通过，也不能用“本地 preflight / release-readiness 全通过”替代后台 schema 与同步验收。
