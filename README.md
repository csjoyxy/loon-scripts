# loon-scripts

个人 Loon 脚本与插件合集。插件通过订阅链接导入 Loon，仓库更新后自动生效。

## 目录

- `plugins/` — Loon 插件（.lpx），订阅导入入口
- `scripts/` — 脚本本体（.js），由插件引用
- `rules/` — 分流规则（.list）：手动维护 + `rules/auto/` 每日自动更新

## 插件列表

| 插件 | 说明 | 订阅链接 |
|---|---|---|
| GyrfalconVPN 解锁全部 VIP 节点 | 转载自 [ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx)，仅转换配置格式 | https://raw.githubusercontent.com/csjoyxy/loon-scripts/main/plugins/gyrfalcon_unlock.lpx |
| 拼多多打卡（自动获取 CK） | 转载自 [ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx) v1.2.0，圈X API 垫片转换，每天 08:18 打卡 | https://raw.githubusercontent.com/csjoyxy/loon-scripts/main/plugins/pdddk.lpx |

## 规则列表

| 规则 | 说明 | 订阅链接 |
|---|---|---|
| 虚拟币交易所 | OKX/Bitget/Bybit/Gate/Kraken/KuCoin/MEXC/火币域名，订阅时指定策略为自建出口 | https://raw.githubusercontent.com/csjoyxy/loon-scripts/main/rules/crypto-exchanges.list |
| AI 平台 | 每日自动更新 | https://raw.githubusercontent.com/csjoyxy/loon-scripts/main/rules/auto/ai/ai.list |
| 币圈钓鱼拦截 | ScamSniffer，每日自动更新 | https://raw.githubusercontent.com/csjoyxy/loon-scripts/main/rules/auto/scamsniffer/ScamSniffer.list |
| DustinWin 镜像 | 15 套，每日自动更新 | https://raw.githubusercontent.com/csjoyxy/loon-scripts/main/rules/auto/dustinwin/proxy.list |

## 使用方法

把插件订阅链接加进 Loon 配置的 `[Plugin]` 段，例如：

```
[Plugin]
https://raw.githubusercontent.com/csjoyxy/loon-scripts/main/plugins/gyrfalcon_unlock.lpx, enabled=true
```

## 说明

- 转载脚本均在文件头标明原作者与来源，逻辑不做改动（兼容垫片除外）。
- 自动更新的规则镜像在 [loon-rules](https://github.com/csjoyxy/loon-rules) 等仓库，本仓库只放手动维护的脚本、插件与规则。
