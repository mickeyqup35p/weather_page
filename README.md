# 台灣 3D 氣象與環境即時監測模型

純靜態網頁（HTML / CSS / ES Modules + Three.js），不需後端與資料庫，可直接部署於 **GitHub Pages**，並透過 **GitHub Actions** 定時擷取政府開放資料更新。

## 功能特色

- **3D 台灣真實地形模型**：使用真實地形高程資料（DEM）建構台灣本島與離島山脈起伏，並貼合縣市行政區界線。
- **四大資料模式**（地表平滑漸層著色）：
  - 🌧️ **降雨量**（未來 3 天預報）
  - 🌡️ **氣溫**（未來 3 天預報）
  - 😷 **空氣品質 AQI**（過去 24 小時觀測 + 未來日預報）
  - ☀️ **紫外線 UVI**（過去 24 小時觀測 + 未來日預報）
- **時間軸與播放控制**：支援拖曳時間軸、播放／暫停、播放速度切換（`0.5x`、`1x`、`2x`、`4x`）。
- **多元視角控制**：
  - 鍵盤 `W` `A` `S` `D` 移動位置
  - 鍵盤方向鍵 `↑` `↓` `←` `→` 調整旋轉與傾斜角度
  - 滑鼠左鍵旋轉、右鍵平移、滾輪縮放
  - 觸控螢幕單指旋轉角度、雙指縮放與平移
  - 快捷視角按鈕（全覽、北/中/南/東部、垂直俯視、界線開關）

## 部署至 GitHub Pages

1. 將此專案推上 GitHub Repository。
2. 到 Repository 的 **Settings → Pages**，將 Source 設為 **Deploy from a branch**，選擇 `main` 分支的 `/ (root)` 目錄並儲存。
3. （選用）啟用即時政府開放資料自動更新：
   - 至 [中央氣象署開放資料平台](https://opendata.cwa.gov.tw/) 申請免費 API 授權碼（`CWA_API_KEY`）。
   - 至 [環境部環境資料開放平臺](https://data.moenv.gov.tw/) 申請免費 API Key（`MOENV_API_KEY`）。
   - 到 GitHub Repository 的 **Settings → Secrets and variables → Actions**，新增上述兩個 Repository Secrets。
   - `.github/workflows/update-data.yml` 會每小時自動執行 `scripts/fetch_data.py`，將最新資料寫入 `data/weather-data.json` 並自動 commit。

## 本地預覽

```bash
python -m http.server 8080
```

開啟瀏覽器前往 `http://localhost:8080`。
