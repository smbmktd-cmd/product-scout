# 資料欄位

投票頁讀的是 JSON。一項保健產品一個檔，放在 `data/products/<id>.json`。某一天要投的名單放在 `data/days/YYYY-MM-DD.json`。欄位代碼以 `data/schema.json` 為準，檢查腳本會對它。

空白底稿：`templates/product.blank.json`、`templates/day.blank.json`。研究時先用 `templates/product-dossier.md`。

卡片先顯示七塊：配方、成分、價格、廠商、連結來源、主打方向、市場洞察分析。接著是消費者口碑、熱度數據、行銷手法、競品對照表、劑型與包裝、開發建議。圖片放在後面。有填專利時才顯示專利。

## 產品

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `id` | 是 | 小寫英文、數字、連字號。檔名必須是 `<id>.json`。 |
| `example` | 是 | 虛構練習檔為 `true`。品名、品牌、配方全文、效益、主打與市場洞察要出現「虛構」，網址只用 `example.com`。 |
| `names.productZh` | 是 | 產品中文名。 |
| `names.productEn` | 是 | 產品英文名。沒有英文名就寫「無英文品名」與原因。 |
| `names.brand` | 是 | 品牌。 |
| `names.formFactor` | 是 | `capsule` 膠囊、`tablet` 錠劑、`powder` 粉狀、`gummy` 軟糖、`liquid` 液劑、`drink` 飲品、`other` 其他。 |
| `names.variant` | 否 | 規格或口味，例如「60 粒」。沒有就空字串。 |
| `vendor.brandOwner` | 是 | 品牌擁有者。 |
| `vendor.manufacturer` | 是 | 製造廠或 OEM。查不到寫「未知」，不要留白，也不要捏造廠名。 |
| `vendor.taiwanImporterOrDistributor` | 是 | 台灣關聯廠商。代理、經銷、進口商或目錄上看得到的台灣公司都寫名稱。沒查完寫「待確認」。只有查完仍沒有，才寫「查無」，並在偵察註記留下查過的範圍與日期。 |
| `launch.launchDate` | 正式檔必填 | `YYYY-MM` 或 `YYYY-MM-DD`。正式產品放進日報時，必須落在該日往回 3 年以內，且不能晚於該日。只寫到月份時，以該月 1 日計算。 |
| `launch.launchDateBasis` | 是 | 上市日的依據：`brand_pr` 品牌新聞稿、`official_site` 官方網站、`retailer_listing` 通路上架、`social_post` 社群貼文、`trade_show_debut` 展場首發、`news_report` 新聞報導。 |
| `launch.launchDateSources` | 是 | 至少一則 http(s) 網址，要是帶日期的第一手或可交叉核對的頁面。 |
| `launch.recencyStatus` | 是 | `verified` 已核對、`unverified` 尚未核對。出現在正式日報（`example: false`）的產品必須是 `verified`。 |
| `launch.isReformulation` | 是 | 布林。改版、換配方或舊品重新包裝為 `true`。 |
| `launch.originalLaunch` | 改版時必填 | 原上市時間。不是改版就留空字串。 |
| `trend.whyTrending` | 是 | 一句到兩句，為什麼現在熱。 |
| `trend.trendSignals` | 是 | 至少一筆。每筆含 `platform`、`url`、`signal`、`observedDate`。 |
| `market.originCountry` | 是 | 原產地或品牌所在地。不確定寫「待確認」。 |
| `market.availableInTaiwan` | 是 | `yes`、`no`、`unknown`。 |
| `market.isImported` | 是 | 布林。進口成品為 `true`。 |
| `market.taiwanChannels` | 是 | 陣列，可為空。每筆含 `platform`、`url`、`price`（數字或 `null`）、`currency`、`packSize`。 |
| `price.price` | 看情況 | 代表性標價，數字或 `null`。台灣買得到（`yes`）的正式產品要有數字。 |
| `price.currency` | 是 | 例如 `TWD`。 |
| `price.packSize` | 是 | 包裝，例如「60 粒」。 |
| `price.servings` | 可推算時必填 | 這包大約幾份。推不出來用 `null`。 |
| `price.pricePerServing` | 可推算時必填 | `price / servings`。兩邊都是數字時必須填，並與除法差距在 0.02 以內。推不出來用 `null`。 |
| `price.priceNote` | 否 | 價格出處、是標價還是成交價、每日幾粒怎麼換算。 |
| `formula.fullIngredientList` | 是 | 品牌列出的配方全文，照包裝或官方頁抄，不要自己縮成只剩主成份。 |
| `formula.keyIngredients` | 是 | 至少一筆。每筆含 `name`、`brandedIngredient`（沒有就空字串）、`amountPerServing`。 |
| `formula.suggestedUsage` | 是 | 建議食用方式。 |
| `formula.allergensOrWarnings` | 是 | 過敏原或警語。沒看到寫「未見」，沒查完寫「待確認」。 |
| `positioning.targetAudience` | 正式檔必填 | 主打對象。 |
| `positioning.mainSellingPoints` | 正式檔必填 | 字串陣列，至少一條核心賣點。 |
| `positioning.marketingAngle` | 正式檔必填 | 一句話的行銷角度。 |
| `marketInsight.analysis` | 正式檔必填 | 3 到 6 句，以「。」「！」「？」斷句。要寫：為什麼現在熱、在台灣類似品裡的價格帶、差異、對我們的機會與風險。 |
| `claims.claimedBenefits` | 是 | 至少一則。寫成宣稱，讓人看得出是品牌說法，不是結論。 |
| `claims.certifications` | 是 | 字串陣列，沒有就空陣列。 |
| `claims.claimRiskNote` | 欄位要在 | 若文句像台灣不允許的療效宣稱，留一句風險註記。沒有疑慮可留空字串。 |
| `patent` | 否 | 選填。有填時含 `status`（`yes`／`no`／`unknown`）、`refs`、`note`。`yes` 時 `refs` 至少一筆。沒查過就不要寫這塊，或 `status` 用 `unknown`。 |
| `reviews` | 正式檔必填 | 消費者口碑。見下方。各欄可寫「待確認」或 `unknown`，不要捏造。 |
| `popularity` | 正式檔必填 | 熱度數據。見下方。 |
| `marketing` | 正式檔必填 | 行銷手法。見下方。 |
| `competitorTable` | 正式檔必填 | 競品對照。正式檔除了本品，至少再列 2 列。 |
| `packaging` | 正式檔必填 | 劑型與包裝。 |
| `devSuggestion` | 正式檔必填 | 2 到 4 條具體開發建議。 |
| `images` | 是 | 陣列，可為空。每筆含 `url`、`localPath`、`caption`、`source`。`labelImage` 為選填布林。 |
| `sources` | 是 | 至少兩筆。每筆含 `title`、`url`、`publisher`、`channel`、`accessed`、`whatItContributes`。 |
| `discovery.channel` | 是 | 這筆產品的主管道：`social`、`ecommerce`、`influencer`、`news`、`brand_pr`。 |
| `discovery.scoutDate` | 是 | 偵察日，`YYYY-MM-DD`。 |
| `discovery.notes` | 是 | 怎麼從第一個來源追到其他來源。 |

