# CloudKit 同步修复记录 — 2026-09-24

最新结论见 [二次复核记录](ios-cloudkit-sync-recheck-2026-09-24.md)：额外时序问题已修复，103 项 core 通过，真实设备账号/读取已验证，但生产放行仍缺完整真机同步验收。

本轮完成代码修复和 Development schema 初始化。尚未部署 Production、递增 build number 或上传新的 TestFlight 构建。

## 修复

- 共享 core 新增可注入 I/O 的同步协调器，mobile storage 只负责 Keychain / CloudKit 适配。
- 每次保存先按设置分组合并远端，再使用 CloudKit change tag 和 `.ifServerRecordUnchanged` 条件保存。冲突重新读取合并，最多尝试 5 次；可重试错误使用有界退避。
- 本地保存不等待前一个网络请求；网络返回时检查本地副本是否变化，避免用旧响应覆盖较新的本地编辑。表单保存使用打开时的 baseline，仅提交用户实际修改的分组。
- 删除会停止同步、使旧操作失效、等待在途上传完成，最后写入不含设置和 API key 的加密删除标记。其他修复版客户端重连时暂停同步，保留本地副本；重新开启同步才允许重新上传。
- 未来版本、损坏 payload 不再触发自动覆盖修复；本地未来版本也会阻止写入。相同分组时间戳使用稳定决胜规则，双向合并结果一致。设备时钟倒退时，后续编辑时间仍递增。
- iCloud 账号变化时，利用仅存于 Keychain 的 container-scoped opaque ID 暂停同步；前台每 30 秒及回到前台时重试。设置面板打开时不主动刷新草稿。
- 原生模块改为按需创建 CloudKit 容器；未签名模拟器明确使用本地存储，避免模块注册时触发系统断言。CloudKit 实际行为仍须在签名设备上验证。

## Schema 与旧构建

Container 保持 `iCloud.com.backrunner.tabitomo`，bundle ID 保持 `com.alkinum.tabitomo`。

已通过 Apple `cktool validate-schema`，将只有系统 Users 类型的 Development 初始化为 [versioned schema](../schemas/cloudkit/development.ckdb)，再从服务端重新导出确认：`TabitomoSettings.payload` 为 `ENCRYPTED STRING`，`updatedAt` 为 `DOUBLE`，设置 record 的读写权限仅 `_creator`。

新协议使用 `settings-v2` record ID，隔离上传过的 build 1 中不安全的 `settings-v1` 写入器。首次修改前 Development / Production 都没有 TabitomoSettings，故不存在已发布云端数据需要迁移。生产启用前应停用旧 build 1，并使用包含本次修复的新构建。

Production 导出与修复前完全一致，未改动。新增 `test:mobile:cloudkit-schema --live` 实际检查 Development 与版本化定义一致；`--require-production` 可作为之后部署完成的只读检查。此时 Production 尚未部署，该严格检查应失败。

## 验证

- Core：95/95 通过，其中同步专项 22/22 通过。最后补充版本字段校验与删除期间重新启用同步的时序保护后，完整 core 及 22 项同步回归均重新通过。
- Core / mobile TypeScript 检查通过。
- Mobile parity：569 项通过；release-readiness：203 项通过；App Store 静态材料检查：51 项通过。
- Web production build 与 Expo Web interaction smoke 通过。
- iOS Release 模拟器重新构建、安装、启动通过；首屏明暗主题及 settings-config safe area 检查通过；`settings-config-roundtrip` 验证加密导入/导出/保存/读取通过。
- 初次原生 smoke 检出了 eager CKContainer 初始化造成的模拟器启动崩溃；修复后重跑通过，成功日志为 `/tmp/tabitomo-sync-fix-ios-smoke-rerun.log`。
- [同步回归日志](../output/cloudkit-audit/sync-regression-after-fix.log)、[真实 schema 检查](../output/cloudkit-audit/schema-check-after-fix.json)。原 [审计报告](ios-cloudkit-production-readiness-2026-09-24.md)中的 4/8 失败属于修复前结果；持续回归现位于 `packages/tabitomo-core/src/settingsSyncStore.test.ts` 和 `settingsSync.test.ts`。

## 影响和待验收

- Web：翻译、设置和存储流程不变；共享隐私说明及静态页面反映新的云端删除语义。静态页面已生成，但本轮未部署官网。
- Mobile：设置同步协调、前台恢复、草稿保存以及云端删除说明更新。
- Shared core：版本解析、确定性合并和独立于平台的同步状态机更新。
- Native：原 container、加密字段、条件写入、账号身份和结构化冲突响应；不存在关闭加密的降级路径。
- Tests：并发双客户端、同设备在途保存、删除竞态、远端删除标记、离线恢复、有界冲突/瞬时错误重试、未来/损坏数据、账号切换、opt-out、旧草稿等均通过注入式 I/O 测试。它们不是实际 CloudKit 网络/真机证据。

重新打包前可使用当前代码；生产放行仍需要签名设备的真实读写、双端并发、断网重连、账号切换、删除和重装验收。之后才部署 schema、检查 Production 与定义一致，并验证新 TestFlight 构建。不能仅凭本轮自动化结果宣称端到端同步已完全验收。
