
## 4. 交互层级与路由（tier）

### 4.1 字段

`tier` 是 agent 记录上的可选字段，取值 `primary` / `secondary` / `relay`。
缺失时表示该 agent 不参与层级路由（典型是执行者）。

| tier | 含义 | 约束 |
|:--|:--|:--|
| `primary` | 用户的主交互面 | 全表**恰好一个** |
| `secondary` | 有界面但频率低 | 0–N |
| `relay` | 纯承接转交，不面向用户 | 0–N |

### 4.2 校验

加载时若 `primary` 的数量不等于 1，视为注册表无效：**保留上一份可用的注册表并记录错误**，
不提供部分结果（与「过期名册优于失败查询」的既有策略区分：形态错误属于配置错误，不是暂时不可达）。

### 4.3 路由查询

服务暴露 `route(kind)`，返回目标 agent 名：

| kind | 目标 |
|:--|:--|
| `dispatch` | 发起者 `owner`；未设置时返回 `undefined` |
| `rsi-request` | `primary`；若发起者本身就是 primary，返回自身 |
| `handoff` | `owner` |

`route` 只回答「谁」，不发起任何调用——传输由调用方按 ADR 0008 选择 ACP 或 A2A。

### 4.4 能力声明

`accepts` 是可选字符串数组，声明该 agent 愿意接收的交互种类
（`dispatch` / `handoff` / `rsi-request` / `rsi-improve` / `health`）。
未声明表示不限。`rsi-improve` 的声明者即被视为能产出并验证改进的实例。
