# 輔助記憶網站（Cloudflare Workers + D1）

本資料夾已準備好直接作為 GitHub 儲存庫根目錄上傳，並透過 GitHub Actions 自動部署至 Cloudflare Workers 與 D1 資料庫（`ace85ee7-e36b-48fa-9c2d-c60959bea1ed`）。

---

## 上傳與自動部署步驟

### 1. 取得 Cloudflare 資訊

1. **`CLOUDFLARE_ACCOUNT_ID`**：
   - 登入 [Cloudflare Dashboard](https://dash.cloudflare.com/)。
   - 進入 **Workers & Pages**（或看瀏覽器網址列 `https://dash.cloudflare.com/<這串就是Account_ID>/...`），複製右側的 **Account ID**。
2. **`CLOUDFLARE_API_TOKEN`**：
   - 前往 [Cloudflare API Tokens](https://dash.cloudflare.com/profile/api-tokens) → 點擊 **Create Token**。
   - 選擇 **Edit Cloudflare Workers** 範本（Use template）。
   - 在 **Permissions** 區塊點擊 **+ Add more**，新增一項：
     - **Account** → **D1** → **Edit**
   - **Account Resources** 選擇你的帳號（或 All accounts），建立後複製產生的 Token。

### 2. 在 GitHub 建立儲存庫並設定 Secrets

1. 在 GitHub 建立一個新的空白 Repository（不需勾選自動產生 README）。
2. 進入該 GitHub Repository → **Settings** → **Secrets and variables** → **Actions** → 點擊 **New repository secret**，依序新增以下 2 個 Secret：
   - Name: `CLOUDFLARE_ACCOUNT_ID` ／ Secret: 貼上你的 Account ID
   - Name: `CLOUDFLARE_API_TOKEN` ／ Secret: 貼上剛才建立的 API Token

### 3. 推送 `cloudflare` 資料夾到 GitHub

在本資料夾（`cloudflare`）開啟終端機執行（首次使用 Git 若尚未設定名稱與信箱，請先執行前兩行）：

```bash
git config user.name "你的名稱"
git config user.email "你的信箱"
git commit -m "Initial commit"
git remote add origin https://github.com/<你的GitHub帳號>/<你的Repo名稱>.git
git push -u origin main
```

推送完成後，GitHub Actions 會自動執行 `.github/workflows/deploy.yml`：
1. 在 D1 資料庫 `ace85ee7-e36b-48fa-9c2d-c60959bea1ed` 建立 `users`、`sessions`、`cards` 資料表。
2. 部署前端網頁與後端 API 至 Cloudflare Workers（預設名稱為 `memory-aid`，可在 `wrangler.toml` 修改 `name`）。
3. 部署成功後，可在 GitHub Actions 執行紀錄或 Cloudflare Dashboard → **Workers & Pages** → **memory-aid** 看到你的網站網址（`https://memory-aid.<你的子網域>.workers.dev`）。
