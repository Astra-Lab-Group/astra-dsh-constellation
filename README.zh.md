---
description: "团队单一事实源，以只读、软注入的注册表服务形式供 Astra Harness 使用。"
kind: "package-reference"
---

# astra-dsh-constellation

[English](README.md) | 中文

## 概述

团队单一事实源，以只读、软注入的注册表服务形式供 Astra Harness 使用。

插件为每个团队加载一份注册表文件——S 表达式或 XML——并把它发布为 `constellation` 服务。消费方（适配器、智能体工具、面板）像解析任何 harness 服务一样解析它，缺席时优雅降级。

契约在 harness 仓库：`docs/design/constellation-service.md`。

## 目录

- 用法
- 开发

## 用法

```yaml
- id: constellation
  name: astra-dsh-constellation
  inject: []
  config:
    # One fleet, one URL — the published SSOT (read-only, fleet CA):
    url: https://registry.example.test/fleet-constellation/registry
    # path: /path/to/registry.yaml                      # local checkout instead
    # tokenEnv: CONSTELLATION_TOKEN                     # only if the endpoint needs a bearer
    # exposeSnapshot: false                             # opt out of the layer-1 roster section
    reloadOnChange: true                                 # local files only
```

## 开发

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm typecheck
pnpm build
pnpm test
```

CI 在钉住的 Guix 工具链（`.guix/manifest.scm`、`.guix/channels.scm`）内跑同一条链。

## 开发备注

树内开发：用仓库的标准工作流构建与测试（`pnpm run build`、`pnpm run test`）；循环流程见根 README 和 AGENTS.md。

## 路由（层级）

注册表可以在每个智能体上携带一个交互层级（见 ADR 0008）：

| 层级 | 含义 |
|:--|:--|
| `primary` | 唯一的主要用户表面 |
| `secondary` | 有 UI，交互频率较低 |
| `relay` | 只做交接，永不面对用户 |

`route(kind, from?)` 回答**是谁**，从不回答怎么做：`rsi-request` 去 primary，而 `dispatch` 和 `handoff` 去请求者的 `owner`。声明两个 primary 的花名册会被当作配置错误拒绝，而不是部分提供服务。

`accepts` 列出智能体愿意接收的交互种类；声明 `rsi-improve` 的智能体是能够产出并验证改进的那一种。

## 模型体验

间接地，经由把注册表解析为工具、面板与提示的那些消费方。

#### KV Cache 效应

解析结果只经由这些消费方自己的输出抵达模型，像任何其他工具结果一样追加；注册表本身不发起请求。


## 已知限制与延后工作

- **只读且软注入** — 缺席的注册表让消费方优雅降级，但过期的注册表会被照原样服务，直到重新加载。
- **仅本地文件可重载** — URL 注册表在启动时抓取，所以舰队文档的变更要等重启。
