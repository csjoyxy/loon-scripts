# rules

Loon 分流规则（.list），通过 raw 链接以远程规则方式订阅。

- `crypto-exchanges.list` — 虚拟币交易所域名，手动维护；订阅时指定策略为自建出口。
- `auto/` — 每日自动更新的规则集（GitHub Actions）：
  - `auto/ai/ai.list` — AI 平台域名（v2fly + ACL4SSR）
  - `auto/dustinwin/*.list` — DustinWin 规则镜像转 Loon 格式
  - `auto/scamsniffer/ScamSniffer.list` — ScamSniffer 币圈钓鱼域名
