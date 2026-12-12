# registry 的格式

registry 是**我们私有的配置**（不是 DSH 上游定义），因此适用项目约定：
配置与结构化数据的 SSOT 用 Guile Scheme。同时接受 XML，作为**兼容与手写补充**。

## 三种格式的定位

| 格式 | 定位 | 权威性 |
|:--|:--|:--|
| **Guile Scheme**（`.scm`） | **优先项**；git 钉版本，评审对象是文件本身 | SSOT |
| **XML** | 兼容格式；不熟悉 Scheme 的人可直接手写；便于异构端与工具链消费 | 同权输入 |
| YAML | 历史格式；读取路径**暂时保留**，不再作为 SSOT 推荐 | 待淘汰 |

YAML 保留读取是为了不打断运行中的实例（它们每 5 分钟刷新一次）。当所有实例都升级到
支持 Scheme/XML 之后，YAML 的读取路径与依赖一起删除。

## 选择依据

**Scheme 为优先项**的理由不是品味，而是既有约定的三条性质：

1. 单源、git 钉版本、评审对象即文件
2. 结构化数据可被消费端按数据子集直读（无需解释器）
3. 需要给读不了 S 表达式的消费端时，构建侧经 SXML 派生视图

**XML 同权**的理由：

1. **手写门槛低**——不熟悉 S 表达式的人也能贡献一条记录
2. **工具链友好**——任何编辑器、校验器、转换器都能处理
3. **与派生视图同一语言**——我们本来就要派生 XML 给异构端，格式统一减少一处转换

## Scheme 形状

单一文档，`(registry …)` 为根：

```scheme
;; Fleet registry — the single source of truth for every agent in the constellation.
(registry
  (meta
    (registry-version "1.1.0"))

  (agents
    (agent
      (name "example")
      (role orchestrator)
      (tier primary)
      (host "<HOST-1>")
      (model standard)
      (channel desktop)
      (version "0.23.1")
      (patches)
      (health-check
        (type command)
        (target "hermes --version"))
      (card
        (description "…")))))
```

枚举值（`role`、`tier`、`health-check.type`）用**符号**（不加引号），自由文本用**字符串**。
区分的理由：符号可被 Guile 直接 `case` 匹配，字符串不会被误读为符号。

## XML 形状

```xml
<?xml version="1.0" encoding="UTF-8"?>
<registry version="1.1.0">
  <agent>
    <name>example</name>
    <role>orchestrator</role>
    <tier>primary</tier>
    <host>&lt;HOST-1&gt;</host>
    <model>standard</model>
    <channel>desktop</channel>
    <version>0.23.1</version>
    <health-check type="command">
      <target>hermes --version</target>
    </health-check>
    <card>
      <description>…</description>
    </card>
  </agent>
</registry>
```

XML 中枚举与文本不区分（都是文本节点）；读取方按字段语义解释。

## 读取

`parseRegistry` 由**内容**判断格式，不依赖文件扩展名——从 URL 取来的 registry 没有名字可循。

| 内容开头 | 读取器 |
|:--|:--|
| `(` 或 `;;` | S 表达式 |
| `<` | XML |
| 其余 | YAML |

**不引入完整 Scheme 解释器**：消费的只是数据子集（列表、符号、字符串、数字），
与约定「消费端能读数据子集 → 直读」一致。

## 验收

三种格式的等价性不是「都能读」，而是**产生完全相同的 records 与 registry version**，
且路由结果一致。测试对同一份数据跑三个读取器并逐字段比对。
