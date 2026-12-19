# 羽球球路即時分析 Web App

給球員與教練使用的瀏覽器端羽球分析工具。支援即時鏡頭、上傳影片與內建範例球局，並同時處理單打與雙打。

網站：https://tiongwy.github.io/badminton-shot-analysis/

## 功能

- 即時鏡頭分析：`getUserMedia`、前後鏡頭切換、FPS／解析度、開始／暫停／錄影，以及無權限時的友善備援。
- 上傳影片分析：MP4 / WebM / MOV、播放控制、0.25x / 0.5x / 1x、逐幀、時間軸與回合／球路標記。
- 內建範例：首次開啟即可檢視軌跡、熱區、移動路線與戰術建議。
- 四點場地透視校正：以真實單應性矩陣把畫面映射到 BWF 球場（13.4m × 6.1m / 單打 5.18m）。
- 瀏覽器端追蹤：幀差／高對比快速區塊偵測羽球候選，並提供信心值與手動標記補正。
- 分析模組：球種分類、落點熱區、球員移動與回中速度、回合失分原因、即時與賽後戰術建議。
- 本機儲存（IndexedDB / localStorage）與 JSON / CSV 匯出。

本專案不依賴付費 API。羽球速度極快，自動追蹤僅供輔助；正式統計請搭配手動標記。分析資料只留在瀏覽器本機。

## 本機執行

```bash
npm install
npm run dev
```

## 驗證

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

GitHub Pages 使用 `GITHUB_PAGES=true npm run build`，網站路徑是 `/badminton-shot-analysis/`。
