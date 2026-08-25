# 美股模擬交易系統

這是一套全新、獨立的美股模擬交易系統。它不連券商、不送出真實訂單、不發送 LINE 或 Email，也不讀寫既有正式美股提醒專案。

## 固定邊界

- 系統 ID：`us-stock-simulator-v1`
- GitHub 儲存庫目標：`us-stock-simulator`
- Firestore 根集合：`us_simulator_v1`
- Cloud Run：`us-stock-simulator-job`、`us-stock-simulator-api`
- Scheduler：`us-stock-simulator-5min`
- 服務帳號：`us-stock-simulator-runner`
- 公開 API 只有 `GET /health` 與 `GET /dashboard`
- Firstrade 模擬規則：買賣手續費 0、交易稅 0；一般標的每側計 0.10% 滑價，槓桿 ETF 每側 0.15%

## 標的與策略

核心：SPYM、SCHG、INTW、LOFF、SK；SPY 為市場基準。

觀察池：SPY、QQQ、IWM、SMH、XLK、XLF、XLE、XLV、NVDA、MSFT、AAPL、AMZN、GOOGL、META、AVGO。

系統支援當沖、短線與波段模擬，使用整股、下一根 5 分鐘 K 棒和保守滑價成交。行情缺漏、過期或技術資料不足時阻擋交易。

## 本機驗證

```powershell
npm.cmd install
npm.cmd test
npm.cmd run check
```

## Staging 部署

- GitHub Pages：<https://wushinhuei.github.io/us-stock-simulator/>
- Cloud Run API：<https://us-stock-simulator-api-708993332539.asia-east1.run.app>
- Cloud Run Job：`us-stock-simulator-job`（staging 起始快照已初始化一次）
- Cloud Scheduler：`us-stock-simulator-5min`（保持暫停）
- Apps Script：`美股模擬交易系統`（唯讀代理、0 個觸發器、未公開部署）

目前 `/health` 與 `/dashboard` 已上線，儀表板資料狀態為 `BOOTSTRAP`。
Job 已還原成 `RUN_MODE=tick`，但 Scheduler 仍保持暫停；這不代表正式排程已啟用。

## 私密起始快照

複製 `bootstrap-account.example.json` 為 `bootstrap-account.json`，再填入施工當日重新確認的現金、持股、成本與市值。實際檔案已由 `.gitignore` 排除，不得提交到 GitHub、放進網頁或寫入 Apps Script。

在快照尚未重新確認前，只能執行測試與 staging，不得啟用 production 排程。

## 目錄

- `src/`：行情、評分、模擬帳戶、風控、儲存及唯讀 API。
- `web/`：獨立 GitHub Pages 儀表板。
- `apps_script/`：全新 Apps Script 專案的唯讀代理。
- `deploy/`：獨立 Google Cloud 資源安裝與排程說明。
- `scripts/`：一年以上回測與 staging 單次執行入口。
- `test/`：指標、風控、成交、時區、API 與隔離測試。

## 發布流程

推送至 GitHub 後，CI 會以 Node.js 22 執行測試與語法檢查。GitHub Pages
工作流程只發布 `web/`，並從 repository variable `US_SIM_API_URL` 注入唯讀
Cloud Run API 網址；未設定時頁面會明確顯示尚未連線，不會製造模擬資料。

正式啟用前仍須完成最新帳戶快照、一年以上歷史回測、五個交易日 staging
前測，以及新舊雲端資源隔離檢查。
