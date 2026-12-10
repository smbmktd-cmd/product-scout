import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { buildCatalog, loadRaw, readJson, serializeCatalog } from "./lib/catalog.mjs";

const require = createRequire(import.meta.url);
const VoteModel = require("../docs/vote-model.js");
const SearchModel = require("../docs/search-model.js");
const SheetTally = require("./lib/sheet-tally.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schema = readJson(path.join(root, "data", "schema.json"));
const errors = [];

function fail(message) {
  errors.push(message);
}

function getPath(obj, dotted) {
  return dotted.split(".").reduce((value, key) => (value == null ? undefined : value[key]), obj);
}

function isDate(value) {
  return parseIsoDate(value) != null;
}

function parseIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.getTime();
}

function addYearsUtc(utc, years) {
  const date = new Date(utc);
  const year = date.getUTCFullYear() + years;
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const next = new Date(Date.UTC(year, month, day));
  if (next.getUTCMonth() !== month) return Date.UTC(year, month + 1, 0);
  return next.getTime();
}

function launchAnchor(value) {
  if (typeof value !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return parseIsoDate(value);
  if (/^\d{4}-\d{2}$/.test(value)) return parseIsoDate(value + "-01");
  return null;
}

function launchOk(launch, dayIso) {
  const anchor = launchAnchor(launch);
  const day = parseIsoDate(dayIso);
  if (anchor == null || day == null) return false;
  return anchor >= addYearsUtc(day, -3) && anchor <= day;
}

function sentences(text) {
  return String(text || "")
    .split(/[。！？!?]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function walkKeys(value, visit) {
  if (Array.isArray(value)) {
    value.forEach((item) => walkKeys(item, visit));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const key of Object.keys(value)) {
    visit(key);
    walkKeys(value[key], visit);
  }
}

function walkUrls(value, visit, key) {
  const official = new Set(["lookupToolUrl", "ingredientPlatformUrl", "additiveListUrl"]);
  if (typeof value === "string") {
    if (/^https?:\/\//.test(value) && !official.has(key)) visit(value);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => walkUrls(item, visit, key));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const child of Object.keys(value)) walkUrls(value[child], visit, child);
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

function normalizeToken(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\u3000]+/g, "")
    .replace(/[()（）[\]【】「」"'’]/g, "");
}

const productForbidden = new Set(["email", "phone", "scoutname", "authoremail", "ip", "account"]);
const voteForbidden = new Set(["name", "email", "account", "user", "username", "login", "ip", "phone", "author", "scoutname"]);
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const exampleHosts = new Set(["example.com", "www.example.com"]);
function looseDate(value) {
  if (value === "待確認" || value === "unknown" || value === "未知") return true;
  return isDate(value);
}

function looseUrl(value) {
  if (value == null || value === "" || value === "待確認" || value === "unknown") return true;
  return /^https?:\/\//.test(value);
}

function checkAnalysis(data, bad) {
  const real = data.example === false;
  const need = (obj, label) => {
    if (real && (obj == null || typeof obj !== "object" || Array.isArray(obj))) bad("正式產品缺少 " + label);
    return obj && typeof obj === "object" && !Array.isArray(obj);
  };
  if (need(data.reviews, "reviews")) {
    const reviews = data.reviews;
    if (!Array.isArray(reviews.platforms)) bad("口碑平台需為陣列");
    for (const item of reviews.platforms || []) {
      if (!item.platform) bad("口碑平台要填平台");
      if (!looseUrl(item.url)) bad("口碑網址需為 http(s) 或待確認");
      if (!("rating" in item) || !("ratingCount" in item)) bad("口碑要有分數與則數，查不到寫待確認");
    }
    if (!Array.isArray(reviews.commonPraise) || !Array.isArray(reviews.commonComplaints)) bad("口碑的稱讚與抱怨需為陣列");
    if (!looseDate(reviews.observedDate)) bad("口碑觀察日不正確");
  }
  if (need(data.popularity, "popularity")) {
    const pop = data.popularity;
    const sold = pop.soldCount || {};
    if (!("count" in sold)) bad("銷量查不到要寫待確認");
    if (!looseUrl(sold.url)) bad("銷量網址需為 http(s) 或待確認");
    if (!pop.discussionVolume || !("summary" in pop.discussionVolume)) bad("討論量查不到要寫待確認");
    if (!Array.isArray(pop.rankings)) bad("排行需為陣列");
    for (const row of pop.rankings || []) {
      if (!looseUrl(row.url)) bad("排行網址需為 http(s) 或待確認");
    }
    if (!looseDate(pop.observedDate)) bad("熱度觀察日不正確");
  }
  if (need(data.marketing, "marketing")) {
    const marketing = data.marketing;
    if (!Array.isArray(marketing.influencerCollabs) || !Array.isArray(marketing.promotions) || !Array.isArray(marketing.adCreatives)) {
      bad("行銷手法的陣列不完整");
    }
    if (typeof marketing.keyMessaging !== "string" || !marketing.keyMessaging) bad("要有主要溝通句子，查不到寫待確認");
    for (const item of marketing.influencerCollabs || []) {
      if (!looseUrl(item.url)) bad("網紅連結需為 http(s) 或待確認");
    }
    for (const item of marketing.adCreatives || []) {
      if (!looseUrl(item.url)) bad("廣告素材網址需為 http(s) 或待確認");
    }
  }
  if (need(data.competitorTable, "competitorTable")) {
    const rows = data.competitorTable.rows;
    if (!Array.isArray(rows) || rows.length < 1) bad("競品對照至少要有本品一列");
    else {
      let others = 0;
      let self = 0;
      for (const row of rows) {
        if (!row.name || !row.brand) bad("競品列要有名稱與品牌");
        if (!looseUrl(row.url)) bad("競品網址需為 http(s) 或待確認");
        if (row.isThisProduct === true) self += 1;
        else others += 1;
      }
      if (self !== 1) bad("競品對照要有一列標成本品");
      if (real && others < 2) bad("正式產品的競品對照除了本品至少再列 2 列");
    }
  }
  if (need(data.packaging, "packaging")) {
    for (const key of ["formFactor", "packSize", "servings", "packagingNotes", "userExperience"]) {
      if (data.packaging[key] == null || data.packaging[key] === "") bad("包裝欄 " + key + " 查不到要寫待確認");
    }
    if (!Array.isArray(data.packaging.flavours) || !Array.isArray(data.packaging.variants)) bad("口味與規格需為陣列");
  }
  if (need(data.devSuggestion, "devSuggestion")) {
    const suggestions = data.devSuggestion.suggestions;
    if (!Array.isArray(suggestions) || suggestions.length < 2 || suggestions.length > 4) bad("開發建議要 2 到 4 條");
    else if (suggestions.some((item) => typeof item !== "string" || !item.trim())) bad("開發建議不能留白");
  }
}


function evaluateProduct(data, file, ctx) {
  const where = "data/products/" + file;
  const found = [];
  const bad = (message) => found.push(where + " " + message);
  const realDates = ctx && Array.isArray(ctx.realDates) ? ctx.realDates : [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    bad("不是物件");
    return found;
  }
  const removedKeys = new Set(["tfda", "literature", "evidence", "evidencelevels", "evidencescope"]);
  walkKeys(data, (key) => {
    if (productForbidden.has(key.toLowerCase())) bad("含有不該出現的欄位 " + key);
    if (removedKeys.has(key.toLowerCase())) bad("已移除欄位 " + key);
  });
  for (const dotted of schema.productRequired) {
    const value = getPath(data, dotted);
    if (value === undefined || value === null || value === "") bad("缺少 " + dotted);
  }
  if (!idPattern.test(data.id || "")) bad("的 id 需為小寫英文與連字號");
  if (file !== (data.id || "") + ".json") bad("檔名應為 " + data.id + ".json");
  if (typeof data.example !== "boolean") bad("的 example 需為布林值");
  if (!schema.enums.formFactor.includes(data.names?.formFactor)) bad("的劑型不在清單內");
  if (typeof data.names?.variant !== "string") bad("的 variant 需為字串");
  if (typeof data.launch?.isReformulation !== "boolean") bad("的 isReformulation 需為布林值");
  if (data.launch?.isReformulation === true && !String(data.launch.originalLaunch || "").trim()) {
    bad("標成改版時要填原上市時間");
  }
  if (!schema.enums["launch.launchDateBasis"].includes(data.launch?.launchDateBasis)) bad("的上市日依據不在清單內");
  if (!schema.enums["launch.recencyStatus"].includes(data.launch?.recencyStatus)) bad("的新鮮度狀態不在清單內");
  if (!Array.isArray(data.launch?.launchDateSources) || data.launch.launchDateSources.length < 1) {
    bad("至少要有一則上市日來源網址");
  } else {
    for (const url of data.launch.launchDateSources) {
      if (!/^https?:\/\//.test(url || "")) bad("的上市日來源需為 http(s)");
    }
  }
  if (data.launch?.launchDate && launchAnchor(data.launch.launchDate) == null) bad("的 launchDate 格式不正確");
  if (data.example === false) {
    for (const dotted of schema.realOnlyRequired) {
      const value = getPath(data, dotted);
      if (value === undefined || value === null || value === "") bad("正式產品缺少 " + dotted);
    }
    const anchors = realDates.length ? realDates : [data.discovery?.scoutDate].filter(Boolean);
    if (!anchors.length) bad("正式產品沒有可對照上市日的日期");
    for (const day of anchors) {
      if (!launchOk(data.launch?.launchDate, day)) bad("上市日不在 " + day + " 往回 3 年以內");
    }
    if (realDates.length && data.launch?.recencyStatus !== "verified") {
      bad("放進正式日報時，新鮮度必須是 verified");
    }
    if (!Array.isArray(data.positioning?.mainSellingPoints) || data.positioning.mainSellingPoints.length < 1) {
      bad("正式產品至少要有一條主打賣點");
    }
    if (data.market?.availableInTaiwan === "yes" && typeof data.price?.price !== "number") {
      bad("台灣買得到時要填數字標價");
    }
  }
  const analysis = data.marketInsight?.analysis;
  if (typeof analysis === "string" && analysis.trim()) {
    const count = sentences(analysis).length;
    if (count < 3 || count > 6) bad("市場洞察要 3 到 6 句，目前 " + count + " 句");
  }
  for (const item of data.marketInsight?.similarProductsInTaiwan || []) {
    if (!item || !item.name || !item.brand) bad("台灣類似品要有名稱與品牌");
    if (item.price == null || item.price === "") bad("台灣類似品要有價格");
    if (item.url && !/^https?:\/\//.test(item.url)) bad("台灣類似品網址需為 http(s)");
  }
  if (typeof data.market?.isImported !== "boolean") bad("的 isImported 需為布林值");
  if (!schema.enums["market.availableInTaiwan"].includes(data.market?.availableInTaiwan)) bad("的台灣供應狀態不在清單內");
  if (!Array.isArray(data.market?.taiwanChannels)) bad("的台灣通路需為陣列");
  else {
    for (const channel of data.market.taiwanChannels) {
      if (!channel.platform) bad("的台灣通路要填平台");
      if (channel.url && !/^https?:\/\//.test(channel.url)) bad("的台灣通路網址需為 http(s)");
      if (!(channel.price == null || typeof channel.price === "number")) bad("的通路價格需為數字或 null");
    }
  }
  const price = data.price || {};
  if (!(price.price == null || typeof price.price === "number")) bad("的標價需為數字或 null");
  if (!(price.servings == null || (typeof price.servings === "number" && price.servings > 0))) bad("的份數需為正數或 null");
  if (!(price.pricePerServing == null || typeof price.pricePerServing === "number")) bad("的每份價格需為數字或 null");
  if (typeof price.price === "number" && typeof price.servings === "number") {
    if (typeof price.pricePerServing !== "number") bad("標價與份數都有時要填每份價格");
    else if (Math.abs(price.pricePerServing - price.price / price.servings) > 0.02) bad("每份價格與標價除以份數不一致");
  } else if (price.pricePerServing != null) bad("填了每份價格時，標價與份數都要是數字");
  if (!Array.isArray(data.formula?.keyIngredients) || data.formula.keyIngredients.length < 1) bad("至少要有一個關鍵成分");
  else {
    for (const item of data.formula.keyIngredients) {
      if (!item.name || !item.amountPerServing) bad("關鍵成分要有名稱與每份含量");
      if (typeof item.brandedIngredient !== "string") bad("的原料商品名需為字串");
    }
  }
  if (!Array.isArray(data.trend?.trendSignals) || data.trend.trendSignals.length < 1) bad("至少要有一則趨勢訊號");
  else {
    for (const signal of data.trend.trendSignals) {
      if (!schema.enums["trend.platform"].includes(signal.platform)) bad("的趨勢平台不在清單內");
      if (!/^https?:\/\//.test(signal.url || "")) bad("的趨勢連結需為 http(s)");
      if (!signal.signal) bad("的趨勢訊號要寫觀察到的內容");
      if (!isDate(signal.observedDate)) bad("的趨勢觀察日不正確");
    }
  }
  if (!schema.enums["discovery.channel"].includes(data.discovery?.channel)) bad("的偵察管道不在清單內");
  if (!isDate(data.discovery?.scoutDate)) bad("的 scoutDate 不是有效日期");
  if (data.patent != null) {
    if (!schema.enums["patent.status"].includes(data.patent.status)) bad("的專利狀態不正確");
    if (!Array.isArray(data.patent.refs)) bad("的專利出處需為陣列");
    if (typeof data.patent.note !== "string") bad("的專利註記需為字串");
    if (data.patent.status === "yes" && data.patent.refs.length < 1) bad("標成有專利時要附出處");
  }
  checkAnalysis(data, bad);
  if (!Array.isArray(data.claims?.claimedBenefits) || data.claims.claimedBenefits.length < 1) bad("至少要有一則宣稱");
  if (!Array.isArray(data.claims?.certifications)) bad("的認證需為陣列");
  if (typeof data.claims?.claimRiskNote !== "string") bad("的宣稱風險註記需為字串");
  if (!Array.isArray(data.sources) || data.sources.length < 2) bad("至少要兩個來源");
  else {
    for (const source of data.sources) {
      if (!source.title || !source.url || !source.whatItContributes) bad("的來源缺標題、網址或貢獻說明");
      if (!schema.enums["source.channel"].includes(source.channel)) bad("的來源管道不正確");
      if (!isDate(source.accessed)) bad("的來源讀取日不正確");
      if (!/^https?:\/\//.test(source.url || "")) bad("的來源網址需為 http(s)");
    }
  }
  if (!Array.isArray(data.images)) bad("的圖片需為陣列");
  else {
    for (const image of data.images) {
      if (!schema.enums["image.source"].includes(image.source)) bad("的圖片來源類型不正確");
      if (Object.prototype.hasOwnProperty.call(image, "labelImage") && typeof image.labelImage !== "boolean") {
        bad("的 labelImage 需為布林值");
      }
      if (image.url && !/^https?:\/\//.test(image.url)) bad("的圖片網址需為 http(s)");
      if (image.localPath && !/^assets\/[A-Za-z0-9._/-]+$/.test(image.localPath)) {
        bad("的本地圖片路徑需放在 docs/assets 並寫成 assets/...");
      }
      if (image.localPath && !fs.existsSync(path.join(root, "docs", image.localPath))) {
        bad("找不到本地圖片 " + image.localPath);
      }
    }
  }
  if (data.example === true) {
    for (const text of [
      data.names?.productZh,
      data.names?.brand,
      data.formula?.fullIngredientList,
      data.positioning?.marketingAngle,
      data.marketInsight?.analysis,
      ...(data.claims?.claimedBenefits || [])
    ]) {
      if (!String(text || "").includes("虛構")) bad("的範例文字要標明虛構：" + text);
    }
    walkUrls(data, (url) => {
      if (!exampleHosts.has(hostOf(url))) bad("的範例網址只能用 example.com：" + url);
    });
  }
  return found;
}

function evaluateDay(data, file, productsById) {
  const where = "data/days/" + file;
  const found = [];
  const bad = (message) => found.push(where + " " + message);
  if (!isDate(data?.date)) bad("的日期無效");
  if (file !== (data?.date || "") + ".json") bad("檔名需與日期相同");
  if (typeof data?.example !== "boolean") bad("的 example 需為布林值");
  if (!Array.isArray(data?.picks) || data.picks.length < 1) bad("沒有產品");
  if (data?.example === false && data.picks?.length !== 5) bad("正式日報要剛好 5 筆產品");
  if (data?.example === false && data.targetCount !== 5) bad("正式日報的 targetCount 應為 5");
  const seen = new Set();
  const channels = new Set();
  for (const id of data?.picks || []) {
    if (seen.has(id)) bad("重複引用 " + id);
    seen.add(id);
    const product = productsById.get(id);
    if (!product) bad("找不到產品 " + id);
    else if (data.example === false && product.example === true) bad("正式日報不能放虛構範例 " + id);
    else if (data.example === true && product.example !== true) bad("範例日報只能放虛構產品 " + id);
    else if (product.discovery?.channel) channels.add(product.discovery.channel);
  }
  if (data?.example === false && channels.size < 2) bad("正式日報的 5 筆不能都是同一個偵察管道");
  for (const channel of channels) {
    if (!(data.channelsCovered || []).includes(channel)) bad("channelsCovered 未包含 " + channel);
  }
  for (const channel of data?.channelsCovered || []) {
    if (!schema.enums["discovery.channel"].includes(channel)) bad("的管道標記不正確");
  }
  walkKeys(data, (key) => {
    if (productForbidden.has(key.toLowerCase())) bad("含有不該出現的欄位 " + key);
  });
  return found;
}

function duplicateErrors(entries) {
  const found = [];
  const seen = new Map();
  for (const entry of entries) {
    const brand = normalizeToken(entry.data?.names?.brand);
    const name = normalizeToken(entry.data?.names?.productZh);
    if (!brand || !name) continue;
    const key = brand + "\n" + name;
    if (seen.has(key)) found.push("產品重複：" + entry.file + " 與 " + seen.get(key) + " 的品牌與品名相同");
    else seen.set(key, entry.file);
  }
  return found;
}

function checkVoteFiles() {
  const dir = path.join(root, "data", "votes");
  if (!fs.existsSync(dir)) return;
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".json"))) {
    const data = readJson(path.join(dir, file));
    const where = "data/votes/" + file;
    walkKeys(data, (key) => {
      if (voteForbidden.has(key.toLowerCase())) fail(where + " 含有身分欄位 " + key);
    });
    if (data && data.kind && !["product-scout-votes", "product-scout-vote-summary"].includes(data.kind)) {
      fail(where + " 的 kind 不正確");
    }
  }
}

function checkDocs() {
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  for (const needle of [
    "GitHub Pages",
    "Deploy from a branch",
    "/docs",
    "贊成",
    "docs/",
    "還沒有日報"
  ]) {
    if (!readme.includes(needle)) fail("README.md 缺少說明：" + needle);
  }
  const dossier = fs.readFileSync(path.join(root, "templates", "product-dossier.md"), "utf8");
  for (const needle of ["專利", "來源", "虛構", "配方", "價格", "買家秀", "buyer_review", "labelImage", "3 年", "待確認", "抖音", "蝦皮", "消費者口碑", "熱度數據", "行銷手法", "競品對照", "開發建議"]) {
    if (!dossier.includes(needle)) fail("卷宗範本缺少：" + needle);
  }
  const schemaMd = fs.readFileSync(path.join(root, "data", "SCHEMA.md"), "utf8");
  for (const needle of ["buyer_review", "labelImage", "買家秀", "配方", "市場洞察", "3 年"]) {
    if (!schemaMd.includes(needle)) fail("SCHEMA.md 缺少說明：" + needle);
  }
  if (!schema.enums["image.source"].includes("buyer_review") || !schema.enums["source.channel"].includes("buyer_review")) {
    fail("schema.json 應允許 buyer_review");
  }
  const html = fs.readFileSync(path.join(root, "docs", "index.html"), "utf8");
  for (const needle of ["catalog.js", "vote-model.js", "search-model.js", "app.js", "styles.css", "config.js", "zh-Hant"]) {
    if (!html.includes(needle)) fail("投票頁缺少：" + needle);
  }
  if (!html.includes('id="product-search"') || !html.includes("搜尋產品關鍵字")) {
    fail("投票頁缺少跨日期產品關鍵字搜尋");
  }
  const mineAt = html.indexOf('id="mine"');
  const searchAt = html.indexOf('id="product-search"');
  if (mineAt < 0 || searchAt < 0 || mineAt > searchAt || !html.includes("我贊成的") || !html.includes("我反對的")) {
    fail("投票頁應在搜尋列上方提供我贊成的與我反對的");
  }
  const app = fs.readFileSync(path.join(root, "docs", "app.js"), "utf8");
  if (!app.includes("SearchModel.search") || !app.includes("SearchModel.buildIndex")) {
    fail("投票頁搜尋應查全部日報，而不是只查目前選到的日期");
  }
  if (!app.includes("VoteModel.myVotes") || !app.includes("normalizeStored") || !app.includes("names.productZh") || !app.includes("names.brand")) {
    fail("我的投票紀錄應讀本機跨日期表態，並用品名與品牌");
  }
  for (const file of ["README.md", "docs/index.html", "docs/app.js", "data/SCHEMA.md", "templates/product-dossier.md", "CONTRIBUTING.md"]) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    if (text.includes("TFDA") || text.includes("tfda") || text.includes("文獻")) fail(file + " 不應再提到 TFDA 或文獻");
  }
  for (const heading of ["消費者口碑", "熱度數據", "行銷手法", "競品對照表", "劑型與包裝", "開發建議", "還沒有日報"]) {
    if (!app.includes(heading)) fail("投票頁缺少：" + heading);
  }
  for (const key of [
    ...schema.enums["discovery.channel"],
    ...schema.enums.formFactor,
    ...schema.enums["image.source"]
  ]) {
    if (!app.includes(key)) fail("投票頁缺少狀態碼 " + key);
  }
  if (!fs.existsSync(path.join(root, "LICENSE"))) fail("缺少 LICENSE");
  if (!fs.existsSync(path.join(root, "CONTRIBUTING.md"))) fail("缺少 CONTRIBUTING.md");
  const config = fs.readFileSync(path.join(root, "docs", "config.js"), "utf8");
  const formspreeFilled = /formspreeEndpoint:\s*"https:\/\/formspree\.io\/f\/(?!xxxxxxxx")[a-z0-9]+"/.test(config);
  const tallyFilled = /tallyEndpoint:\s*"https:\/\/script\.google\.com\/macros\/s\/(?!xxxxxxxx\/)[A-Za-z0-9_-]+\/exec"/.test(config);
  if (!/formspreeEndpoint:\s*""/.test(config) && !formspreeFilled) fail("formspreeEndpoint 應留空，或填已建立的 Formspree https 端點");
  if (!/tallyEndpoint:\s*""/.test(config) && !tallyFilled) fail("tallyEndpoint 應留空，或填已部署的 Apps Script https 端點");
  if (!/sheetEndpoint:\s*""/.test(config)) fail("sheetEndpoint 應保持空白");
  if (!/submitEndpoint:\s*""/.test(config)) fail("submitEndpoint 應保持空白");
  if (!/submitMode:\s*""/.test(config)) fail("submitMode 應保持空白");
  for (const needle of ["team-panel", "team-summary", "dock-team", "sync-note"]) {
    if (!html.includes(needle)) fail("投票頁缺少：" + needle);
  }
  if (html.includes("知道連結就能表態") || html.includes("不索取姓名")) {
    fail("投票頁不應再顯示頁首那句表態說明");
  }
  if (app.includes("day-note") || /banner\.append\([\s\S]{0,80}day\.notes/.test(app)) {
    fail("投票頁不應再顯示日報 notes");
  }
  if (html.includes("工作人員：合併多人投票") || html.includes('id="staff"') || html.includes("下載彙總 JSON")) {
    fail("投票頁不應再顯示合併多人投票");
  }
  if (app.includes("renderTray") || app.includes('id="staff"') || app.includes("$(\"staff\")")) {
    fail("投票頁腳本不應再合併多人投票");
  }
  for (const needle of ["tallyEndpoint", "formspreeEndpoint", "text/plain;charset=utf-8", "團隊累計", "ballotId"]) {
    if (!app.includes(needle)) fail("投票頁腳本缺少：" + needle);
  }
  if (!app.includes("配方") || !app.includes("市場洞察分析") || !app.includes("labelImage") || !app.includes("buyer_review")) {
    fail("投票頁卡片應呈現配方、市場洞察，以及買家秀成分標示");
  }
}

function checkCatalog() {
  const catalog = buildCatalog(loadRaw(root));
  const files = serializeCatalog(catalog);
  const jsonPath = path.join(root, "docs", "catalog.json");
  const jsPath = path.join(root, "docs", "catalog.js");
  if (!fs.existsSync(jsonPath) || !fs.existsSync(jsPath)) {
    fail("尚未產生 docs/catalog.json。請執行 node scripts/build-catalog.mjs");
    return;
  }
  if (fs.readFileSync(jsonPath, "utf8") !== files.json || fs.readFileSync(jsPath, "utf8") !== files.js) {
    fail("docs/catalog.json 與資料不一致。請執行 node scripts/build-catalog.mjs");
  }
  if (!files.js.includes("window.PRODUCT_CATALOG")) fail("目錄腳本應寫入 window.PRODUCT_CATALOG");
}

function assert(condition, message) {
  if (!condition) fail("投票邏輯：" + message);
}

function assertSearch(condition, message) {
  if (!condition) fail("產品搜尋：" + message);
}

function productFixture(id, extra) {
  return {
    id,
    names: {
      productZh: extra.productZh || id,
      productEn: extra.productEn || "",
      brand: extra.brand || "",
      variant: extra.variant || "",
      aliases: extra.aliases || []
    },
    vendor: { taiwanImporterOrDistributor: extra.taiwan || "" },
    formula: { keyIngredients: extra.ingredients || [] },
    claims: { claimedBenefits: extra.benefits || [] },
    sources: extra.sources || []
  };
}

function checkSearchModel() {
  const olderOnly = productFixture("older-root", {
    productZh: "只有舊日的根皮",
    productEn: "old root bark",
    brand: "OLDROOT",
    ingredients: [{ name: "Radix antiqua" }],
    benefits: ["睡眠品質（舊日才寫的句子）"],
    taiwan: "舊港行",
    sources: [{ title: "供應商", url: "https://supplier.example/secret-token-zzz", whatItContributes: "官網" }]
  });
  const creatine = productFixture("creapure-gummy", {
    productZh: "肌酸軟糖",
    productEn: "creatine gummy",
    brand: "Creapure",
    benefits: ["肌肉"],
    taiwan: "呈定企業有限公司"
  });
  const gaba = productFixture("pharmagaba-capsule", {
    productZh: "γ-胺基丁酸膠囊",
    productEn: "gamma-aminobutyric acid (GABA)",
    brand: "PharmaGABA",
    aliases: ["伽馬胺基丁酸"],
    benefits: ["放鬆與睡眠"],
    taiwan: "統園企業股份有限公司"
  });
  const renamed = productFixture("shared-berry", {
    productZh: "共用莓",
    productEn: "shared berry",
    benefits: ["新日沒有的關鍵字紫蘇醛"]
  });
  const renamedLater = productFixture("shared-berry", {
    productZh: "共用莓",
    productEn: "shared berry",
    benefits: ["新日效益"]
  });
  const index = SearchModel.buildIndex([
    { date: "2026-11-05", picks: [creatine, gaba, renamedLater] },
    { date: "2026-10-02", picks: [olderOnly, renamed] }
  ]);
  assertSearch(index.length === 5, "索引應含每一天的每一筆，不因目前選到哪一天而少算");
  assertSearch(SearchModel.search(index, "").length === 0, "空白關鍵字不應有建議");
  assertSearch(SearchModel.search(index, "   ").length === 0, "只有空白不應有建議");
  assertSearch(SearchModel.search(index, "不存在的詞").length === 0, "沒有命中時應是空陣列");
  const older = SearchModel.search(index, "只有舊日");
  assertSearch(older.length === 1 && older[0].id === "older-root" && older[0].date === "2026-10-02", "應找得到目前日期以外的產品");
  const brand = SearchModel.search(index, "creapure");
  assertSearch(brand.length === 1 && brand[0].id === "creapure-gummy", "品牌不分大小寫");
  const zh = SearchModel.search(index, "肌酸");
  assertSearch(zh.some((hit) => hit.id === "creapure-gummy"), "中文名要能對上");
  const ingredient = SearchModel.search(index, "Radix antiqua");
  assertSearch(ingredient.length === 1 && ingredient[0].id === "older-root", "成分名要能對上");
  const party = SearchModel.search(index, "呈定");
  assertSearch(party.length === 1 && party[0].id === "creapure-gummy" && party[0].snippet.indexOf("呈定") !== -1, "台灣關聯廠商要能對上，並在建議裡露出命中的句子");
  const benefit = SearchModel.search(index, "放鬆");
  assertSearch(benefit.length === 1 && benefit[0].id === "pharmagaba-capsule", "功效關鍵字要能對上");
  const alias = SearchModel.search(index, "伽馬胺基丁酸");
  assertSearch(alias.length === 1 && alias[0].id === "pharmagaba-capsule", "別名要能對上");
  assertSearch(SearchModel.search(index, "肌酸 GABA").length === 0, "多個詞應同時符合才列出");
  assertSearch(SearchModel.search(index, "secret-token-zzz").length === 0, "只出現在網址裡的字不應被當成產品內文");
  const bothDays = SearchModel.search(index, "共用莓");
  assertSearch(bothDays.length === 1 && bothDays[0].date === "2026-11-05" && bothDays[0].dates.join(",") === "2026-11-05,2026-10-02", "同一產品跨日只列一筆，並開啟較新的那天");
  const olderText = SearchModel.search(index, "紫蘇醛");
  assertSearch(olderText.length === 1 && olderText[0].id === "shared-berry" && olderText[0].date === "2026-10-02", "只有舊日內文命中時，應打開舊的那天");
  const fullwidth = SearchModel.search(index, "ＧＡＢＡ");
  assertSearch(fullwidth.some((hit) => hit.id === "pharmagaba-capsule"), "全形英數應與半形對上");
  const hidden = productFixture("hidden-note", { productZh: "乾淨品名" });
  hidden.tfda = { evidenceNotes: "不該被搜到的紫蘇醛查核" };
  hidden.literature = { note: "不該被搜到的文獻句子" };
  assertSearch(SearchModel.search(SearchModel.buildIndex([{ date: "2026-01-01", picks: [hidden] }]), "紫蘇醛").length === 0, "已移除欄位不應進搜尋");

  checkLiveCatalog();
}

function checkLiveCatalog() {
  const catalog = buildCatalog(loadRaw(root));
  const days = catalog.days;
  for (let i = 1; i < days.length; i += 1) {
    assertSearch(days[i - 1].date > days[i].date, "日報應由新到舊排列，且日期不重複");
  }
  const productIds = new Set(catalog.products.map((product) => product.id));
  const referenced = new Set();
  let pickCount = 0;
  for (const day of days) {
    const picks = Array.isArray(day.picks) ? day.picks : [];
    if (day.example === false) {
      assertSearch(picks.length === 5, day.date + " 正式日報應剛好 5 筆");
    }
    for (const pick of picks) {
      pickCount += 1;
      const id = pick && pick.id;
      assertSearch(Boolean(id) && productIds.has(id), day.date + " 引用了不存在的產品 " + (id || ""));
      if (id) referenced.add(id);
    }
  }
  assertSearch(
    catalog.products.length === referenced.size && catalog.products.every((product) => referenced.has(product.id)),
    "產品數應等於日報引用的不重複產品數"
  );
  const live = SearchModel.buildIndex(days);
  assertSearch(live.length === pickCount, "搜尋索引應涵蓋每一天的每一筆");
  for (const day of days) {
    for (const pick of day.picks || []) {
      assertSearch(
        live.some((entry) => entry.id === pick.id && entry.date === day.date),
        "搜尋索引應含 " + day.date + " 的 " + (pick && pick.id)
      );
    }
  }
  assertSearch(SearchModel.search(live, "極光莓").length === 0, "已刪除的練習產品不應被搜到");
  for (const day of days) {
    for (const pick of day.picks || []) {
      const name = pick && pick.names && pick.names.productZh;
      assertSearch(typeof name === "string" && name.trim() !== "", (pick && pick.id) + " 要有可搜尋的品名");
      if (typeof name !== "string" || !name.trim()) continue;
      const hit = SearchModel.search(live, name).find((item) => item.id === pick.id);
      const onThisDay = Boolean(hit && hit.dates && hit.dates.includes(day.date));
      assertSearch(onThisDay && hit.date >= day.date, day.date + " 的「" + name + "」要能被搜到，並開到當天或更新的日報");
    }
  }
}

function validReal(id = "sample-glow") {
  return {
    id,
    example: false,
    names: {
      productZh: "示例軟糖",
      productEn: "Sample Gummy",
      brand: "示例牌",
      formFactor: "gummy",
      variant: "60 粒"
    },
    vendor: { brandOwner: "示例公司", manufacturer: "未知", taiwanImporterOrDistributor: "待確認" },
    launch: {
      launchDate: "2026-10-01",
      launchDateBasis: "brand_pr",
      launchDateSources: ["https://brand.example/pr"],
      recencyStatus: "verified",
      isReformulation: false,
      originalLaunch: ""
    },
    trend: {
      whyTrending: "通路評價變多。",
      trendSignals: [{ platform: "shopee", url: "https://brand.example/shopee", signal: "月銷 300", observedDate: "2026-12-09" }]
    },
    market: {
      originCountry: "日本",
      availableInTaiwan: "yes",
      isImported: true,
      taiwanChannels: [{ platform: "momo", url: "https://brand.example/momo", price: 900, currency: "TWD", packSize: "60 粒" }]
    },
    price: { price: 900, currency: "TWD", packSize: "60 粒", servings: 30, pricePerServing: 30, priceNote: "標價" },
    formula: {
      fullIngredientList: "莓果粉、維生素C、明膠。",
      keyIngredients: [{ name: "莓果粉", brandedIngredient: "", amountPerServing: "200 mg" }],
      suggestedUsage: "每日 2 粒。",
      allergensOrWarnings: "含明膠。"
    },
    positioning: { targetAudience: "成人", mainSellingPoints: ["軟糖"], marketingAngle: "隨身補莓果。" },
    marketInsight: {
      analysis: "最近一個月通路討論變多。標價落在台灣軟糖的中間。和常見維生素軟糖的差別在口味。機會是劑型好理解，風險是宣稱還要再核。",
    },
    claims: { claimedBenefits: ["每日營養補充"], certifications: [], claimRiskNote: "" },
    patent: { status: "unknown", refs: [], note: "尚未查。" },
    reviews: {
      platforms: [{ platform: "momo", url: "https://brand.example/reviews", rating: "待確認", ratingCount: "待確認" }],
      commonPraise: ["待確認"],
      commonComplaints: ["待確認"],
      observedDate: "待確認"
    },
    popularity: {
      soldCount: { count: "待確認", platform: "momo", url: "" },
      discussionVolume: { summary: "待確認", source: "待確認" },
      rankings: [],
      observedDate: "2026-12-01"
    },
    marketing: {
      influencerCollabs: [],
      promotions: ["待確認"],
      adCreatives: [],
      keyMessaging: "待確認"
    },
    competitorTable: {
      rows: [
        { name: "示例軟糖", brand: "示例牌", keyIngredients: "莓果粉 200 mg", formFactor: "gummy", price: "TWD 900", pricePerServing: "TWD 30", url: "", isThisProduct: true },
        { name: "對照甲", brand: "甲牌", keyIngredients: "待確認", formFactor: "gummy", price: "待確認", pricePerServing: "待確認", url: "", isThisProduct: false },
        { name: "對照乙", brand: "乙牌", keyIngredients: "待確認", formFactor: "tablet", price: "待確認", pricePerServing: "待確認", url: "", isThisProduct: false }
      ]
    },
    packaging: {
      formFactor: "gummy",
      packSize: "60 粒",
      servings: "30",
      flavours: ["待確認"],
      variants: ["60 粒"],
      packagingNotes: "待確認",
      userExperience: "待確認"
    },
    devSuggestion: { suggestions: ["把含量寫清楚。", "價格對齊中價帶。"] },
    images: [{ url: "https://brand.example/label.jpg", localPath: "", caption: "成分標示", source: "buyer_review", labelImage: true }],
    sources: [
      { title: "品牌稿", url: "https://brand.example/pr", publisher: "示例牌", channel: "brand_pr", accessed: "2026-12-09", whatItContributes: "上市日" },
      { title: "買家秀", url: "https://brand.example/review", publisher: "通路", channel: "buyer_review", accessed: "2026-12-09", whatItContributes: "成分標示" }
    ],
    discovery: { channel: "social", scoutDate: "2026-12-09", notes: "從社群追到品牌稿。" }
  };
}

function expectIncludes(list, snippet, label) {
  if (!list.some((item) => item.includes(snippet))) fail("規則未攔下「" + label + "」：" + list.join(" | "));
}

function expectClean(list, label) {
  if (list.length) fail(label + "不該失敗：" + list.join(" | "));
}

function checkRuleFixtures() {
  const day = "2026-12-09";
  expectClean(evaluateProduct(validReal(), "sample-glow.json", { realDates: [day] }), "完整正式產品");
  assert(launchOk("2023-12-09", day) === true, "剛好 3 年前的日期應通過");
  assert(launchOk("2023-12-08", day) === false, "早於 3 年的日期應失敗");
  assert(launchOk("2023-12", day) === false, "只寫月份時以 1 日計算，跨出 3 年應失敗");
  assert(launchOk("2024-01", day) === true, "3 年內的月份應通過");
  assert(launchOk("2026-12", day) === true, "同一個月的月份精度應通過");
  assert(launchOk("2026-12-10", day) === false, "晚於日報的日期應失敗");
  const old = validReal();
  old.launch.launchDate = "2020-01-01";
  expectIncludes(evaluateProduct(old, "sample-glow.json", { realDates: [day] }), "3 年", "過舊上市日");
  const unverified = validReal();
  unverified.launch.recencyStatus = "unverified";
  expectIncludes(evaluateProduct(unverified, "sample-glow.json", { realDates: [day] }), "verified", "正式日報未核對");
  const draft = validReal();
  draft.launch.recencyStatus = "unverified";
  expectClean(evaluateProduct(draft, "sample-glow.json", { realDates: [] }), "尚未排進正式日報的未核對草稿");
  const positioning = validReal();
  positioning.positioning.targetAudience = "";
  expectIncludes(evaluateProduct(positioning, "sample-glow.json", { realDates: [day] }), "targetAudience", "缺少主打對象");
  const patent = validReal();
  patent.patent.status = "yes";
  patent.patent.refs = [];
  expectIncludes(evaluateProduct(patent, "sample-glow.json", { realDates: [day] }), "專利", "有專利卻沒出處");
  const noPatent = validReal();
  delete noPatent.patent;
  expectClean(evaluateProduct(noPatent, "sample-glow.json", { realDates: [day] }), "省略專利");
  const thinTable = validReal();
  thinTable.competitorTable.rows = thinTable.competitorTable.rows.slice(0, 1);
  expectIncludes(evaluateProduct(thinTable, "sample-glow.json", { realDates: [day] }), "至少再列 2", "競品不足");
  const shortIdeas = validReal();
  shortIdeas.devSuggestion.suggestions = ["只有一條。"];
  expectIncludes(evaluateProduct(shortIdeas, "sample-glow.json", { realDates: [day] }), "2 到 4", "開發建議太少");
  const removed = validReal();
  removed.tfda = { evidenceNotes: "不該留" };
  expectIncludes(evaluateProduct(removed, "sample-glow.json", { realDates: [day] }), "已移除欄位", "舊欄位");
  const priced = validReal();
  priced.price.pricePerServing = 1;
  expectIncludes(evaluateProduct(priced, "sample-glow.json", { realDates: [day] }), "每份價格", "每份價格算錯");
  const insight = validReal();
  insight.marketInsight.analysis = "只有一句。還有第二句。";
  expectIncludes(evaluateProduct(insight, "sample-glow.json", { realDates: [day] }), "3 到 6", "市場洞察句數");
  const image = validReal();
  image.images[0].source = "blog";
  expectIncludes(evaluateProduct(image, "sample-glow.json", { realDates: [day] }), "圖片來源", "不允許的圖片來源");
  const flag = validReal();
  flag.images[0].labelImage = "yes";
  expectIncludes(evaluateProduct(flag, "sample-glow.json", { realDates: [day] }), "labelImage", "成分標示旗標");
  const channel = validReal();
  channel.sources[1].channel = "blog";
  expectIncludes(evaluateProduct(channel, "sample-glow.json", { realDates: [day] }), "來源管道", "不允許的來源管道");
  const identity = validReal();
  identity.account = "staff-01";
  expectIncludes(evaluateProduct(identity, "sample-glow.json", { realDates: [day] }), "account", "產品檔不應有帳號欄");

  const products = new Map();
  for (const id of ["a-1", "b-2", "c-3", "d-4", "e-5"]) {
    const item = validReal(id);
    item.discovery.channel = id === "e-5" ? "news" : "social";
    products.set(id, item);
  }
  const mixed = {
    date: day,
    example: false,
    title: "正式",
    targetCount: 5,
    channelsCovered: ["social", "news"],
    notes: "",
    picks: ["a-1", "b-2", "c-3", "d-4", "e-5"]
  };
  expectClean(evaluateDay(mixed, day + ".json", products), "五筆且管道不同");
  const same = structuredClone(mixed);
  products.get("e-5").discovery.channel = "social";
  same.channelsCovered = ["social"];
  expectIncludes(evaluateDay(same, day + ".json", products), "同一個偵察管道", "五筆同一管道");
  const short = structuredClone(mixed);
  short.picks = ["a-1", "b-2", "c-3", "d-4"];
  expectIncludes(evaluateDay(short, day + ".json", products), "剛好 5", "正式日報筆數");
  const leaked = structuredClone(mixed);
  products.get("a-1").example = true;
  expectIncludes(evaluateDay(leaked, day + ".json", products), "虛構範例", "正式日報混入練習檔");
  const left = validReal("left-one");
  const right = validReal("right-two");
  right.names.productZh = "示例 軟糖";
  right.names.brand = "示例牌";
  expectIncludes(duplicateErrors([{ file: "left-one.json", data: left }, { file: "right-two.json", data: right }]), "產品重複", "同品牌同品名");
}

function checkIdentityKeys() {
  const date = "2026-12-09";
  const base = {
    kind: "product-scout-votes",
    version: 1,
    date,
    exportedAt: "2026-12-09T00:00:00.000Z",
    source: "browser-session",
    anonymous: true,
    votes: []
  };
  for (const key of ["name", "email", "account"]) {
    let rejected = false;
    try {
      const dump = Object.assign({}, base);
      dump[key] = "person";
      VoteModel.parseDump(dump);
    } catch {
      rejected = true;
    }
    assert(rejected, "含有 " + key + " 的投票檔應被拒絕");
  }
  const ballot = "11111111-1111-4111-8111-111111111111";
  for (const key of ["name", "email", "account"]) {
    const body = {
      kind: "product-scout-votes",
      date,
      ballotId: ballot,
      votes: []
    };
    body[key] = "person";
    let message = "";
    try {
      SheetTally.parseBallotPost(body);
    } catch (error) {
      message = error.message;
    }
    assert(message === "identity", "試算表應拒絕 " + key);
  }
}

function checkVoteModel() {
  const date = "2026-11-05";
  const ids = ["example-aurora-berry", "example-lumen-peptide"];
  let state = {};
  state = VoteModel.setNote(state, { date, productId: ids[0], note: "  先寫備註  ", now: "2026-11-05T00:00:00.000Z" });
  state = VoteModel.cast(state, { date, productId: ids[0], choice: "approve", now: "2026-11-05T00:01:00.000Z" });
  state = VoteModel.cast(state, { date, productId: ids[0], choice: "approve", now: "2026-11-05T00:02:00.000Z" });
  state = VoteModel.cast(state, { date, productId: ids[1], choice: "oppose", note: "劑量出處只有一份", now: "2026-11-05T00:03:00.000Z" });
  const dump = VoteModel.toDump(state, date, ids, "2026-11-05T00:04:00.000Z");
  assert(dump.votes.length === 2, "同一產品重複按贊成仍應只有一票");
  assert(dump.votes[0].note === "先寫備註", "先寫的備註要留到表態裡");
  assert(dump.votes[0].choice === "approve" && dump.votes[1].choice === "oppose", "贊成與反對都要留下");
  assert(dump.complete === true && dump.anonymous === true, "兩筆都表態時應標成完成且匿名");
  const tally = VoteModel.tally(state, date, ids);
  assert(tally.approve === 1 && tally.oppose === 1 && tally.voted === 2, "本機計數不對");
  const round = VoteModel.decodeShare(VoteModel.encodeShare(dump));
  assert(round.votes[1].note === "劑量出處只有一份", "分享碼要能還原備註");
  const other = VoteModel.parseDump(JSON.stringify({
    kind: "product-scout-votes",
    version: 1,
    date,
    exportedAt: "2026-11-05T01:00:00.000Z",
    source: "browser-session",
    anonymous: true,
    votes: [{ productId: ids[0], choice: "oppose", note: "", updatedAt: "2026-11-05T01:00:00.000Z" }]
  }));
  const merged = VoteModel.mergeDumps([dump, dump, other], ids, date);
  assert(merged.ballots === 2 && merged.duplicates === 1, "完全相同的檔案只能算一張票");
  assert(merged.results[0].approve === 1 && merged.results[0].oppose === 1, "彙總應同時計入贊成與反對");
  const long = VoteModel.normalizeNote("註".repeat(1200));
  assert(long.length === 1000, "備註應截斷在 1000 字");
  let rejected = false;
  try {
    VoteModel.parseDump({
      kind: "product-scout-votes",
      version: 1,
      date,
      exportedAt: "2026-11-05T01:00:00.000Z",
      source: "browser-session",
      anonymous: true,
      email: "person@example.com",
      votes: []
    });
  } catch {
    rejected = true;
  }
  assert(rejected, "含有電子郵件的投票檔應被拒絕");
  let badChoice = false;
  try {
    VoteModel.cast({}, { date, productId: ids[0], choice: "maybe" });
  } catch {
    badChoice = true;
  }
  assert(badChoice, "贊成與反對以外的值應被拒絕");

  let cross = {};
  cross = VoteModel.cast(cross, { date: "2026-11-05", productId: ids[0], choice: "approve", note: "  前後空白  ", now: "2026-11-05T00:00:00.000Z" });
  cross = VoteModel.cast(cross, { date: "2026-11-06", productId: ids[1], choice: "oppose", note: "另一天", now: "2026-11-06T00:00:00.000Z" });
  cross = VoteModel.setNote(cross, { date: "2026-11-07", productId: ids[0], note: "只有備註還沒表態", now: "2026-11-07T00:00:00.000Z" });
  const approved = VoteModel.myVotes(cross, "approve");
  const opposed = VoteModel.myVotes(cross, "oppose");
  assert(approved.length === 1 && approved[0].date === "2026-11-05" && approved[0].productId === ids[0], "我的贊成應跨日列出，且不含未表態");
  assert(approved[0].note === "前後空白", "清單上的備註要去掉前後空白，但不改儲存內容");
  assert(cross["2026-11-05"][ids[0]].note === "  前後空白  ", "讀清單不應改寫本機備註");
  assert(opposed.length === 1 && opposed[0].date === "2026-11-06" && opposed[0].note === "另一天", "我的反對應留下另一天的票");
  assert(VoteModel.myVotes(cross, "approve").every(function (row) { return row.date !== "2026-11-07"; }), "只寫備註、尚未表態的產品不進清單");
  assert(!VoteModel.storedNeedsMigration(cross), "正式的跨日物件不需要遷移");
  const roundTrip = VoteModel.normalizeStored(cross);
  assert(roundTrip["2026-11-05"][ids[0]].choice === "approve" && roundTrip["2026-11-06"][ids[1]].choice === "oppose", "正規化不應弄丟任一天的票");
  assert(roundTrip["2026-11-07"][ids[0]].note === "只有備註還沒表態" && !roundTrip["2026-11-07"][ids[0]].choice, "尚未表態的備註也要留著");
  cross = VoteModel.cast(cross, { date: "2026-11-05", productId: ids[0], choice: "oppose", note: "改投" });
  assert(VoteModel.myVotes(cross, "approve").length === 0, "改投後應離開贊成清單");
  assert(VoteModel.myVotes(cross, "oppose").some(function (row) { return row.date === "2026-11-05" && row.note === "改投"; }), "改投後應出現在反對清單");
  cross = VoteModel.clearDate(cross, "2026-11-06");
  assert(!VoteModel.myVotes(cross, "oppose").some(function (row) { return row.date === "2026-11-06"; }), "取消一天不應留下那天的票");
  assert(VoteModel.myVotes(cross, "oppose").some(function (row) { return row.date === "2026-11-05"; }), "取消一天不應清掉其他日期");

  const legacy = {
    "2026-11-05": [
      { productId: ids[0], choice: "approve", note: "舊陣列", updatedAt: "2026-11-05T00:00:00.000Z" }
    ],
    "2026-11-06": {
      [ids[1]]: { choice: "oppose", note: "新格式", updatedAt: "2026-11-06T00:00:00.000Z" }
    }
  };
  assert(VoteModel.storedNeedsMigration(legacy), "某一天存成陣列時應遷移");
  const lifted = VoteModel.normalizeStored(legacy);
  assert(lifted["2026-11-05"][ids[0]].choice === "approve" && lifted["2026-11-05"][ids[0]].note === "舊陣列", "舊陣列要折回同一天的產品");
  assert(lifted["2026-11-06"][ids[1]].choice === "oppose" && lifted["2026-11-06"][ids[1]].note === "新格式", "遷移時不能弄丟已經是新格式的另一天");
  assert(!VoteModel.storedNeedsMigration(lifted), "遷移後的物件應是正式形狀");
  const dumped = {
    kind: "product-scout-votes",
    version: 1,
    date: "2026-11-05",
    exportedAt: "2026-11-05T00:00:00.000Z",
    source: "browser-session",
    anonymous: true,
    votes: [{ productId: ids[0], choice: "oppose", note: "舊匯出", updatedAt: "2026-11-05T00:00:00.000Z" }],
    "2026-11-06": {
      [ids[1]]: { choice: "approve", note: "旁邊那天", updatedAt: "2026-11-06T00:00:00.000Z" }
    }
  };
  const fromDump = VoteModel.normalizeStored(dumped);
  assert(fromDump["2026-11-05"][ids[0]].note === "舊匯出" && fromDump["2026-11-06"][ids[1]].note === "旁邊那天", "單日匯出檔要併入，且不能蓋掉其他日期");
  const collision = VoteModel.normalizeStored({
    kind: "product-scout-votes",
    date: "2026-11-05",
    votes: [{ productId: ids[0], choice: "oppose", note: "舊匯出", updatedAt: "2026-11-05T00:00:00.000Z" }],
    "2026-11-05": {
      [ids[0]]: { choice: "approve", note: "以本機為準", updatedAt: "2026-11-05T02:00:00.000Z" }
    }
  });
  assert(collision["2026-11-05"][ids[0]].choice === "approve" && collision["2026-11-05"][ids[0]].note === "以本機為準", "同一天已有本機票時，不以舊匯出檔覆寫");
  const flat = {};
  flat[ids[0]] = { choice: "approve", note: "沒有日期鍵", updatedAt: "2026-11-05T03:00:00.000Z" };
  flat[ids[1]] = { choice: "oppose", note: "同筆舊檔", updatedAt: "2026-11-06T03:00:00.000Z" };
  assert(VoteModel.storedNeedsMigration(flat), "只有產品 id、沒有日期鍵的舊檔應遷移");
  const grouped = VoteModel.normalizeStored(flat);
  assert(grouped["2026-11-05"][ids[0]].choice === "approve" && grouped["2026-11-06"][ids[1]].choice === "oppose", "沒有日期鍵的舊檔應按表態時間歸到各日");
  const odd = { hello: 1 };
  assert(VoteModel.normalizeStored(odd) === odd && !VoteModel.storedNeedsMigration(odd), "看不懂的紀錄應原樣留下，不要清成空的");
}

function assertSheet(condition, message) {
  if (!condition) fail("試算表計票：" + message);
}

function sheetError(fn) {
  try {
    fn();
  } catch (error) {
    return error.message;
  }
  return "";
}

function markedBlock(source) {
  const startToken = "// tally-logic:start";
  const endToken = "// tally-logic:end";
  const start = source.indexOf(startToken);
  const end = source.indexOf(endToken);
  if (start < 0 || end < start) return "";
  return source.slice(start + startToken.length, end).replace(/\r\n/g, "\n").trim();
}

function applySheetPost(values, body, receivedAt) {
  const migrated = SheetTally.migrateLegacyValues(values);
  let nextValues = values;
  if (migrated.action === "write") nextValues = [SheetTally.SHEET_HEADERS.slice()];
  else if (migrated.action === "insertBallotId") nextValues = migrated.values;
  else if (migrated.action === "unknown") throw new Error("headers");
  const rows = SheetTally.upsertBallotRows(
    SheetTally.rowsFromSheetValues(nextValues).rows,
    SheetTally.parseBallotPost(body),
    receivedAt
  );
  return SheetTally.sheetValuesFromRows(rows);
}

function checkSheetTally() {
  const lib = markedBlock(fs.readFileSync(path.join(root, "scripts", "lib", "sheet-tally.js"), "utf8"));
  const gas = markedBlock(fs.readFileSync(path.join(root, "optional", "google-apps-script", "Code.gs"), "utf8"));
  assertSheet(lib.length > 0 && lib === gas, "Code.gs 的計票區塊必須與 scripts/lib/sheet-tally.js 相同");
  const code = fs.readFileSync(path.join(root, "optional", "google-apps-script", "Code.gs"), "utf8");
  for (const needle of ["function doGet", "function doPost", "text/plain", "任何人", "JSONP", "ballotId"]) {
    assertSheet(code.includes(needle), "Code.gs 缺少：" + needle);
  }
  assertSheet(code.includes('setNumberFormat("@")'), "寫入前應把 date 欄設成純文字，避免 YYYY-MM-DD 被轉成 Date");
  assertSheet(code.includes("Utilities.formatDate"), "讀回 date 欄應使用 Utilities.formatDate，而不是 toISOString 當日曆日");
  const app = fs.readFileSync(path.join(root, "docs", "app.js"), "utf8");
  const ballotLiteral = app.match(/const BALLOT_RE = (\/\^\[0-9a-f\].*\/i);/);
  assertSheet(ballotLiteral, "投票頁應有與試算表相同的票號格式");
  const ballotRe = eval(ballotLiteral[1]);
  const first = "11111111-1111-4111-8111-111111111111";
  const second = "22222222-2222-4222-8222-222222222222";
  assertSheet(ballotRe.test(first) && SheetTally.isBallotId(first), "票號格式應接受 UUID");
  assertSheet(!SheetTally.isBallotId("person@example.com"), "票號不應接受信箱");
  assertSheet(sheetError(() => SheetTally.parseBallotPost({
    kind: "product-scout-votes",
    date: "2026-11-05",
    ballotId: first,
    email: "person@example.com",
    votes: []
  })) === "identity", "含有電子郵件欄位的選票應被拒絕");
  assertSheet(sheetError(() => SheetTally.parseBallotPost({
    kind: "product-scout-votes",
    date: "2026-02-31",
    ballotId: first,
    votes: []
  })) === "date", "不存在的日期應被拒絕");
  assertSheet(sheetError(() => SheetTally.parseBallotPost({
    kind: "other",
    date: "2026-11-05",
    ballotId: first,
    votes: []
  })) === "kind", "其他 kind 應被拒絕");

  const berry = "example-aurora-berry";
  const peptide = "example-lumen-peptide";
  const longNote = "註".repeat(1200);
  let values = applySheetPost([], {
    kind: "product-scout-votes",
    date: "2026-11-05",
    ballotId: first.toUpperCase(),
    version: 1,
    votes: [
      { productId: berry, choice: "approve", note: "  先觀察  ", updatedAt: "2026-11-05T00:00:00.000Z" },
      { productId: peptide, choice: "oppose", note: longNote }
    ]
  }, "2026-11-05T00:00:00.000Z");
  let rows = SheetTally.rowsFromSheetValues(values).rows;
  assertSheet(rows.length === 2, "第一張票應寫入兩列");
  assertSheet(rows[0].ballotId === first && rows[0].note === "先觀察", "票號要轉成小寫，備註要去掉前後空白");
  assertSheet(rows[1].note.length === 1000, "備註應截斷在 1000 字");
  values = applySheetPost(values, {
    kind: "product-scout-votes",
    date: "2026-11-05",
    ballotId: first,
    votes: [{ productId: berry, choice: "oppose", note: "改票" }]
  }, "2026-11-05T01:00:00.000Z");
  rows = SheetTally.rowsFromSheetValues(values).rows;
  assertSheet(rows.length === 1 && rows[0].choice === "oppose" && rows[0].productId === berry, "改票應覆寫，並拿掉這次沒再投的產品");
  values = applySheetPost(values, SheetTally.buildCloudBallot("2026-11-04", first, [
    { productId: berry, choice: "approve", note: "" }
  ]), "2026-11-05T02:00:00.000Z");
  values = applySheetPost(values, SheetTally.buildCloudBallot("2026-11-05", second, [
    { productId: berry, choice: "approve", note: "第二張" },
    { productId: peptide, choice: "approve", note: "第二張" }
  ]), "2026-11-05T03:00:00.000Z");
  rows = SheetTally.rowsFromSheetValues(values).rows;
  assertSheet(rows.length === 4, "另一天與另一張票都要留下");
  const tally = SheetTally.tallySheetRows(rows, "2026-11-05");
  assertSheet(tally.ok === true && tally.ballots === 2, "同一天應有兩張匿名票");
  const berryRow = tally.results.find((row) => row.productId === berry);
  const peptideRow = tally.results.find((row) => row.productId === peptide);
  assertSheet(berryRow.approve === 1 && berryRow.oppose === 1, "同一產品的兩張票要各算一次");
  assertSheet(peptideRow.approve === 1 && peptideRow.oppose === 0, "沒再投的產品不應留下舊的反對");
  assertSheet(berryRow.notes.join(" / ") === "改票 / 第二張", "備註要來自每張票的最新選擇");
  assertSheet(!JSON.stringify(tally).includes(first) && !JSON.stringify(tally).includes(second), "公開計票不應含票號");
  const duplicated = rows.concat([{
    receivedAt: "2026-11-05T04:00:00.000Z",
    ballotId: second,
    date: "2026-11-05",
    productId: berry,
    choice: "oppose",
    note: "較新的一列"
  }]);
  const latest = SheetTally.tallySheetRows(duplicated, "2026-11-05");
  const latestBerry = latest.results.find((row) => row.productId === berry);
  assertSheet(latestBerry.approve === 0 && latestBerry.oppose === 2, "同一張票的重複列只算最新的選擇");
  assertSheet(latestBerry.notes.includes("較新的一列") && !latestBerry.notes.includes("第二張"), "舊備註不應和較新的一列一起計算");
  assertSheet(latest.ballots === 2, "重複列不應把同一張票算成兩張");
  const cleared = SheetTally.upsertBallotRows(rows, SheetTally.parseBallotPost(
    SheetTally.buildCloudBallot("2026-11-05", second, [])
  ), "2026-11-05T05:00:00.000Z");
  const afterClear = SheetTally.tallySheetRows(cleared, "2026-11-05");
  assertSheet(afterClear.ballots === 1 && afterClear.results.length === 1, "送出空票應從這一天拿掉該票號");
  const legacyValues = [
    ["receivedAt", "date", "productId", "choice", "note", ""],
    ["2026-11-05T00:00:00.000Z", "2026-11-05", berry, "approve", "舊資料"],
    [new Date("2026-11-05T00:30:00.000Z"), "2026-11-05", peptide, "oppose", "日期物件"]
  ];
  assertSheet(SheetTally.headerMigration(legacyValues[0]).action === "insertBallotId", "舊版五欄應補上票號欄");
  const migrated = SheetTally.migrateLegacyValues(legacyValues);
  const legacyRows = SheetTally.rowsFromSheetValues(migrated.values).rows;
  assertSheet(legacyRows[0].ballotId === "" && legacyRows[1].receivedAt === "2026-11-05T00:30:00.000Z", "舊列遷移後要保留內容，並把日期儲存格轉成文字");
  const legacyTally = SheetTally.tallySheetRows(legacyRows, "2026-11-05");
  assertSheet(legacyTally.ballots === 2 && legacyTally.results[0].approve === 1, "沒有票號的舊列仍要各自計入");
  const taipeiMidnight = new Date("2026-11-04T16:00:00.000Z");
  const marchFirst = new Date("2026-02-28T16:00:00.000Z");
  assertSheet(taipeiMidnight.toISOString().slice(0, 10) === "2026-11-04", "這個 Date 的 toISOString 日曆日落在前一天，用來抓住時區錯位");
  const dateObjectValues = [
    ["receivedAt", "ballotId", "date", "productId", "choice", "note"],
    [new Date("2026-11-05T01:23:45.000Z"), first, taipeiMidnight, berry, "approve", "日曆日"],
    ["2026-11-05T02:00:00.000Z", second, "2026-11-05", peptide, "oppose", "仍是文字"]
  ];
  const dateObjectRows = SheetTally.rowsFromSheetValues(dateObjectValues).rows;
  assertSheet(dateObjectRows[0].date === "2026-11-05", "試算表把 date 存成 Date 時，讀回應是 Asia/Taipei 的 YYYY-MM-DD");
  assertSheet(dateObjectRows[0].receivedAt === "2026-11-05T01:23:45.000Z", "receivedAt 的 Date 仍轉成 ISO，不改成日曆日");
  assertSheet(dateObjectRows[1].date === "2026-11-05", "本來就是文字的 date 維持 YYYY-MM-DD");
  const dateObjectTally = SheetTally.tallySheetRows(dateObjectRows, "2026-11-05");
  assertSheet(dateObjectTally.ballots === 2, "Date 讀回仍能計到票");
  const dateObjectBerry = dateObjectTally.results.find((row) => row.productId === berry);
  const dateObjectPeptide = dateObjectTally.results.find((row) => row.productId === peptide);
  assertSheet(dateObjectBerry && dateObjectBerry.approve === 1 && dateObjectBerry.oppose === 0, "Date 那一列的贊成要算進去");
  assertSheet(dateObjectPeptide && dateObjectPeptide.oppose === 1, "同一批讀回的文字日期也要計入");
  assertSheet(SheetTally.tallySheetRows(dateObjectRows, "2026-11-04").ballots === 0, "不應把台北午夜算成前一個 UTC 日");
  const marchValues = [
    ["receivedAt", "ballotId", "date", "productId", "choice", "note"],
    ["2026-03-01T00:00:00.000Z", first, marchFirst, berry, "oppose", "跨月"]
  ];
  const marchRows = SheetTally.rowsFromSheetValues(marchValues).rows;
  assertSheet(marchRows[0].date === "2026-03-01", "月初的台北午夜不應被讀成前一個月");
  assertSheet(SheetTally.tallySheetRows(marchRows, "2026-03-01").ballots === 1, "跨月的 Date 讀回仍要計到票");
  const legacyDateObject = [
    ["receivedAt", "date", "productId", "choice", "note"],
    [new Date("2026-11-05T00:30:00.000Z"), taipeiMidnight, berry, "approve", "舊日期物件"]
  ];
  const legacyDateRows = SheetTally.rowsFromSheetValues(SheetTally.migrateLegacyValues(legacyDateObject).values).rows;
  assertSheet(legacyDateRows[0].date === "2026-11-05", "舊版日期欄若被試算表存成 Date，遷移後仍應是 YYYY-MM-DD");
  assertSheet(SheetTally.tallySheetRows(legacyDateRows, "2026-11-05").ballots === 1, "舊版 Date 日期遷移後仍要計到票");
  const formatParts = (value, timeZone) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(value);
    const map = {};
    parts.forEach((part) => {
      if (part.type === "year" || part.type === "month" || part.type === "day") map[part.type] = part.value;
    });
    return map.year + "-" + map.month + "-" + map.day;
  };
  let seenZone = "";
  global.Utilities = {
    formatDate(value, timeZone, format) {
      seenZone = timeZone;
      if (format !== "yyyy-MM-dd") throw new Error("format");
      return formatParts(value, timeZone);
    }
  };
  try {
    let viaUtilities = SheetTally.rowsFromSheetValues(dateObjectValues).rows;
    assertSheet(seenZone === "Asia/Taipei" && viaUtilities[0].date === "2026-11-05", "沒有試算表時區時，用 Asia/Taipei 的 Utilities.formatDate");
    assertSheet(viaUtilities[0].receivedAt === "2026-11-05T01:23:45.000Z", "Utilities.formatDate 不應用在 receivedAt");
    assertSheet(SheetTally.tallySheetRows(viaUtilities, "2026-11-05").ballots === 2, "Utilities.formatDate 讀回仍能計到票");
    global.SpreadsheetApp = {
      getActiveSpreadsheet() {
        return { getSpreadsheetTimeZone: () => "Asia/Tokyo" };
      }
    };
    seenZone = "";
    viaUtilities = SheetTally.rowsFromSheetValues(dateObjectValues).rows;
    assertSheet(seenZone === "Asia/Tokyo" && viaUtilities[0].date === "2026-11-05", "有試算表時區時，formatDate 應使用該時區");
    assertSheet(SheetTally.tallySheetRows(viaUtilities, "2026-11-05").ballots === 2, "試算表時區讀回的 Date 仍要計到票");
  } finally {
    delete global.Utilities;
    delete global.SpreadsheetApp;
  }
  assertSheet(SheetTally.headerMigration(["receivedAt", "ballotId", "date", "productId", "choice", "note", ""]).action === "ready", "結尾空白欄不應被當成未知表頭");
  assertSheet(SheetTally.headerMigration(["receivedAt", "email"]).action === "unknown", "不認得的表頭不應覆寫");
  assertSheet(sheetError(() => SheetTally.parseBallotPost(SheetTally.buildCloudBallot("2026-11-05", first, [
    { productId: berry, choice: "approve", note: "" },
    { productId: berry, choice: "oppose", note: "" }
  ]))) === "product", "同一份選票不應對同一產品投兩次");
  const round = SheetTally.sheetValuesFromRows(SheetTally.rowsFromSheetValues(values).rows);
  assertSheet(JSON.stringify(round) === JSON.stringify(values), "寫回試算表再讀出應得到同一批列");
  const echo = "https://script.googleusercontent.com/macros/echo?user_content_key=abc";
  const redirect = SheetTally.gasRedirectAction(302, echo);
  assertSheet(redirect.action === "get-echo" && redirect.url === echo, "302 應改以 GET 讀 echo 網址");
  assertSheet(SheetTally.gasRedirectAction(200, echo).action === "read", "200 應直接讀本文");
  assertSheet(SheetTally.gasRedirectAction(302, "").action === "read", "沒有 Location 時不應另發請求");
  assertSheet(SheetTally.gasRedirectAction(0, echo).action === "read", "不透明轉址沒有可讀的 Location");
  const appSource = fs.readFileSync(path.join(root, "docs", "app.js"), "utf8");
  const libSource = fs.readFileSync(path.join(root, "scripts", "lib", "sheet-tally.js"), "utf8");
  assertSheet(appSource.includes('action: "get-echo"') && libSource.includes('action: "get-echo"'), "投票頁要實作 echo GET");
  assertSheet(appSource.includes('redirect: "follow"'), "投票頁的 Apps Script 請求要跟隨 302");
  assertSheet(functionBody(appSource, "gasRedirectAction") === functionBody(libSource, "gasRedirectAction"), "投票頁與測試用的轉址判斷必須相同");
}

function functionBody(source, name) {
  const token = "function " + name;
  const start = source.indexOf(token);
  if (start < 0) return "";
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1).replace(/\r\n/g, "\n").trim();
    }
  }
  return "";
}

const raw = loadRaw(root);
const productsById = new Map();
const realDatesById = new Map();
for (const entry of raw.days) {
  if (entry.data?.example === false) {
    for (const id of entry.data.picks || []) {
      if (!realDatesById.has(id)) realDatesById.set(id, []);
      realDatesById.get(id).push(entry.data.date);
    }
  }
}
for (const entry of raw.products) {
  for (const message of evaluateProduct(entry.data, entry.file, { realDates: realDatesById.get(entry.data?.id) || [] })) {
    fail(message);
  }
  if (entry.data?.id) {
    if (productsById.has(entry.data.id)) fail("產品 id 重複：" + entry.data.id);
    productsById.set(entry.data.id, entry.data);
  }
}
for (const message of duplicateErrors(raw.products)) fail(message);
for (const entry of raw.days) {
  for (const message of evaluateDay(entry.data, entry.file, productsById)) fail(message);
}
if (raw.products.some((entry) => entry.data?.id === "example-aurora-glow" || entry.file === "example-aurora-glow.json")) {
  fail("練習產品 example-aurora-glow 應刪除");
}
checkVoteFiles();
checkDocs();
checkSearchModel();
checkVoteModel();
checkSheetTally();
checkIdentityKeys();
checkRuleFixtures();
checkCatalog();

if (errors.length) {
  for (const error of errors) console.error("ERROR " + error);
  console.error(errors.length + " 項檢查沒過");
  process.exit(1);
}
console.log("ok", raw.products.length, "products,", raw.days.length, "days, vote model");
