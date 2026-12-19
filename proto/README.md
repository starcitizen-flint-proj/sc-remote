> 类型：权威协议来源说明
> 权威范围：`proto/` 中的游戏遥测/动作 proto 来源、许可与使用方式
> 失效条件：上游 SDK 更新或更换所同步的 proto 版本时
> 最后修改：2026-12-20

# 协议来源

- `sc/game/telemetry/v1/api.proto`、`types.proto` 复制自官方 SDK 仓库
  <https://github.com/cig-oss/starcitizen-sdk>（发布标签 `sc-5.0.4`，游戏 Alpha 5.0.0）的
  `crates/sc-telemetry-proto/proto/sc/game/telemetry/v1/`，内容未修改。
- 工作区内的原始出处与字段语义说明见
  [`../../sc-data-interface-docs/README.md`](../../../sc-data-interface-docs/README.md)（不复制其规则）。
- 许可与声明保留在 `LICENSE`、`NOTICE`；公开分发时一并保留。本项目为非官方独立项目。

后续阶段用 `proto/` 作为唯一协议输入，由各语言工具链分别生成代码（见
[`../docs/DEVELOPMENT.md`](../docs/DEVELOPMENT.md) 第 2、4 节）。当前 Phase 0 不生成 gRPC 桩代码。
