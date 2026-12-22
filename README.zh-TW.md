# Antigravity Glass Studio（反重力佈景工作室）

**專為 Windows 版 Antigravity Desktop 打造的 3D PBR 反重力星環、真實光學折射極光雨、Windows 11 原生磨砂玻璃、即時額度列與 DPAPI 多帳號切換器。**

[English](README.md) · [繁體中文](README.zh-TW.md)

![Antigravity Glass Studio — 黑曜奇點反重力星環與佈景工作室](docs/images/zerog-sanctuary.png)

*反重力星環（黑曜奇點）：3D PBR 機甲星海艦隊、懸浮視差遺跡、即時 Token 能量晶核、底部額度列與佈景工作室面板。*

> 🎬 **[觀看 28 秒實機演示影片（MP4）](docs/media/antigravity-glass-demo.mp4)** — Q 版哈基米娘、拉桿式思考程度、櫻花雨／極光雨／反重力換裝與指令成敗反應。

參考 [codex-glass-themes](https://github.com/mabyes1/codex-glass-themes) 架構並針對 **Antigravity Desktop** 重新設計，透過本機 loopback CDP（`--remote-debugging-port`）掛載，不修改 `Antigravity.exe` 或 `app.asar`。

---

## 實景預覽

### 極光雨觀測窗 — 真實球面折射水珠與場景連動變色面板
![東京賽博極光雨與暮紫粉光連動面板](docs/images/aurora-cyber-rain.png)

*東京賽博雨夜：雙線性絲滑極光幕、斜落景深雨絲、上下顛倒折射夜景的物理大水珠，工作室面板與側欄自動染上暮紫粉光。*

### 東京櫻花雨 — 滿屏粉白櫻花樹海 ＋ 燒 Token 下櫻吹雪 🌸
| 目黑川夜櫻（深色夜櫻玻璃 ＋ 連動面板） | 新宿春晝櫻（自動切換柔白淺色玻璃） |
| :---: | :---: |
| ![目黑川夜櫻](docs/images/sakura-meguro.png) | ![新宿春晝櫻](docs/images/sakura-daylight.png) |

*平時有緩緩翻飛的 3D 真實缺口櫻花花瓣，每次模型回話燒掉 Token 就吹起一陣斜向櫻吹雪（Neon 虹彩粉櫻、Hydrogen 暖金落櫻、Flash 白雪櫻風），游標滑過還會帶起微風旋轉花瓣。*

### 沉浸全螢幕氣氛
| 反重力 · 日冕浮爐（黑曜熔金） | 極光雨 · 京都翠雨（松青翡翠） |
| :---: | :---: |
| ![日冕浮爐](docs/images/zerog-solar.png) | ![京都翠雨](docs/images/aurora-kyoto-rain.png) |

---

## 六種佈景模式

1. **反重力（Zero-G）**
   - 4 張 16:9 3D PBR 深空聖殿底圖（黑曜奇點、極晝稜鏡、日冕浮爐、翠玉星門）。
   - 去背 PBR 機甲星海艦隊（機甲光鰩、折翼光隼、深空水晶水母、遠景黑金反重力巨鯨艦），具波動擺尾切幀動畫與失重巡航物理。
   - 4 種懸浮視差遺跡（裂縫黑曜石碑、星象陀螺儀、紫冰晶簇、盆景微浮島）、滑鼠引力場、引力波衝擊與重力翻轉玩具。
2. **極光雨（Aurora Rain）**
   - 4 張 16:9 寫實雨夜場景（北歐極夜峽灣、東京賽博散景、京都深夜竹林水庭、冰島黑沙灘黃昏）。
   - 低解析軟畫布雙線性絲滑極光幕（零條紋色帶）＋3 層景深斜落大雨絲＋**真實光學折射玻璃水珠**（上下顛倒折射背景夜景、底部陰影、焦散亮弧、滑落珠痕與水滴融合加速）。對話輸出新 token 時極光會泛起神經光浪。
3. **櫻花雨（Tokyo Sakura Rain 🌸）**
   - 3 張 16:9 滿滿粉白交錯的東京櫻花樹海（目黑川夜櫻、東京暮櫻海、新宿春晝櫻——切到白晝自動切換奶油粉白淺色磨砂玻璃與深色文字）。
   - 真實缺口花瓣 3D 翻滾飄落物理 ＋ 滑鼠微風捲動 ＋ **燒 Token 觸發斜向櫻吹雪**（可手動試吹 Neon 櫻吹雪／暖金落櫻／白雪櫻風／東京春風）。
4. **配色（Color）**：6 組預設玻璃色盤與三色微調器，自動依底色亮度切換深淺文字對比。
5. **圖片（Image）**：本機 PNG / JPG / WebP / AVIF（上限 12 MB），保存在本機 IndexedDB，不上傳雲端。
6. **清透（Clear）**：搭配 Windows 11 原生 DWM Acrylic / Clear 透明背景與事件驅動防黑屏修復，同時保持前景文字清晰。

所有子場景都會**即時連動整套介面色調**——切換場景時，工作室面板、頂部膠囊、帳號視窗、側欄與對話氣泡會跟著染上對應色系。

---

## 燒掉的 Token 變晶核 ＋ 即時額度 ＋ 多帳號切換

- **反重力 Token 晶核**：背景助手唯讀追蹤 `%USERPROFILE%\.gemini\antigravity\brain\<id>\.system_generated\logs\transcript.jsonl`（只傳數字與模型等級，不碰對話內容）。每消耗 40,000 總 tokens（`input + cache_read + output`，單輪有效回覆至少 1 顆）會從底部**往上浮**起對應晶核——Neon（電青紫 ⚡✨）、Hydrogen（熔金 🌟💛）、Flash（翠綠光梭 💨💚）——最多三架精靈加速搶食；單輪快取命中率 ≥ 50% 時中心會展開冰藍 **Cache Aegis 護盾環**。
- **底部對話框狀態列（5h / 週 雙額度 ＋ 帳號 ＋ Token ＋ 佈景）**：移到輸入框正下方並與左右切齊，徹底釋放上方標題列與雪線空間；唯讀讀取 Antigravity `cloudCodeService` 與 `UserStatus`，分開顯示 **Gemini / Claude 的 5h 與每週剩餘額度**。
- **拉桿式思考程度調節器**：直接嵌在輸入框底部模型按鈕旁邊，依模型自動切換檔位（Neon / Helium / Hydrogen 4 檔、Carbon / Opus / Sonnet 3 檔、Orchestrator 自動隱藏），支援拖曳、點刻度、滾輪與方向鍵；拉桿會依模型家族變色，切到 `XHigh` 時冒出星火。
- **Q 版哈基米娘桌面寵物**：在對話框上緣悠閒散步、追櫻花／Token，會依模式換裝備（極光雨撐透明傘、反重力漂浮加小推進器、櫻花雨抱大花朵、打字時趴邊托腮偷看）；讀取指令 `exit_code`（僅數值，不傳文字）做成功開心／失敗跌倒反應，並支援模型／思考氣場、90%+ 快取護盾結晶、低額度冒汗提醒與短句氣泡。點擊摸頭撒愛心、拖曳放回對話框。
- **GitHub Releases OTA 一鍵更新（SHA-256 驗證）**：從 **v8.9.0** 起，背景助手會在啟動與每 6 小時靜默檢查 `releases/latest/download/manifest.json`，有新版時 `佈景` 鈕會亮小紅點，點開即可一鍵下載、驗 SHA-256、備份並熱重啟更新（失敗自動還原，保留 `.runtime/`、個人設定與 DPAPI 帳號保險庫；另附「背景自動套用更新」開關，預設關閉）。*（v8.5 以前舊版需先手動更新一次裝上 OTA。）*
- **DPAPI 多帳號切換器**：獨立 CDP Isolated World 的 `👤 帳號` 面板，透過 Windows DPAPI（`CurrentUser`）加密保存本機 Windows 憑證管理員的 `gemini:antigravity-unified` 登入狀態於 `%LOCALAPPDATA%\Antigravity Glass\accounts\accounts.json`，支援一鍵備份、登入新帳號與安全切換重啟（失敗自動回滾）。

---

## 快速開始

### 環境需求
- Windows 11（Build 22621 以上支援原生 DWM Acrylic；舊版 Windows 10 自動切換視窗內模擬玻璃）
- 官方 **Antigravity Desktop**（`%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe`）
- **Node.js 22+**（零外部 npm 套件依賴）

### 1. 免重開直接試玩
直接用瀏覽器打開 [Preview-Studio.html](Preview-Studio.html) 即可體驗全部 5 種模式與物理玩具。

### 2. 一鍵無感自動啟動安裝（推薦・零黑窗）
1. **下載到固定資料夾**（使用期間請保留該資料夾，搬移或刪除前先解除安裝）：
   ```powershell
   git clone https://github.com/mabyes1/antigravity-glass-studio.git
   ```
   *（或在 GitHub 右上角點 **Code → Download ZIP** 下載解壓縮到固定位置。）*
2. 直接雙擊 **`Install-AutoStart.cmd`**，會自動完成三件事（免管理員權限、免額外裝 SDK）：
   - 用 Windows 內建 `csc.exe` 編譯原生 DWM 與零黑窗啟動器（`ThemeWindow.dll`、`NativeBackdropWatch.exe`、`GlassHostLauncher.exe`）。
   - 自動備份並幫開始功能表、工作列、桌面的 Antigravity 捷徑補上 `--remote-debugging-port=9233`。
   - 註冊目前帳戶的 Windows 登入排程 **`Antigravity Glass Studio`**（附 5 分鐘守護重啟機制），以後重開機或點原本的 Antigravity 圖示就會無感自動掛載。
3. 若安裝前 Antigravity 已經開著且未帶參數，先完整退出一次（含系統匣），之後從平常的開始功能表開啟即可。*（若先前在工作列釘過舊圖示，取消釘選後從開始功能表重釘一次即可連動。）*
4. 隨時想完整解除與還原：雙擊 **`Uninstall-AutoStart.cmd`**，會停止背景助手、移除排程並還原所有原始捷徑。

*（只想單次手動試用不設自啟，也可以直接點 **`Start-Antigravity-Glass.cmd`** 與 **`Stop-Glass.cmd`**。）*

---

## 測試與授權

```powershell
npm test
npm run build:preview
npm run build:native
npm run package:release -- "更新說明"
```

[MIT License](LICENSE) — © 2026 mabyes1。獨立社群作品，與 Google 無隸屬關係。