`trend.platform` 可以是 `instagram`、`facebook`、`x`、`threads`、`douyin`、`tiktok`、`shopee`、`momo`、`ruten`、`pchome`、`influencer`、`youtube`、`google`、`other`。

來源的 `channel` 可以比主管道更廣：`brand_pr`、`launch_news`、`social`、`ecommerce`、`influencer`、`trade_show`、`industry_report`、`brand_site`、`buyer_review`。

### 買家秀與成分標示

電商或社群上的買家秀、開箱與使用者分享，可以當產品照片的來源，也可以用來讀包裝上的成分表、營養標示。這種來源：

- `images[].source` 填 `buyer_review`
- `sources[].channel` 填 `buyer_review`，並在 `whatItContributes` 寫這張圖提供了包裝、成分或只是熱度
- 若照片拍的是成分表或營養標示，`images[].labelImage` 設為 `true`，`caption` 註明是成分標示。產品外觀照設 `false` 或省略

買家秀不是官方配方的替代品。成分含量仍要盡量對到品牌頁或包裝原文；只有買家秀、對不到官方文字時，配方欄寫「待確認」，不要把照片裡看不清的字補完。

`images[].source` 還可以是 `brand_site`、`ecommerce`、`social`、`other`。本地圖放在 `docs/assets/`，`localPath` 寫 `assets/...`。

