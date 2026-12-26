# 驗收證據索引

交付包 `quality-20261219-046370e` 以本機獨立資料夾保留。下列路徑以該資料夾為準，唔包含任何真實玩家存檔、憑證或原機瀏覽器 profile。

| 編號 | 位置 | 內容及限制 |
|---|---|---|
| B | `baseline/play.mp4`、`play.json`、`01-menu.jpg` 至 `22-next.jpg` | 真時間、隨機抽籤、952×586 觸控 Chrome、混音由 Web Audio 輸出擷取，非喇叭錄音。影片 25 FPS 唔作幀率數據 |
| B-save | `baseline/play-session.json`、`postgame.json` | 隔離測試局，結算 50 → 145，重播前後存檔一致 |
| C | `baseline/scenes/index.json` 同各 JPG | 固定 RNG 142、馬號 04。duo 952×586、cover 382×580、inner 669×867、phone 390×844、compact 594×368、desktop 1376×842。valley 好地、bay 濕地。定時截圖，展示狀態，唔代表幀率 |
| F | `baseline/fields.json` | 固定序列 4120193，2,400 場，驗證選鏡、勝率與路程關係，並非玩家行為數據 |
| F1 | `baseline/perf-1.json` 及相同名稱嘅 `.metrics.json` | 一局獨立實時瀏覽器量度，保留逐幀及長任務，詳見技術規格 |
| Q | `baseline/qa/` | unit.log、smoke.log 及 duo.log；強制關閉第二頁 WebGL 用以測備援 |
| S | `baseline/commit.txt` 及 `source-046370e.tar.gz` | 原版完整 Git tracked 源碼，依賴由 lockfile 還原 |

同角度比較用同名檔及 index 記錄。實機操作、授權法律意見、玩家接受程度、外部發布唔能夠由本機測試推論。

## Round 1　地圖

- `baseline/bend.mp4`、`round1/bend.mp4` 同場 04，由跑過 278 米到 780 米。兩邊同一時鐘起點實速順播，影片編碼各自開始，逐幀時間以截圖索引為準。
- `round1/scenes/` 對照 C 同名圖片，`round1/matched.json` 核對 32 組時間、走位、焦點、視窗及鏡頭。
- `round1/before-orientation.log`、`direction.log`、`radar-test.json` 及原版與更新版各自嘅 `radar-390.jpg`、`radar-880.jpg`。刻意令 WebGL 建立失敗，單獨記錄預期警告。
- `baseline/investigate-cpu.json` 用獨立 CPU 錄製定位首個廣角長任務，唔列入幀率比較。

## Round 2　衝線

- `baseline/finish.mp4` 對照 `round2/final/finish.mp4`，同一局、04、導播。註明兩邊鏡頭係今輪要改嘅變量。原版 `scenes` 同名 wire 截圖對照 `round2/final/scenes`，另附 photo-in、photo、photo-out 三個過線時刻。
- `round2/before.log`、`near-red.log`、`verified/lens.log`、`fields.json` 同 `final/{unit,dual}.log`。初次 smoke、WebKit 及雙 3D 分開。最終柱位修正後已重測雙 3D，整合版再覆蓋全部模式。
- `round2/pilot`、`high`、`outside` 及 `obstruction` 只作機位取捨同已修正問題嘅實拍證據，唔係最終版本。

### Round 3

- `round3/before.log`、`strategy.log`、`verify.log`、`tests.log`、`duo.log` 為邏輯、整合及跨尺寸驗證。可喺 build 啟動後執行 `npm run smoke:meeting`，設 `TURFLINE_ENGINE=webkit` 驗證 WebKit，設 `TURFLINE_SKIP_CLOSER=1` 重現尾場未派馬。
- `baseline/scenes/` 對 `round3/scenes/` 同名六張 paddock，同一局、同一 04 號。中途排版問題見 `round3/pilot/compact-valley-paddock.jpg`。
- `round3/meeting.mp4` 為實際網頁操作錄影，測試時鐘跳去途中及過線，無音軌。原始名次、餘額及操作截圖喺 `meeting-chrome/`、`meeting-webkit/`。另見 `round3-skip-before/failure.jpg` 及 `skip-after/R6-skip.jpg`，兩次賽果獨立抽籤，僅比較有冇日結。

### Round 4

- `round4/{before,after}/air.mp4` 為 Chrome 自動導播同局同段實速原聲。以 `air.json` 對照播放時間、`air-settled.json` 對照落注、計時及派彩，`loudness.log` 量度編碼後音軌。第一個混音試驗 `mix1/` 無採用。
- `round4/{before,after}/wire/` 有同名 36 張對照及附加邊界狀態，`vision1/wire/cover-auto-judgement.jpg` 係被擋嘅舊定格，`after/wire/cover-auto-judgement.jpg` 為修正。以 `*-call-50.jpg` 睇即時形勢。靜幀由測試時鐘指定實際賽事進度。
- `round4/after/soundcheck*.json`、`round4/r4*.log` 及 `round4/audio/` 分別為排程／缺檔回退、整合驗證、音源同剪輯紀錄。公開授權見 [實錄來源](../public/licenses/track-audio.txt)。

