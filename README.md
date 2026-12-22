# AERO Explorer v7 — 真實世界無人機模擬飛行 · 兩萬個以上景點 · 每個景點的五分鐘導覽

網站：https://kuonanhong.github.io/AERO_Explorer/ ・ 原始碼：https://github.com/kuonanhong/AERO_Explorer

## 飛行研究室 · Flight research lab

[地形探索](https://kuonanhong.github.io/AERO_Explorer/research/index.html?lab=explore&lang=zh) · [飛控晶片](https://kuonanhong.github.io/AERO_Explorer/research/index.html?lab=control&lang=zh) · [電池續航](https://kuonanhong.github.io/AERO_Explorer/research/index.html?lab=energy&lang=zh) · [English lab](https://kuonanhong.github.io/AERO_Explorer/research/index.html?lab=explore&lang=en)

在同一頁切換三個實驗。探索航線依照相機參數規劃，橫向誤差帶取自滾轉估測誤差，回放截止時間取自電池模型。切換中英文介面後仍可獨立選擇中文或英文口白。語音使用瀏覽器可用的合成語音，缺少語音時提供逐句字幕及雙語講稿。

1. [運算負載實驗](https://kuonanhong.github.io/AERO_Explorer/research/index.html?lab=control&hz=2000&work=100&chip=f405&lang=zh)固定每次 10 萬個時脈週期及每秒 2,000 次請求，觀察漏取樣率。換另一款晶片，再比較安定時間與均方根誤差。
2. [航測與低壓截止](https://kuonanhong.github.io/AERO_Explorer/research/index.html?lab=explore&pattern=grid&packKg=1.5&lang=zh)先固定對照組，再將電池改為 [0.4 kg](https://kuonanhong.github.io/AERO_Explorer/research/index.html?lab=explore&pattern=grid&packKg=0.4&lang=zh)。預設鋰離子情境的覆蓋率從 100% 降到約 65.5%。觀察負載電壓與剩餘電量的差異。
3. [交叉航線](https://kuonanhong.github.io/AERO_Explorer/research/index.html?lab=explore&pattern=cross&lang=zh)比較相同質量的三種電池組。155、205、340 Wh/kg 為假設值。原廠電芯比能量不直接代表整組電池性能。
4. 在地形或電池實驗執行 100 組蒙地卡羅情境，以固定種子抽樣風速、氣溫及酬載，觀察可用時間第 10、50、90 百分位數及達標組數。這是條件式敏感度分析，不能推算實機成功率。
5. 點選下方比較表中的條件可重新計算。對照組留在本機。分享連結帶有輸入參數，CSV 提供取樣資料或曝光清單，JSON 包含配置、時間序列、比較表與雙語講稿。資料來源及模型假設可在研究室下方展開。

Use the three tabs to explore survey coverage, processor load and battery endurance. Select a narration language independently of the interface. Speech uses the browser's available voices with timed captions as fallback. Pin a baseline and change one variable at a time. For an uncertainty study, run 100 reproducible weather and payload scenarios. The resulting fractions are conditional on assumed distributions. Export the run as CSV or JSON, or share the input settings with a link. The [low-voltage example](https://kuonanhong.github.io/AERO_Explorer/research/index.html?lab=explore&pattern=grid&packKg=0.4&lang=en) demonstrates why a mission can end before charge reaches 20%.

本研究室採虛構地形、單軸控制模型及等速平飛的能源估算。沒有執行飛控韌體或連接實機。請勿以結果作實機決策。

The terrain is synthetic. The roll model is single-axis and energy assumes steady level flight. No flight firmware or physical hardware is involved. The estimates are for education only.

Run the tests with `node --test research/*.test.mjs` from the repository root. Serve the repository root over HTTP to open `research/index.html`.

## FPV 飛行訓練場

[進入穿門競速](https://kuonanhong.github.io/AERO_Explorer/fpv/index.html?mode=race) · [基礎訓練](https://kuonanhong.github.io/AERO_Explorer/fpv/index.html?mode=training) · [教室連線說明](fpv/classroom.md)

依序通過亮起的門。完成一趟後，下一趟可以追著自己的最佳航跡練習。

- 用 ↑ ↓ 升降、← → 轉向、W / S 前後、A / D 側移。C 切換視角、M 切換輔助（競速時鎖定）、P 暫停。手機可用雙搖桿。相容的 USB 手把可在「操作設定」校正。
- 六項任務包含基礎訓練、自由飛行、穿門競速、無人機足球、模擬考核與救災演練。足球為單人對電腦。競速、自由飛行與救災可建立多人房間，跨裝置須啟動教室主機。
- 「成績與排行」提供本機歷程、航跡重播與匯出。兩站分開儲存，清除網站資料前請先匯出。理論教室支援錯題複習與自訂題庫。
- 場景、飛行反應、CAAC 風格科目與評分均為自製教學模擬。實際考試請查主管機關最新規定。雙眼分割畫面沒有頭戴裝置追蹤功能。
- 在專案根目錄執行 `node --test fpv/flight.test.mjs` 可驗證飛行與計分規則。執行 `node fpv/classroom.mjs` 可在本機啟動訓練場。兩者使用 Node.js 20 以上版本。

## v7 新增了什麼
- **導覽影片（每部 5 分鐘）**：每個景點的「景點故事」（鍵盤 **B**，或起始畫面的「▶ 導覽影片」）最上方列出導覽。
  按「播放」後，模擬器依腳本在**真實地形、衛星影像、OpenStreetMap 建物、當地太陽／月亮／季節／天氣**上自動運鏡（環繞、拉升揭示、飛越、俯視、推近、橫移…），
  搭配字幕、程式合成的配樂與可關閉的旁白（使用觀看者裝置的語音）。
  - **專題導覽**：10 個精選景點各 4 部，共 40 部，腳本逐句依查證來源撰寫（來源列在 `data/tours/<景點>.json` 的 `sources`）。
    1 蒜頭生態公園（四個題材：土地的深呼吸／時光的軌道／上帝的調色盤／尋光之蛙）2 太魯閣 3 日月潭 4 清水斷崖 5 龜山島 6 九份 7 合歡山 8 中正紀念堂 9 野柳 10 三仙台
  - **自動導覽**：其餘每個景點自動產生 3–6 部（總覽、地形與地理、歷史、人文、自然、周邊巡禮、飛行前簡報）。
    運鏡依該地真實地形計算；字幕取自該景點的維基百科條目（觀看者的語言，CC BY-SA，片尾標示）、Wikidata 簡介、景點目錄與現場計算的數據。
  - 播放列：播放／暫停（空白鍵）、上一／下一鏡頭（← →）、字幕 中／EN（C）、旁白（N）、配樂（M）、**錄影（R）**、離開（Esc）。網址 `#<景點>/tour/<導覽>` 可直接分享。
- **世界景點目錄 20,000+**：原有 2,777 個目的地之外，由 Wikidata（CC0）整理兩萬多個世界名勝古蹟與自然景觀，含 40 種語言的名稱；
  進站後背景載入，選單可搜尋、依類型篩選、依距離或知名度排序。每個景點都用同一套真實地形與影像合成，擬真程度相同。
- 畫面是即時合成的模擬畫面，不是實拍；片中與片尾都有標示。實際飛行前請用民航局「Drone Map」等官方管道查詢並遵守空域規定。

## 第一次使用（在這台電腦的終端機）
```bash
cd "<這個資料夾>"
bash make-v7.sh                      # 1. 下載世界景點資料與蒜頭空拍素材，建立 20,000+ 景點目錄（可中斷、可重跑）
./start.command                      # 2. 本機預覽（或 bash start.sh）
bash upload-aero-v7.sh --dry-run     # 3. 看看會上傳什麼；確認後： bash upload-aero-v7.sh
python3 studio/studio.py --list      # 4. 要把導覽錄成影片檔： python3 studio/studio.py
```
- `make-v7.sh` 只讀公開資料（Wikidata、觀光署開放資料、公開的 Google 雲端硬碟資料夾），不需帳號，也不會上傳任何東西。
  景點資料約 10–20 分鐘；空拍素材視檔案大小而定，存到 `無人機空拍題材/蒜頭素材ㄧ/`。只要景點資料：`bash make-v7.sh wikidata`。
- 沒有先建立目錄也能上傳，網站會顯示 2,777 個目的地與全部導覽；建立後再上傳一次即可。

## AERO Studio：把導覽錄成影片
`python3 studio/studio.py` 會在本機開一個 Chrome 視窗，逐部飛完導覽並錄影（畫面含片名、字幕、片尾與配樂），存到 `tours_out/`。
每部約 6–7 分鐘（先預載場景，再即時錄 5 分鐘），40 部約 4.5 小時；可中斷，重跑會跳過已完成的。錄影期間請保持連網、視窗不要最小化。
- `--only suantou`（只錄某景點）、`--tour t1`、`--langs zh-Hant,en`（另錄英文字幕版）、`--size 1920x1080 --mbps 8`、`--list`。
- 錄好的影片會出現在本機網站該景點的「景點故事」裡（「影片」按鈕）；用同學實拍素材剪的版本以「實拍版」按鈕並列（清單在 `data/tours/media-local.json`，鍵名 `real`）。要放到公開網站：把影片上傳到 YouTube 或其他空間後，
  在 `data/tours/media.json` 的 `items` 寫入 `"<景點id>/<導覽id>": {"zh-Hant": "<YouTube 影片 id 或影片網址>"}` 再上傳網站。
  GitHub Pages 單檔上限 100 MB、整站建議 1 GB 以內，40 部 5 分鐘影片不適合直接放進同一個儲存庫。
- 公開分享的影片只含字幕與程式合成的配樂，不含系統語音。

## 資料與授權
影像 © Esri, Maxar, Earthstar Geographics（World Imagery）・地形 AWS Terrain Tiles（Mapzen/Tilezen）・建物與道路 © OpenStreetMap 貢獻者／OpenFreeMap・
天氣 Open-Meteo・景點名稱與簡介 Wikidata（CC0）・條目文字 維基百科（CC BY-SA）・照片 Wikimedia Commons（各檔授權）・台灣景點 交通部觀光署開放資料。
網站不含任何 API 金鑰；AI 導師的雲端金鑰只存在各使用者自己的瀏覽器。內容為民用、教育用途。

## 檔案
`index.html`、`app/aero-v7.js`（主程式）、`data/places.json`（2,777）、`data/catx/`（世界目錄，由 `studio/build_catalogue.py` 產生）、
`data/tours/`（專題導覽腳本與影片清單）、`i18n/`（40 種語言；v7 新增的導覽文字目前有繁中、簡中、英文，其他語言暫以英文顯示）、
`studio/`（`aero_fetch.py` 下載資料、`build_catalogue.py` 建目錄、`studio.py` 錄影）、`upload-aero-v7.sh`（上傳）、`standalone/`（v6 單檔離線版，未含 v7 功能）。

---
**English summary.** v7 adds five-minute guided aerial tours flown live over the real scene for every destination (40 researched films at 10 featured
places in Taiwan, automatic tours everywhere else), a world catalogue of 20,000+ sights built from Wikidata, an in-browser recorder and a batch
recorder (`studio/studio.py`). Run `bash make-v7.sh`, preview with `./start.command`, publish with `bash upload-aero-v7.sh`.
