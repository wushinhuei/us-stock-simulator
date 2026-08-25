# 美股模擬交易系統 Apps Script 唯讀代理

這是全新、獨立的 Apps Script 專案內容。它只有 `doGet` 唯讀入口，不建立觸發器、不發送 LINE／Email、不儲存持股，也不得貼到既有正式美股提醒專案。

部署時建立新專案「美股模擬交易系統」，設定 Script Property：

```text
US_SIM_DASHBOARD_URL=https://us-stock-simulator-api-....run.app
```

Web App 只提供 `?action=dashboard` 與 `?action=health`。
