# 單挑場

電腦當大螢幕，手機當控制器的對打派對遊戲。桌球、羽球、拳擊，單人或雙人都能玩。

## 開始玩

1. 第一次使用先安裝 [Node.js](https://nodejs.org)（20 以上）。
2. 雙擊 `start.bat`，瀏覽器會打開大螢幕畫面。手動啟動的話，執行 `npm install`，再執行 `npm start`，然後開 http://localhost:3000。
3. 手機和電腦連同一個 Wi-Fi，用手機相機掃畫面上的 QR Code。
4. 在大螢幕上點一下，聲音才會打開（瀏覽器的規定）。

- **單人**：一支手機入場，選電腦「簡單／普通／困難」，按「準備」。
- **雙人**：兩支手機都入場，兩邊都按「準備」。
- **基礎練習**：每個項目第一次按「準備」會先在手機上練習，練完自動準備好；可以跳過，之後按「再練一次」重練。

## 操作

全部用手指在手機畫面上滑動，沒有按鈕。

| 遊戲 | 基本操作 | 進階（不會也能玩） |
|---|---|---|
| 桌球 | 手指滑動，把球拍移到圈圈上，碰到球就打回去 | 往旁邊滑控制方向；圈圈合上時往前快滑是強力球，往後拉是短球 |
| 羽球 | 球飛過來時滑一下，早一點也行；跑位和起跳都自動 | 往上滑高遠球，往下滑殺球，往旁邊滑平快球 |
| 拳擊 | 左右半邊往上滑出左右拳，按住不動是防禦 | 往下滑打肚子，往旁邊滑閃躲，按住再往上滑是重拳 |

飛鏢暫時不開放，程式還留在 `public/games/darts.js`。

## 連不上時

- **手機打不開網頁**：Windows 防火牆跳出詢問時，選「允許存取」，並勾選目前使用的網路類型。
- **學校、公司、旅館的 Wi-Fi**：常會擋裝置互連。改用手機開熱點，電腦和另一支手機都連上去。
- **不同 Wi-Fi**：要有公開網址。把專案放到能跑 Node.js 的主機（例如 Render），或用通道工具（例如 Cloudflare Tunnel）。伺服器會依網址自動產生正確的 QR Code；若沒有，用環境變數 `PUBLIC_URL` 指定。GitHub Pages 和 Google Apps Script 不能跑這種即時連線伺服器。
- **體感揮拍（羽球）**：手機瀏覽器只在 https 網址開放動作感測器，所以區網的 http 網址看不到「開啟體感」。
- **連接埠被占用**：先設定 `PORT` 再啟動，例如 `set PORT=3100`。

## 放上網(Render 免費方案)

1. 在 GitHub 建一個空的儲存庫,把這個資料夾推上去。
2. 到 Render 選 New → Blueprint,連結這個儲存庫。設定都寫在 `render.yaml`,直接按套用。
3. 部署完成後,用電腦打開 `https://….onrender.com` 當大螢幕,手機掃 QR Code。

閒置 15 分鐘會休眠,下次打開約等一分鐘。重新部署或休眠後,原本的房間會消失,重新整理大螢幕就有新房間。

## 架構

```
手機 /play  ──輸入──▶  server.js（只轉送）  ──輸入──▶  大螢幕 /（遊戲邏輯與畫面）
            ◀──狀態──                        ◀──狀態──
```

- `server.js`：房間、QR Code、訊息轉送、斷線重連。
- `public/match.js`：大廳、倒數、暫停、勝負。
- `public/games/`：各項遊戲的規則和電腦對手，不碰畫面，可單獨測試。
- `public/practice.js`：基礎練習的步驟和陪練員，在手機上自己跑。
- `public/stage/`：3D 場景、人物姿勢、特效、飛鏢的分割畫面。
- `public/controller.*`：手機控制器。`public/view.js`：手機上的個人視角比賽畫面。

執行測試：`npm test`

## 換成 Unity 或 Godot 當大螢幕

用 WebSocket 連 `/ws`，收送 JSON：

| 方向 | 訊息 |
|---|---|
| 大螢幕 → 伺服器 | `{"t":"create"}`；重連時加 `"resume":{"code","token"}` |
| 伺服器 → 大螢幕 | `created`（`code`、`token`、`joinUrl`、`qrSvg`、`players`）、`player`（`slot`、`name`、`connected`）、`input`（`slot`、`d`） |
| 大螢幕 → 手機 | `{"t":"state","to":0,"d":{…}}`，手機依 `d` 顯示畫面；`{"t":"fx","to":0,"d":{"buzz":40}}` 震動 |
| 手機 → 伺服器 | `{"t":"join","code","name","token"}`、`{"t":"input","d":{…}}` |

`d` 的輸入格式：`gesture`（`pad`、`g`: tap/up/down/left/right）、`hold`（`pad`、`on`）、`aim`（`x`、`y`: -1 到 1）、`throw`。

## 修改人物或場館模型

模型已經做好放在 `public/assets/models/`，平常不用動。要改外型時：

- `node tools/body.mjs`：重新產生選手與觀眾。臉部五官畫在 `public/stage/body.js` 的 `drawFace`。
- `node tools/props.mjs <concert.gltf>`：燈架、聚光燈、喇叭。
- `node tools/clips.mjs <AnimationLibrary_Godot_Standard.glb>`：出拳、挨打、倒地的動作曲線。

後兩項要先從 CREDITS.md 的連結下載原始素材。

素材出處見 [CREDITS.md](CREDITS.md)。