### 消費者口碑 `reviews`

| 欄位 | 說明 |
| --- | --- |
| `platforms` | 陣列。每筆含 `platform`、`url`、`rating`、`ratingCount`。分數與則數可以是數字或文字。查不到寫「待確認」。 |
| `commonPraise` | 常被稱讚的點，字串陣列。 |
| `commonComplaints` | 常被抱怨的點，字串陣列。 |
| `observedDate` | `YYYY-MM-DD`，或「待確認」。 |

### 熱度數據 `popularity`

| 欄位 | 說明 |
| --- | --- |
| `soldCount.count` | 銷量。可以是數字或「待確認」。 |
| `soldCount.platform` | 這個銷量來自哪個平台。 |
| `soldCount.url` | 出處。沒有就空字串。 |
| `discussionVolume.summary` | 討論量，例如貼文數或 hashtag 則數。 |
| `discussionVolume.source` | 這個數字的出處或平台。 |
| `rankings` | 陣列，可為空。每筆含 `platform`、`list`、`rank`、`url`。 |
| `observedDate` | `YYYY-MM-DD`，或「待確認」。 |

### 行銷手法 `marketing`

| 欄位 | 說明 |
| --- | --- |
| `influencerCollabs` | 陣列。每筆含 `name`、`platform`、`url`。`followers` 可省略。 |
| `promotions` | 字串陣列。組合、折扣、直播優惠等。沒看到寫「待確認」。 |
| `adCreatives` | 陣列。每筆含 `description`、`url`。 |
| `keyMessaging` | 主要溝通句子。 |

### 競品對照 `competitorTable`

`rows` 每一列含 `name`、`brand`、`keyIngredients`（成分與含量）、`formFactor`、`price`、`pricePerServing`、`url`。本品那一列設 `isThisProduct: true`。正式檔除了本品，至少再列 2 列。價格或含量查不到寫「待確認」，不要估。

### 劑型與包裝 `packaging`

`formFactor`、`packSize`、`servings`、`flavours`、`variants`、`packagingNotes`、`userExperience`。`userExperience` 寫口味、口感、好不好吃或好不好用，並註明來自評價。沒有評價就寫「待確認」。

### 開發建議 `devSuggestion`

`suggestions` 為 2 到 4 句具體建議：配方、劑量、劑型、價格帶或主打可以怎麼做出差異。查不到的依據寫「待確認」，不要把猜測寫成事實。

## 當日名單

`data/days/YYYY-MM-DD.json`

| 欄位 | 說明 |
| --- | --- |
| `date` | 與檔名相同。 |
| `example` | 練習日報為 `true`，而且 `picks` 只能引用練習產品。 |
| `title` | 顯示在日期選單。 |
| `targetCount` | 正式作業目標是 5。 |
| `channelsCovered` | 這一天的主管道有哪些。 |
| `notes` | 寫在日報資料裡，投票頁不顯示。 |
| `picks` | 產品 id 陣列。正式日報要剛好 5 筆，不能混入 `example: true` 的產品，也不能 5 筆的 `discovery.channel` 全部相同。 |

同一品牌加上正規化後的中文品名，不能在不同檔案各寫一次。正規化會去掉大小寫、空白與括號。

## 投票檔

同事從投票頁下載的檔案：

- `kind` 為 `product-scout-votes`
- `anonymous` 為 `true`
- `votes[]` 只有 `productId`、`choice`（`approve` 或 `oppose`）、`note`、`updatedAt`
- 沒有姓名、信箱、帳號或其他身分欄位。檢查程式會拒絕 `name`、`email`、`account` 這類鍵。

工作人員若要留檔，可另存 `data/votes/YYYY-MM-DD.json`，`kind` 為 `product-scout-vote-summary`。這個資料夾目前只有佔位檔。投票頁不提供合併多人 JSON 的區塊。