- `round4/review-red.log` → `review-green.log`、`r4-review.log` 和 `review/soundcheck{,-wk}.json` 對應獨立覆核指出嘅漏聲及聲像問題。覆核前 `after` 缺檔樣本無歡呼，覆核後 JSON `reserve` 為合成歡呼次數。

### Round 5

- `round5/{before,after}/slips/` 同名 56 對實拍及 `index.json`。例如 `cover-bend.jpg`、`compact-straight.jpg`、`thin-duel.jpg`、`cover-repeat.jpg`、`phone-result.jpg`。重買對話框開啟後只驗證框內選項。
- `round5/{all,large-fixed}/taps/index.json` 為實際點按座標、馬號、尺寸、命中、回到注單證據。2× 及大按鈕失敗畫面見 `taps-pilot/taps/compact-straight-2.jpg`、`large/taps/thin-duel-1.jpg`。
- `round5/review-{chrome,web}/` 同注、過期、撤回、雙駒、交鋒、賽果。可重跑 `npm run smoke:tickets` 同 `TURFLINE_ENGINE=webkit npm run smoke:tickets`。首次檢查喺鏡頭更新前讀取對手，圖上已畫出 06，改等畫面標記對應同一幀再驗。另見 `green.log`、`r5-final.log` 及 `r5first.log`。

### Round 5b–c

- `round5b/{before,after}/front/`。相同 05 號長焦。用 `cover-wire-passed.jpg` 對照 52 米，`after` 係有按「睇爭先」嘅結果。另有 home、take、return、switch、photo、end。入口相差約 6 米，唔用嚟做同幀比較。`front-red.log` 原版直播列不可撳。首測全屏將隱藏嘅聲音總掣當成可見掣，已改量全屏實際音樂掣重跑。
- `round5c/{before,after}/fullscreen/` 同名 54 對真實全屏。以 `cover-auto-straight.jpg`、`cover-auto-duel.jpg`、`compact-auto-wire.jpg` 最容易睇差異。`index.json` 嘅 pct 係垂直空間比率，唔代表像素面積或性能。附原本覆蓋問題 `pilot/` 同修訂版 `next/`。

### Round 5d

- `round5d/{before,after,webkit}/handback/` 有指定 05 號長焦、手動走位圖及強制無 WebGL，分別喺 110 米及第一匹已到而最後一匹未到嘅畫面。first-over → return 係實際點按。強制造成嘅 WebGL context 錯誤已記入 deliberateContextFailures。
- `round5d/r5d-info.log` 第一幀曾經 x = −18，`round5d/final/tickets-{c,wk}/` 同 `r5d-fixed.log` 為固定熱區後重跑結果，對應 `scripts/tickets.mjs`。
- `round5d/{check,webcheck}/fullscreen/index.json` 同名截圖。分別係 Chrome、WebKit，另有 `r5d-webkit-hud.log`。

### Round 6

