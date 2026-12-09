# 保健產品新品偵察與匿名投票

業務同事每天從公開資訊裡挑 5 項正在台灣市場變熱的保健產品（含最近熱門的進口品），做成可投票的卡片，讓業務與企劃決定哪些值得再看。這個儲存庫放產品資料與一份不用登入的投票頁。

目前 `data/` 裡只有一筆虛構練習產品與一天練習日報，用來確認頁面與檢查腳本。正式日報不要引用 `example: true` 的產品。練習檔的名稱要含「虛構」，不能寫成已核准或已有臨床結論。

## 每天產出什麼

每天剛好 5 張卡片。五張不要全部來自同一個管道，要在這些管道裡混著用：

1. **社群** `social`
2. **電商** `ecommerce`
3. **網紅** `influencer`
4. **新聞** `news`
5. **品牌新聞稿** `brand_pr`

每張卡片至少兩個來源、至少一則趨勢訊號。上市日要在當天往回 3 年以內，並有帶日期的來源。超過 3 年的長青暢銷品不要放進來。

投票頁讓知道連結的同事對每一張卡片按 **贊成** 或 **反對**，也可以留一句備註。沒有密碼，也不詢問姓名。

卡片優先呈現七件事：配方全文、成分含量、價格（每包與每份）、廠商（品牌擁有者、製造／OEM、台灣關聯廠商）、連結來源、主打方向、市場洞察分析。TFDA、專利文獻與圖片放在後面。

## 目錄

| 路徑 | 用途 |
| --- | --- |
| `data/products/*.json` | 一產品一檔 |
| `data/days/YYYY-MM-DD.json` | 當天要投的 id 清單 |
| `data/votes/` | 若要留彙總 JSON 的位置，目前只有佔位 |
| `data/SCHEMA.md` | 欄位定義 |
| `templates/product-dossier.md` | 單筆深掘卷宗與查核清單 |
| `templates/product.blank.json` | 產品空白檔 |
| `templates/day.blank.json` | 日報空白檔 |
| `docs/` | 投票頁。GitHub Pages 請發佈這個資料夾 |
| `docs/config.js` | 團隊名稱、儲存庫網址。Formspree 與試算表網址預設留空 |
| `optional/google-apps-script/Code.gs` | 選用的試算表收集與團隊累計 |
| `scripts/lib/sheet-tally.js` | 試算表改票與計票的純函式，供檢查腳本與 Code.gs 共用 |
| `scripts/build-catalog.mjs` | 把 `data/` 編成投票頁讀的目錄 |
| `scripts/validate.mjs` | 檢查欄位、上市日、範例標記與投票邏輯 |

## 欄位一覽

完整說明在 [`data/SCHEMA.md`](data/SCHEMA.md)。每筆至少要有：

| 同事看到的內容 | JSON |
| --- | --- |
| 品名、品牌、劑型 | `names.productZh`、`names.productEn`、`names.brand`、`names.formFactor` |
| 品牌擁有者、製造／OEM、台灣關聯廠商 | `vendor.brandOwner`、`vendor.manufacturer`、`vendor.taiwanImporterOrDistributor` |
| 上市日、依據、是否已核對 | `launch.launchDate`、`launch.launchDateBasis`、`launch.recencyStatus` |
| 為什麼熱、平台連結 | `trend.whyTrending`、`trend.trendSignals` |
| 配方全文與每份含量 | `formula.fullIngredientList`、`formula.keyIngredients` |
| 每包價格、份數、每份價格 | `price.price`、`price.packSize`、`price.servings`、`price.pricePerServing` |
| 主打對象、賣點、角度 | `positioning` |
| 市場洞察與台灣類似品 | `marketInsight` |
| 宣稱與療效宣稱風險 | `claims.claimedBenefits`、`claims.claimRiskNote` |
| 專利、文獻、證據等級 | `evidence` |
| 每個關鍵成分的 TFDA 查詢 | `tfda` |
| 圖片。買家秀可當產品照，也可讀成分標示 | `images`（`source: buyer_review`，面板照另設 `labelImage: true`） |
| 至少兩個來源 | `sources` |

台灣關聯廠商寫查到的台灣公司。只有真的查完沒有，才寫「查無」。製造廠不知道就寫「未知」。

## TFDA 怎麼查

食品原料與添加物先用查詢助手：

<https://yoyosu890524-byte.github.io/tfda-lookup/>

對配方裡每個關鍵成分各查一次，食品原料與食品添加物分頁都留下關鍵字和筆數。證據註記寫 2 到 4 句。這不是在查健康食品許可證。

官方頁：

- 食品原料整合查詢平臺：<https://consumer.fda.gov.tw/Food/Material.aspx?nodeID=160>
- 食品添加物使用範圍及限量暨規格標準：<https://consumer.fda.gov.tw/Law/FoodAdditivesList.aspx?nodeID=521>

查無資料填 `not_found`。頁面打不開填 `lookup_blocked`。不要為了補資料去爬這個助手或食藥署網站。

## 每日要填的內容

