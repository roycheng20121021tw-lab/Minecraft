# MiniVoxel — 3D 體素生存冒險（支援電腦與手機瀏覽器）

純靜態網頁版 3D Minecraft 風格生存冒險遊戲，**無需任何 `.bat` 檔或打包工具**，直接雙擊 `index.html` 即可遊玩，也可直接部署至 **GitHub Pages (`username.github.io`)**！

## 手機版操作說明
- **左下角虛擬搖桿**：移動角色
- **畫面空白處滑動手指**：旋轉視角
- **右下角按鈕**：`挖 / 打`（按住挖掘或點擊攻擊）、`放 / 用`（放置方塊或啟動祭壇/工作檯）、`跳躍`、`蹲下`
- **上方快捷鈕**：`背包/合成`、`吃食物`、`珍珠`、`龍蛋`
- **底部 9 格快捷欄**：直接點擊切換方塊

## 如何部署到 `github.io` 網站
1. 登入 GitHub，建立一個新的 Repository（若要使用根網址，請命名為 `你的帳號.github.io`；或任意名稱如 `minivoxel`）。
2. 點擊 **Add file → Upload files**，將 `C:\Users\roych\minivoxel\` 資料夾內的所有檔案（含 `index.html`、`style.css`、`.nojekyll` 與 `src/` 資料夾）上傳並 Commit。
3. 前往該 Repository 的 **Settings → Pages**，在 **Source** 選擇 **Deploy from a branch**，Branch 選擇 `main` / `(root)` 後儲存。
4. 等待約 1 分鐘，即可在 `https://你的帳號.github.io/`（或 `https://你的帳號.github.io/minivoxel/`）用電腦或手機直接打開遊玩！