- `round6/{before,after,before-wide,after-wide}/programs.json`。同一個實際入場流程，觀察目標 WebGL 程式編譯，首切附近 ±350 ms。after 診斷檔只錄首次切鏡，無列入整場數據。`before/current.metrics.json`、`after/warm.metrics.json` 單獨比對著色準備前後嘅 72 秒實跑。
- `round6/{before,probe,probe2,connect}/init-time.json`。連續新開瀏覽器，開聲、取樣率同輸出接通試驗。採用瀏覽器原取樣率，只有喺支援嘅介面才非同步連接預設輸出，唔查詢其他聆聽裝置。行為參考 [Chrome Web Audio 文件](https://developer.chrome.com/blog/audiocontext-setsinkid/)。
- `round6/cancel-red/activation.json` 原生輸出仍然 running 嘅失敗例。修正後 `round6/settle-output/activation.json` 交替取消／喚醒，`round6/ready/activation{,-wk}.json` 正常、切換、拒絕及無支援等情況。WebKit 無提供同種裝置切換 API 嘅測試，只按可用正常途徑測兩項。另見 `round6/connect/soundcheck{,-wk}.json` 雙引擎賽事實測。
- `round6/run/{original,candidate}/run-{1,2,3}.json` 同名 `.metrics.json` 為完整賽事。各次相同輸出尺寸、種子、抽籤、賠率、履歷隔離。順序舊新、新舊、舊新。程式比較在 `run/compare.json`，計算及界線見技術規格。

### Round 7a

- `round7/before/views/index.json` 同名實拍 83 張，`pilot/views/` 日、夜、濕地 18 張。前後 `{before,pilot}/stride/01.jpg` 至 `20.jpg` 原始全屏，同時間同資料，09 為 948.010 米。每邊 `hock.jpg` 只係原幀局部排列。
- `round7/{before,pilot}/trackside.mp4` 及 `trackside-settled.json`，真速度同局兩條影片，逐幀時間有少量錄影偏差。精準比較用上述定時畫面。幾何投影以 `hocks.json` 嘅 widths 欄位同 `measure.json` 按脛骨方向量度，唔採用跨多段重疊幾何嘅 slices。另見 `hock-red.log`、`hock-green.log`、`r7a-tests.log` 同 `stride-pilot.log`。

### Round 7a2

- 前膝比較 `round7/{pilot,legs}/stride/05.jpg` 同 01–20 定時畫面，分別對應後腳修訂版同四肢修訂版。較早試驗 `knee/` 解決收窄，但外輪廓仍有尖角。正式版 `legs/` 有 `fore.json`、`measure.json`、`stride-check.log`、`tests.log` 同 `trackside.mp4`。舊版失敗項見 `round7/red-knee.txt`。

### Round 7b

- `round7/{legs,terrace}/grandstand.mp4` 係 04 號雙駒跟拍，`terrace.mp4` 係自動導播同直播判決。兩組都用原速 1× 開聲播放至正式名次後，錄影幀距各自有少量偏差。固定時間嘅判決見 `before/views/duo-day-decision.jpg` 同 `lensnative/views/duo-day-decision.jpg`。
- `round7/{nativetest,nativetest-wk}/proof/index.json` 有兩引擎橫直屏實際畫布、馬鼻附近 14×14、柱身中段同前景逐像素核對。每個寬度都有同一次畫面上 GPU 柔焦前後無損圖及整個遊戲畫面。`lensphoto2/` 係被否決嘅低解像度測試，唔屬交付。`lensnative/proof` 初測曾將直屏柱頂對上 310 px 背景誤計入柱身，後以柱身範圍重測。

### Round 7c

- `round7/{terrace,fitted}/saddle.mp4` 同一個 04 號近鏡，餘 255 米至結算後 6.5 秒，1× 有聲。精準位置用 `before/views/` 與 `fitted/views/` 嘅同名 02／04（bay、saddle），涵蓋日場、黃昏、濕地及夜場。另有 01、03、05、06、雙駒及長焦。`fitted/girth.json` 係馬腹、兩側、靴底共 97 個姿勢嘅採樣，`gearfit.log` 最頭兩行係範圍。測試見 `gear-red.log`、`fitted/gearpass.log`，騎師鏡頭同影片見 `fitted/gearfilm.log`。

- R7 整合畫幅　`round7/{before,after}/views/index.json` 及兩邊各 83 張實機瀏覽器截圖。046370e 後嘅 R6 對 47b7ee1，83 組 cards 完全一致（檔名、畫幅、鏡頭、賽時、馬位、次序及畫面狀態），兩邊 errors 都係空。

- R7 整合重測　`round7/run/{compare.md,compare.json,after-line.md,after-line.json,series.log}`。同層 original 及 candidate 各 3 份 run-N.json 同 run-N.metrics.json。原版 046370e、新版 47b7ee1。主體計算由開跑至結算。賽後六秒原始回調、提交間隔同有意停畫所佔區間分列。

- R8a　`round8/{before,mix}/air.mp4`、`air-settled.json`、`air.json`。種子 142、952×586、全螢幕 1×。mix 記錄音訊節點 call key、時間、字幕及延遲，`round8/speed/twice.mp4` 係同場 2× 尾段。實錄取遊戲 Web Audio 混音，唔代表揚聲器或耳機實測。
- 聲音及介面　`round8/booth/{selected.wav,feed-red.log}`、`round8/checks/booth{,-wk}.json`、`round8/original/fullscreen`、`round8/broadcast-{0,1}/fullscreen`。0 代表 Chrome，1 代表 WebKit。原本未加總音量、四位數錯位、改後同畫幅分別見 original、bars-0、broadcast-0 裡面嘅 cover-auto-initial 或 cover-auto-duel。

- R8a 覆核修正　`round8/fix/speech-red.log`、`round8/fix/{chrome,webkit}/narration.json` 同層 retry / restored 截圖。真實遊戲以受控粵語接口記錄最後 50 米兩個位置，另攔截首次 MP3 請求做失敗重試，第二次由實際 build 播放。

- R8b　`round8b/{before,after}/air.mp4` 同 `air.json`，同場 920 米起 22.49 秒連續聲畫。`round8b/{after,after-wk}/recap.json` 及同層 `compact-142-1-full-auto-player-now-{pass,judgement,recap,replay,freeze,exit}.jpg`，分別為 Chrome 同 WebKit。
- R9　`round9/{before,final}/gates/compact-valley-1200-4-auto-200.jpg`、`gate.mp4`。同一途程、同一檔位、同一時刻，倒數至開閘後 4.5 秒。另有 `round9/{final,final-wk}/{gates.json,choice.json,choice/}` 及 `manual0/gates`。按鍵切換 01、06、04，逐次記錄選馬、視角同倒數位置。
- R9 幾何及天空　`round9/final/gate-fit.json`、`round9/{gate-red,gate-aerial-red,manual-framing-red,gate-final-accept,gate-fit-final,gate-choice,r9-integrated}.log`、`round9/horizon.json`、`round9/{horizon0,horizon1}/{bright,silver,wet,dusk,night}/gates`。亮度比較係處理天空嗰次嘅中間版本，唔代表閘門面層嘅最終樣貌。

- R9a　`preview/{before,after}/{gate-and-pull-up,live-broadcast}.mp4` 同 `preview/media.json` 記錄片長、碼率相關資料、解碼、大小及 SHA-256。`preview/after/studio.json` 保留整場場景時間，`preview/rider1/` 保留出閘及收步取材。`preview/web/media-{chrome,webkit}.json` 同截圖記錄 Range、起播及跳播。
- 整合測試　`final/logs/` 內嘅 unit、sound、hud、wire、smoke、meeting-tickets 及 build 紀錄。`final/checks/` 內有解碼、靜音、跳播及失敗後備紀錄。`final/hud-{0,1}/fullscreen/index.json` 及 `round8b/{after,after-wk}/wire/index.json` 有畫面座標、命中狀態及不同機位。

- R9 公開版　`release/r9/{receipt,bytes}.json` 同 `release/r9/live/gates.json`，包括部署時間、27 個檔案摘要同兩個視窗嘅開閘截圖。
- R10　`round10/{before,before-wk,final,final-wk}/dock.json` 及同層 `compact-142-standard.jpg`、`small-1-large.jpg`、`cover-142-standard.jpg`。首次回歸見 `round10/replay-red.log`、`round10/replay-pilot/cover-142-standard-unexpected.jpg`，修正版見 `round10/final/cover-142-standard-playing.jpg`。兩引擎決勝流程見 `round10/{decisions,decisions-wk}/recap.json`。測試紀錄喺 `round10/`，99 個場景定時資料見 `final/scenes/index.json`。

- R10 覆核　`round10/access/{final,final-wk}/ends.json`、同層賽季尾場截圖及 `r10-access.log`。`final/{play,air,twice}.mp4`、`announcer-ab.json`、`mix-loudness.txt` 係實玩同混音。`final/scene-pairs.json`、`final/run/{compare,after-line}.json` 同兩組逐幀樣本保留全部對照。讀屏標籤調整前後入口 JS 摘要喺 `round10/access/`。

- R11　`round11/first-screen-red.json`、`round10/access/{final,final-wk}/` 同 `round11/{final,final-wk}/modes.json`，每邊 16 組，其中 14 組有票。詳情再對照 `round11/stories/lose-detail.jpg`、`round11/detail/stories/invalid-detail.jpg`、`round11/outcomes/{stories,stories-wk}/stories.json` 同 `round11/{outcomes,outcomes-wk}/modes.json`。最後兩組專驗好友對戰詳情。捲動回歸及修正見 `round11/scroll-red.log`、`scroll-smoke-red.log`、`r11-last.log` 同 `r11-outcomes.log`。
- A7.1　`final/gpu.json`、`final/gpu.md` 同 `final/{diag60,diagnative}/{original,candidate}/run-1.json`，列表保留全場回調、組別、GPU 抽樣、動態機位、遺漏與原始影格時間戳。

- R10 公開版　`release/r10/{receipt,bytes}.json`、`live/gates.json`、`dock/dock.json`、`dock-wk/dock.json` 保留實際應用程式同媒體比對、10 個起步畫面、三款賽果畫面同各自重播後狀態。
- R11　`round11/scene-pairs.json` 同 `round11/scenes/index.json` 係 R11 主程式 99 組配對。A7.1 `round11/{streams,gpu}.{json,md}` 記錄同一畫布同時量兩條串流，原始序列喺 `round11/{shared,reversed}/{original,candidate}/`。
- R11a　`round11/feedback/{before,before-wk,final,final-wk}/stories.json`、`round11/guide/{before,final}/help-{chrome,webkit}.json` 分別核對無效連結、模擬複製同聲音指引。新舊出閘影片 `preview/{before,after}/parade-and-gallop.mp4`，新片來源時間 `preview/after/paddock.json`，影片大小、指紋同音量 `preview/media.json`，本機播放、Range 同跳轉 `round11/on-demand/media-{chrome,webkit}.json`。

- R11 正式版本　`release/r11/{receipt,bytes}.json`、`play/play.mp4`、`live/gates.json`、`live-wk/gates.json`、`r11-public*.log`。效能見 `round11/{run,phone}/compare.md` 同 `round11/compositor/trace.md`，保留所有逐幀資料同有擷取、無擷取嘅分別。
- R12 A19／A19.1　`round11/{studio,card}/` 同 `round12/{verified-studio,verified-card}/`，兩邊同名嘅 `chrome-compact-full.jpg` 同 `chrome-phone-card.jpg`。切成空閘再還原嘅逐像素核對見 `round12/verified-studio/visibility.json`，第一版重入問題見 `round12/card-reentry/`，正式相片 `round12/card-final/gate.jpg`。
- R12 A20　`round11/opening-matched/` 對 `round12/confirmed/`，兩邊同名嘅 `chrome-compact-valley-1200-4-full-3d-standard-open.jpg` 同 `launch-{chrome,webkit}.json`，核對閘位、馬匹同操作時間。雨夜窄屏見 `round12/{width-check,wet-final}/`。機械聲見 `round12/sound/{before,final}/opening.mp4` 及旁邊嘅 `mix-{chrome,webkit}.json`，只開音效，保留切換同靜音段落。
- R12 回歸　`round12/fit/gate-fit.json`、`round12/{venues,venues-wk}/{gates,choice}.json`、`round12/scene-pairs.json` 同 `round12/scenes/index.json`。測試報告見 `round12/r12-verified.log`、`r12-verified-card.log`、`r12-studio-check.log` 同 `r12-replay-confirmed.log`。

- R12 本機量度　`round12/run/{compare,after-line}.{md,json}` 同 `round12/run/{original,candidate}/run-*.json`。第三場擷取回調低位及刻意定格無刪除。

- 全場重播聲音覆測　`round12/sound/full/{mix-chrome.json,mix-webkit.json,full.mp4}`，`round12/r12-full-sound.log`。以 −3 秒自然開播，至首次開閘約 6 秒，之後保留手動跨過 0 秒、暫停、慢放、原速、靜音、退出。

- R13 改前　`round13/PLAN.md`、`round13/before/map-start-{chrome,webkit}.json`，同層各 50 張實際 2D 遊戲畫面。例子 `webkit-compact-valley-1200-fallback-replay--500.jpg` 同 `chrome-small-valley-1200-live-900.jpg`。

- R12 發佈　`release/r12/{receipt,bytes}.json`、`source-1cd5063.tar.gz`、`retry-503/`、`{live,live-wk}/gates.json`、`study/venue-*.json`、`card/card-*.json`、`opening/launch-*.json` 同 `{sound,full}/mix-*.json`。
- R13 檔位同過渡　`round13/{before,panel-before,controls,panel-controls}/map-start-*.json`，每組附原圖。第一輪後備提示、觸控失敗見 `panel-before/`、`verified/chrome-phone-valley-1200-live-issue.jpg` 同當次 JSON。中途 `bootstrap/` 係兩個測試早於預覽伺服器開始聆聽，重新確認服務再跑。
- 連續時鐘　`round13/{motion-before,motion-before-duo,motion2,motion-final}/motion-*.json`。每 40 ms 嘅六駒馬號位置。另用既有畫面量度嘅遮擋範圍做 72 場 20 種組合補充計算，見 `round13/sweep/sweep.json`。後者並非瀏覽器渲染或效能證據。
- 全場重播　`round13/{full-before,full-pilot,full-final,field}/launch-*.json`，保留控制列初稿倒退嘅真實尺寸。片段命中區見 `round13/{selector-before,selector}/selector-*.json`。`selector-escape` 係測試先按 Esc 離開咗重播，再等已收起嘅選單，另用直接切換焦點方式完成驗證。
- 3D 閘架及原有畫面　`round13/fit-final/gate-fit.json`、`round13/{venues,venues-wk}/{gates,choice}.json`、`round13/scene-pairs.json` 同 `round13/scenes/index.json`。

- R13 對照總表　`round13/paired.{md,json}`。原生方向鍵測試 `round13/keys/keys.json`。Page Up 同 Page Down 改前 `round13/paging-red/paging.json`，改後 `round13/paging/paging.json`。完整開閘片段矩陣 `round13/launch/launch-*.json`。十款加大模式 `round13/foldable/map-start-*.json`。
- 可重測工具　證據目錄 `tools/qa-{gate-radar,gate-motion,gate-sweep,full-view,launch,replay-keys,keyboard-scope,selector-paging}.mjs` 及 `tools/qa-results-13.py`。一般自動測試中新增檔位、門扇、2D 標記、片段選單命中區、鍵盤換片段、全場重播同壓線切換檢查。

- R13 正式測試　`round13/r13-tests.log`、`round13/release-tests/`、`round13/r13-paging.log`。實際無 WebGL 後備會出現預期嘅 WebGL 建立失敗訊息，同頁要繼續完成實際遊戲及結算。

- R13b 公開實玩觸發嘅案例　`release/r12/play/{play.mp4,play-session.json,08-gate.jpg}`。107.12 秒錄影係 R12 公開版。使用呢一場嘅資料固定 04 號機位同正賽時刻，並非用另一場代替改前。
- R13b 兩個引擎嘅分欄測試　`round13b/{before,before-wk,after,after-wk}/gates.json`，同目錄 `gates/` 係實際截圖。`round13b/frames.md` 逐一連結 128 組配對，另見 `frames.json` 嘅投影數值及 `tools/qa-{liveframe,panel-pairs}.mjs`。舊鏡頭取自 `1cd5063`，與 `e68d067` 取景算法相同。
- R13b 測試紀錄　`round13b/lens-{red,green}.log`、`round13b/r13b-regress.log`、`round13b/release-tests/`。中途停止嘅測試保留喺 `round13b/interrupted/`，只採納重跑後完整結果。

- R13c　開閘播放及轉向見 `round13b/film-check.json`、`round13b/rotation/resize-{chrome,webkit}.json` 同旁邊逐次畫幅實圖。
- R13c　實時整場指標見 `round13/{run,phone,radar-run}/compare.md`、`round13/compositor/trace.md`、`round13/conditions.jsonl`。3D 擷取、合成、強制 2D 分開保留。

- R14a　`round14/{grid-red,grid-green,route-red,route-green}.log`、`round14/{strategy-pilot,strategy,collection}/results.json`，規則同固定賽程策略試算。每組用同一批最多五場嘅計劃，所有揀馬判準只讀當刻及以前嘅資料。
- R14a　`round14/{pilot,compact,compact2,large,book,book-fit}/` 包括實圖、按鈕中心命中紀錄及原有失敗樣本。`round14/tabs-pilot/grid-{chrome,webkit}/grid.json` 記錄兩頁交易。正式測試新增 `scripts/grid.mjs`。

- R14b　`round14/frames/{chrome-390x844,webkit-594x368}.json`、`round14/frames/{before,after}/` 對應操作時刻及實際賽事。完整兩場試玩見 `round14/play/play.mp4`，操作及結果見同名 JSON。
- R14b　`round14/r14-guard-red.log`、`round14/follow-green/`、`round14/label-test/`、`round14/r14-final-regress.log`（尾項曾逾時）同 `round14/guard-verified{,-repeat}/`、`round14/r14-verified.log`。讀屏標籤只驗證實際 DOM 名稱，無測試合成語音。

- R14c　`round14/selected-lens/`、`round14/{run,interaction}/compare.md`，另有 `release/r14/{actions,receipt,bytes}.json`、`release/r14/play/play.mp4`、`release/r14/interrupted/first-recap/` 同複驗嘅 `release/r14/decisions/`。
- R15　`round15/{modelled,observed}/{study,decisions}.json` 逐局試算同正式規則。`round15/comparison.md` 連返同場實圖、勝負、餘額同構圖，`round15/comparison.json` 包含配對及控件檢查。
- R15　`round15/{before,verified,standard,lens-before,lens-verified}/` 包含六組反攻、四組普通護盾同兩個引擎嘅選鏡。`round15/pilot/` 保留窄屏問題，`round15/r15-clarity-red.log` 記錄按掣前只講守邊格，`round15/verified/webkit-568x320-large-142/02-decision.jpg` 係修改後實圖。
- R15　`round15/play/play.mp4` 由主選單到下一局，有原聲。片中係加強兩格提示前嘅操作，最新介面見 `round15/verified/`。

## R16　叫陣

本輪獨立驗收包 `tactics-20261220-06789d1`，保留舊版本同新資料，唔覆寫歷史指紋。基準實錄 `baseline/play/play.mp4`，對照選線 `04-attack.jpg`、空檔 `09-claim.jpg`、反攻 `13-counter.jpg`、賽後 `19-recap.jpg`、第二場 `25-report-r2.jpg`。每個場次用獨立測試存檔。

- A25.1　包內 `baseline/modelled/` 同 `verified/observed/` 留有 7 種策略 × 1,200 組完整棋局。`verified/legacy/` 同原來 1.55.0 相同，逐局資料比對記錄見 `checkpoints/official.log`。首次紅燈 `baseline/call-red.log`。
- A25.2、A25.5　`verified/migration/` 係真正舊網頁同新網頁同源交接，`verified/grid-chrome/`、`verified/grid-webkit/` 另測試資料版本 11、12、13。`red/duplicate-claim.log` 與 `verified/audio/` 對照撤回提示音。只驗證 Web Audio 輸出連線、音高、時序同靜音。
- A25.3、A25.6　固定賽時 `baseline/screens/` 與 `verified/screens/` 同名資料夾比較。02-offer 係原機位，06-preview 係揀格後暫借嘅雙駒鏡頭，16-recap 係相同賽果不同選擇。`verified/large/` 加大觸控，`verified/checks.json` 有各組 9 點命中及控件尺寸。首次阻塞見 `review/small-targets/` 同 `red/touch/`，獨立評審摘要見 `review/sol-*.md`。
- A25.4　`verified/film/play.mp4` 係固定賽程、實速操作、原聲。首場 1×，之後兩場手動撳 2×。`verified/modes/` 另有刻意佈置嘅即勝、即敗、無盾及無需再守嘅賽局。測試賬戶只存虛擬代幣。`verified/all-regress.log` 包含雙 3D 及刻意停用其中一邊 WebGL 嘅後備流程。
- A7　`perf/run/compare.md` 固定反攻三對同場實速，每場各有原始 JSON 及 metrics。賽後六秒見 `perf/run/after-line.md`。另有 `perf/call/` 同 `perf/discovery/trace.md`，包括無串流及同時擷取與合成追蹤，原始 trace 位於 `perf/discovery/raw/`。用 `tools/qa-reproduce-156.zsh` 嘅 --restore、--play、--pace 選項，從封存重建之後分開做回歸同計時。
- `perf/call/hitches.json` 保留三次叫陣同兩次追蹤嘅點擊、WebGL、rAF、擷取同合成。原始超標保留喺 `perf/validation.json` 同 `perf/last-check.log`。發佈資料用 `release/receipt.json`、`release/bytes.json`、`release/checked.json` 同 `FINAL_REPORT.md` 核實。

## R17　壓線快門

獨立驗收包 `shutter-20261220-a09f88c`。原版封存 `baseline/source-a09f88c.tar.gz`，實玩 `baseline/play.json` 同 `baseline/judgement.mp4`。四組同場舊畫面見 `baseline/chrome-390`、`chrome-320`、`webkit-568`、`webkit-952`。A26 逐項附實測紀錄。

- A26.1、A26.3　`baseline/red.log`、`red/link.log`、`verified/verifiedregress.log`、`verified/shutter-chrome/shutter.json` 同 WebKit 對照。固定試拍、三鏡紀錄及戰報練習分開。禁止讀取、拒絕寫入同音訊裝置不可用實玩見 `verified/private/check.json`。
- A26.2、A26.5　`verified/captures/chrome-390/05-ideal.jpg` 同 `baseline/chrome-390/04-judged.jpg` 同案例 12345，目標 05 過線，舊版逐格、新版取正確壓線。另有 `verified/judgement/` 複驗舊模式。圖輯、影片同原聲見 `index.html`、`verified/film/play.mp4`。14 組尺寸及狀態、42 次馬鼻準線位置、按區九點、縮放、靜音、刻意無 WebGL、實際 context loss 回退見 `verified/edges/`。九格戰報見 `verified/checks.json`。
- A26.6、A26.7　同一 3D 三鏡時序喺 `first/pace/` 同 `verified/pace/`。啟動診斷見 `diagnose/before/` 同 `diagnose/after/`。初次漏按及修正後模型延時見 `red/loading/` 跟 `verified/loading/`。鍵盤反例見 `red/keyboard.log`。
- A26.4　獨立審核見 `review/sol-*.md`。發佈後用 `release/receipt.json` 核實對應提交，`release/bytes.json` 同 `release/checked.json` 驗證實際公開資產、遊戲錄影與原聲。還原步驟見 `REPRODUCE.md`。

## R18　追風三關與貼地追拍 · A27 · 1.58.0

驗收封存 horizon-20261224-954c998。baseline/chrome1200、baseline/wk390 原版 26 張真遊戲畫面同 report.json。截圖操作由 qa-view.mjs 記錄，未用時間鎖定畫面推斷效能。

- baseline/field、verified/field　種子 142，04 號，黃昏，Chrome 1100 × 640 及 WebKit 390 × 844。track 同場對照，pursuit 新角度另列。baseline/film 為 1× 賽局錄影。
- verified/initial-pairs.json、verified/second-pairs.json　同一批 1,000 種子比較。verified/lens1.json、verified/lens2.json　斜切取樣。verified/logs　自動回歸。candidate　最後配對規則嘅短局。review/sol.md　唯讀覆核範圍。
- race-pace、release　分別收錄同場計時同部署後核對，完整性以該次 FINAL_REPORT.md 為準。敏感路徑及大型媒體不入庫。

- A27d　pursuit-pace、pursuit-warm、pursuit-prepaint 及兩份 check.json 係原版短局、只編譯同完整合成。diagnostic 用另一種取樣方式分開比較兩版，原有數據同未通過門檻保留。review/a59c47b 收錄首輪失敗收據。
- A27e　review/focus 底下前後重播原圖及讀回值，verified/edges 驗證重試、失去上下文及重播；verified/conditions 兩場地日昏夜導播。patch 係預畫修正後測試。
- A27f　review/5d82436/controller.log 慢速點按記錄，patch/stepped 係控制時間軟件實測，timing 底下 Chrome 同 WebKit 係正常實時計時。同一個遊戲建置，測試及文件改動不寫入遊戲。

## R19 · A28　證據索引

驗收包 duels-20261224-0a6dc1f。baseline/source-0a6dc1f.tar.gz 可還原原始碼，baseline/film/play.mp4、leg-2-slow.jpg 及 summary.jpg 為原版實玩，baseline/wk/ 為手機模擬，baseline/pace/ 三次獨立計時另存。

- A28a　verified/rules/sample.json 記錄 500 張卡逐關抽樣，candidate/unit.log 為最終規則及投影測試。時間單位為賽事秒。
- A28b、A28g　baseline/equal/、candidate/equal/ 各 8 張同場實拍及 report.json；line-2.jpg 固定餘 15 米。相同時間步只驗構圖，唔作效能依據。verified/equal/ 保留標記仍可能令人認錯嘅中間版。
- A28c、A28e、A28f　review/c1/、review/wk2/、review/c2/ 保留試改過程。candidate/score/ 同 candidate/reduced/ 為最後 Chrome、WebKit 觸控驗收；對照 pass、cross、review-3、returned。最終結果以各自 report.json 為準。
- A28d　baseline/pace/ 同 candidate/pace/ 為獨立三局，compositor/ 為附加追蹤。release/ 放 Actions、公開檔案驗證同實玩，FINAL_REPORT.md 彙整結論同未驗證範圍。

R19.1 A28h。candidate/sizes/chrome/report.json 記錄最初四次漏點。candidate/pointer/ 同 patch/pointer/ 比較實際滑鼠事件，target/ 為觸控。patch/sizes/ 保存新版兩引擎全部測點。最終實時計時見 patch/pace/，取代原定 candidate/pace/。公開版與部署收據請用驗收包 release/ 同 FINAL_REPORT.md。

## R20 · A29　證據索引

Owner 驗收包 grid-20261224-b1b5133。baseline/source-b1b5133.tar.gz 保存原始版本，baseline/play/00-home 至 09-review、steps.json、touch 錄屏為實玩路徑。新模式無舊版等價畫面，用長局同賽程比較功能銜接。

- A29a/b　verified/sprint、verified/sprint-wk 兩場觸控，scripts/grid-sprint.mjs 重現儲存重試及連勝。tests/grid-sprint.test.js 包含 48 個開局 × 八種判斷路徑。
- A29c　review/panels 及 review/panels-wk 以大按鈕、減動及拒絕儲存檢查畫面，見各自 report.json。屬瀏覽器模擬。
- A29d　baseline/classic 及 verified/classic 的 finish.jpg 為相同賽程、125 米、雙駒跟拍。case.json 核對長局交易。verified/long 及 verified/long-wk 為升級後長局完整回歸。
- A29e　baseline/perf 及 verified/perf 之 control1 至 control3 比較全場時鐘。實測與限制見驗收包 FINAL_REPORT.md。release 收錄部署與檔案核對結果。
- A29f　review/second 對 review/paired 同場追拍，02-pick.jpg 可比對雙駒。公開版錄屏及同版測試放 release。

## R21 · A30

驗收包 rivals-20261226-12b0c10。baseline/source-12b0c10.tar.gz、baseline/play、baseline/clock 保存原版，可重建及核對。

### R21 · A30 本機驗收對照

- A30a　baseline/fork、verified/single、verified/fork。相同賽程編號 17，第 6 格中 02，雙押 3 與單押作對照。
- A30b　verified/round、verified/round-wk、verified/tactics.json。三關、重開、重試、奪盃、策略比較。測試指令 npm run smoke:grid-tour。
- A30c　tests/grid-record.test.js、tests/grid-tour.test.js、review/INDEPENDENT.md。
- A30d　verified/screens、verified/cup-large、baseline/clock，同版重建及發布核驗結果由本機驗收包 FINAL_REPORT.md 記錄。
- A30e　一般快戰 npm run smoke:grid-sprint，主遊戲 npm run smoke，雙 3D 使用 TURFLINE_DUAL_3D=1。

## R22 · A31　固定跑欄投影

- A31a　tests/track.test.js 用實際 scenery-rail.glb 比對三個場地嘅上下樑、支柱投向、閉合位同日光復原。
- A31b　本機驗收包 rail-shadow-20261226 入面 before 同 after 使用種子 142、04 號、980 × 550、DPR 1.5。直路見 valley-pack-12-day，彎位見 bay-pack-42-dusk。兩組原始影片為 valley.webm 及 bay.webm，串流只錄製遊戲畫布。
- A31c　兩版 matched.metrics.json 為相同正常時鐘自動導播全場，含提交間隔同串流回調。發布及額外測試收據另存於本機驗收包，實體 iPhone 驗收獨立記錄。

## R23 · A32　外圈沙道

本機驗收包 verge-20261226 沿用 R22 同場景。A32a 見 clearance.log 同 tests/weather.test.js，A32b 見 before 及 after 同名 PNG、影片同重播，A32c 見兩版 matched.metrics.json 及 release 收據。

## R24 · A33　直向近景

infield-20261226 驗收包嘅 before-mobile 及 mobile 對照 webkit-0-pack-4、webkit-5-pack-4 同淨畫面。before 及 after 記錄低角度及全場時距，release 獨立保存建置、檢查及公開版收據。

## R25 · A34　直路追趕

驗收批次 `home-straight-20261226`。A34a、b 對應 `before/`、`after/` 同名實景、`shots.json`、翠谷及銀灣連續錄影。A34c 對應 `matched.json`、`phone.json`、各自 metrics 及 `release/`。公開版實景另記於 `live/`，以驗收報告註明實際完成範圍。

## R26 · A35　四肢

驗收批次 `stride-20261226`。A35a 對應 `before/`、`after/` 嘅 stride-1.json 及 joints.txt，A35b 對應 h1-00 至 h1-35 同位賽事畫面、慢放及錄影，A35c 對應 `release/` 同公開版驗收記錄。
