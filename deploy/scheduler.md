# Cloud Run 與排程

正式部署前必須先完成本機測試、至少一年回測、五個交易日前測，以及最新帳戶快照確認。

資源名稱固定：

- Job：`us-stock-simulator-job`
- API service：`us-stock-simulator-api`
- Scheduler：`us-stock-simulator-5min`
- Service account：`us-stock-simulator-runner`
- Firestore root：`us_simulator_v1`

Scheduler 使用 `America/New_York` 時區，工作日 09:25–16:05 每 5 分鐘觸發。程式仍會自行檢查正式交易時段與休市日，非交易時間在讀寫帳戶前退出。

必要環境變數：

```text
RUN_MODE=tick
US_SIM_ENV=staging
US_SIM_GCS_BUCKET=<獨立bucket>
US_SIM_BOOTSTRAP_FILE=/secrets/bootstrap-account.json
```

API 使用相同映像但設 `RUN_MODE=api`。公開服務只允許 `GET /health` 與 `GET /dashboard`。

不得設定任何 `LINE_*`、`GMAIL_*`、券商或原美股提醒專案相關變數。
