# 參與方式

這個儲存庫用來蒐集保健產品、讓同事匿名表態。改資料時請走拉取請求。

1. 新產品複製 `templates/product.blank.json`，檔名與 `id` 相同。
2. 研究步驟用 `templates/product-dossier.md`。上市日、配方、價格、廠商與趨勢都要有來源。TFDA 用查詢助手或官方頁手查，不要另寫爬蟲。
3. 當天 5 筆寫進 `data/days/YYYY-MM-DD.json`。正式日報不要引用 `example: true` 的練習產品，也不要 5 筆都來自同一個管道。
4. 在專案根目錄執行：

   ```bash
   node scripts/build-catalog.mjs
   node scripts/validate.mjs
   ```

5. 投票頁、下載的 JSON、卷宗與提交說明都不要出現同事姓名、電話、帳號或信箱。
6. 虛構練習資料必須一眼看得出是虛構：名稱含「虛構」，TFDA 狀態維持 `example_only`。
7. 查不到的價格、製造廠或上市日寫「未知」或「待確認」，不要捏造。

不會用指令列時，把填好的 JSON 交給會提交的同事，由對方產生 `docs/catalog.js` 再一起送出。投票頁直接改 `docs/catalog.js` 會在下一次檢查時被退回。
