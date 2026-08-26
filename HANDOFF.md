# 美股模擬交易系統交接說明

交接日期：2026-08-27  
系統 ID：`us-stock-simulator-v1`  
環境：`staging`

## 系統邊界

本專案只進行模擬交易，不連接券商、不提交真實訂單、不發送 LINE 或
Email，也不讀寫既有「美股ETF（正式－wu.shinhuei）」專案。

禁止把正式系統的程式、Script Properties、觸發器、通知權杖或持股狀態
複製到本專案。

## 線上資源

- GitHub：<https://github.com/wushinhuei/us-stock-simulator>
- GitHub Pages：<https://wushinhuei.github.io/us-stock-simulator/>
- Cloud Run API：<https://us-stock-simulator-api-708993332539.asia-east1.run.app>
- Google Cloud 專案：`us-stock-simulator-20260825`
- 區域：`asia-east1`
- Cloud Run Job：`us-stock-simulator-job`
- Cloud Scheduler：`us-stock-simulator-5min`
- 服務帳號：`us-stock-simulator-runner@us-stock-simulator-20260825.iam.gserviceaccount.com`
- Cloud Storage：`gs://us-stock-simulator-20260825-data`
- Firestore 根集合：`us_simulator_v1`
- Secret Manager：`us-stock-simulator-bootstrap`
- Apps Script：`美股模擬交易系統`

Apps Script 只作唯讀代理，現有觸發器數量為 0，尚未公開部署。

## 目前部署狀態

- staging 起始帳戶已初始化一次，儀表板狀態為 `BOOTSTRAP`。
- 初始化執行：`us-stock-simulator-job-9n2rc`，結果成功。
- Job 映像：`staging-c2fc262`，目前 `RUN_MODE=tick`。
- Scheduler 必須維持 `PAUSED`。
- 公開 API 只有 `GET /health` 與 `GET /dashboard`。
- 通知功能與券商功能均為關閉。
- 模擬手續費及交易稅為 0；一般標的每側滑價 0.10%，槓桿 ETF 0.15%。

## 私密資料

交接 ZIP 不包含下列內容：

- `bootstrap-account.json`
- Secret Manager 的秘密內容或版本資料
- LINE、Email、券商或 Google 登入憑證
- API 權杖、Cookie、帳號密碼或瀏覽器資料

私密起始快照只存在本機忽略檔及 Google Secret Manager。需要更新時，應先
重新確認帳戶快照，再新增 Secret 版本；不得提交到 GitHub 或寫入 Apps Script。

## 本機接手

需要 Node.js 22 以上版本。

```powershell
npm.cmd install
npm.cmd test
npm.cmd run check
```

預期結果為 13 項測試全部通過，語法檢查成功。`npm` 目前會回報 2 個中度
嚴重性的間接相依套件問題，部署前不得忽略未來新增的高風險或重大漏洞。

## 驗證網址

```text
GET https://us-stock-simulator-api-708993332539.asia-east1.run.app/health
GET https://us-stock-simulator-api-708993332539.asia-east1.run.app/dashboard
```

`/health` 必須回傳 `simulationOnly=true`、`notifications=false`、
`brokerage=false`。`/dashboard` 的 `systemId` 必須為
`us-stock-simulator-v1`。

## 尚未完成的啟用門檻

1. 產生並完成至少一年、不使用未來資料的歷史回測。
2. 另行驗證免費 5 分鐘資料可取得期間；LOFF、SK 歷史不足一年，必須在報告中標示。
3. 連續完成五個美股交易日 staging 前測。
4. 驗證行情缺漏、Yahoo 限流、休市日、夏令時間與重複執行不會建立假交易。
5. 確認五日內沒有 LINE、Email 或券商連線。
6. 經人工檢查回測及 staging 報告後，才能決定是否啟用 Scheduler。

在上述門檻全部完成前，不得執行：

```text
gcloud scheduler jobs resume us-stock-simulator-5min --location=asia-east1
```

## 重要檔案

- `README.md`：系統摘要與發布流程。
- `deploy/staging-result.json`：已驗證的部署資源與狀態。
- `deploy/scheduler.md`：排程與環境變數說明。
- `src/config.js`：標的池、費用、滑價與風控參數。
- `src/engine.js`：帳戶、委託、成交與風控引擎。
- `src/main.js`：初始化及每次 tick 入口。
- `scripts/backtest.js`：歷史回測入口。
- `test/core.test.js`：隔離、風控、成交、時區與 API 測試。

## 交接驗收

- Git 工作樹必須乾淨。
- ZIP 內不得出現 `bootstrap-account.json`、`node_modules`、`.env` 或 `.clasp.json`。
- 解壓後可執行測試與語法檢查。
- 線上儀表板可讀取模擬帳戶，且模擬訂單與成交不因初始化而產生。
- Scheduler 保持暫停，正式美股提醒系統不受影響。