1. 複製 `templates/product.blank.json` 為 `data/products/<id>.json`。`id` 用小寫英文與連字號，例如 `aurora-berry-gummy`。
2. 依卷宗查完再填。上市日要有第一手來源並交叉核對。每筆至少兩個來源、一則趨勢訊號。
3. 複製 `templates/day.blank.json` 為 `data/days/YYYY-MM-DD.json`，`picks` 放那 5 個 id，`example` 設為 `false`。
4. 產生投票目錄並檢查：

   ```bash
   node scripts/build-catalog.mjs
   node scripts/validate.mjs
   ```

5. 提交後，把當日連結傳給要表態的同事。

正式日報若不是剛好 5 筆、放了練習產品、或 5 筆都是同一個偵察管道，檢查會失敗。練習日報 `example: true` 可以少於 5 筆，而且只能引用同樣標成練習的產品。

## 在自己的電腦看投票頁

目錄檔 `docs/catalog.js` 要先產生。再用本機網頁伺服器開啟：

```bash
node scripts/build-catalog.mjs
python3 -m http.server 8765
```

瀏覽器開 <http://127.0.0.1:8765/docs/?date=2026-12-09>。這一天是虛構練習。

直接雙擊 `docs/index.html` 通常也可以，因為目錄是用 `<script>` 載入的。若畫面寫讀不到目錄，改用上面的指令。

## 啟用 GitHub Pages

1. 打開儲存庫的 **Settings → Pages**。
2. **Build and deployment** 的 Source 選 **Deploy from a branch**。
3. Branch 選 `main`，資料夾選 **`/docs`**，儲存。
4. 等狀態變成已發佈。專案網站的位址會是：

   <https://smbmktd-cmd.github.io/product-scout/>

5. 若 Pages 的資料夾誤設成根目錄，根目錄的 `index.html` 會轉到 `docs/index.html`。正式設定仍請用 `/docs`。

頁面是公開的。知道網址的人都能投票，沒有登入。連結請只傳給要表態的同事。

當日連結把日期換成 `data/days/` 的檔名：

```text
https://smbmktd-cmd.github.io/product-scout/?date=2026-12-09
```

日期選單一次看一天。上方關鍵字會搜尋**每一天**的產品，不限目前這一天。可打中文名、英文名、品牌、成分、功效、台灣關聯廠商或其他卡片上的文字。

表態方式：

- 每筆產品按 **贊成** 或 **反對**。
- 備註可以不寫。不要留姓名、綽號、部門、帳號或信箱。
- 同一台瀏覽器對同一筆再按一次，只會改成新的選擇。這份記憶放在這台瀏覽器的 localStorage，並附一組隨機票號。
- 離開前可按 **下載投票 JSON**。

`docs/config.js` 的 Formspree 與 Google Apps Script 網址現在是空的。空著時，表態只留在這台裝置，頁面不會出現壞掉的「團隊累計」，本機投票、下載與分享連結仍然可用。

## 選用的團隊累計

兩個網址都留空時，內容不會送到別的伺服器。之後若要看大家的數字，再填其中一條或兩條：

| | Formspree | Google 試算表 |
| --- | --- | --- |
| 角色 | 收件匣／備份 | 頁面上團隊累計的來源 |
| 設定欄位 | `formspreeEndpoint` | `tallyEndpoint`（`sheetEndpoint` 是別名） |

試算表的部署步驟寫在 `optional/google-apps-script/Code.gs` 檔首。摘要：

1. 建立空白 Google 試算表。用該試算表的 **擴充功能 → Apps Script** 貼上 `Code.gs`。
2. **部署 → 新增部署 → 網頁應用程式**。執行身分選 **我**，存取權選 **任何人**。不要選「任何人（Google 帳戶）」。
3. 複製以 `/exec` 結尾的網址，貼到 `docs/config.js` 的 `tallyEndpoint`。
4. 用瀏覽器打開 `網址?date=2026-12-09`，應看到 JSON，而不是 Google 登入頁。
5. 改了 `Code.gs` 之後要部署新版本，線上的 `/exec` 才會換。

試算表欄位是 `receivedAt`、`ballotId`、`date`、`productId`、`choice`、`note`。POST 本文是 `{kind:"product-scout-votes", date, ballotId, votes:[{productId, choice, note}]}`。同一票號再投會覆寫。GET `?date=YYYY-MM-DD` 回傳當天的贊成、反對與備註，不含票號。

收集端網址會寫在公開的 JavaScript 裡。不要在備註留下可以認出個人的內容。不要改用 GitHub Issue 收集投票，Issue 會帶出 GitHub 帳號。

`Code.gs` 裡的計票區塊必須與 `scripts/lib/sheet-tally.js` 相同。檢查腳本不會真的連上 Google 或 Formspree。

## 檢查

```bash
node scripts/validate.mjs
```

`package.json` 裡的 `npm test` 也是這道指令。沒有需要安裝的套件。拉取請求會跑 `.github/workflows/validate.yml`。

檢查包含：必填欄位、上市日是否在日報往回 3 年內、正式日報是否剛好 5 筆且管道沒有全部相同、同品牌同品名是否重複、專利與文獻、臨床是否附文獻、TFDA、練習檔是否仍標成虛構、`docs/catalog.js` 是否與 `data/` 一致，以及投票檔是否含有姓名、信箱或帳號。

改資料的方式見 `CONTRIBUTING.md`。授權是 MIT，見 `LICENSE`。
