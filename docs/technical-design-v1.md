# WordPark 技术设计 v1

**结论**：P0 采用 Next 16 静态导出 `out/` + 同源 Hono Worker。Worker 只提供只读 `/api/catalog` 与 `/api/audio/:key`，D1 存内容元数据，R2 存预生成 MP3；学生进度只存 IndexedDB。无登录、管理端、租户、云同步、运行时 LLM/TTS、PWA 或离线承诺。

## 范围与边界
- 单家庭、单孩子；内容线下维护后由脚本导入 D1/R2，线上只读。
- 页面固定为 `/`、`/unit?id=`、`/practice?unit=`、`/practice?word=`、`/practice/result`、`/exam?unit=`、`/exam/result`、`/words`、`/park`。
- `/practice` 的 `unit` 与 `word` 必须二选一；结果页用内存结果，刷新/直开回 `/unit?id=<unit>` 或 `/`。
- 1280×800 是唯一设计基线；1920×1200 只验证同一版式居中、无溢出、不放大。
- 已验证：当前 `/`、`/admin` 均为客户端组件，旧数据在 IndexedDB；旧 `/api/words`、`/api/tts` 走 OpenAI SDK 且无鉴权/数据库；仓库无 wrangler 配置。
- 未验证：Next 静态导出与当前 `cacheComponents` 的兼容性、Cloudflare 中国访问、真实 D1/R2、Android 平板、真实音频 Range。

## 目录结构
```text
src/app/{page.tsx,unit/page.tsx,practice/page.tsx,practice/result/page.tsx,
         exam/page.tsx,exam/result/page.tsx,words/page.tsx,park/page.tsx}
src/components/                 # 顶栏、Unit 行、花圃、练习/考试面板、结果页
src/lib/catalog/{types.ts,api.ts,signature.ts}
src/lib/progress/{db.ts,schema.ts,reconcile.ts,selectors.ts}
src/lib/session/{practice.ts,exam.ts}   # 仅内存，不持久化
worker/{index.ts,catalog.ts,audio.ts}   # Hono，只读
db/migrations/0001_init.sql
content/{catalog.json,audio/}           # 真实线下内容，不打包进前端
demo/{catalog.json,audio/}              # 演示内容，仅 demo server 读取
scripts/{demo-server.mjs,validate-catalog.ts,seed-d1.ts}
public/assets/{fonts,sfx,svg}
wrangler.jsonc
```
- 删除或替换旧 `src/app/admin`、`src/app/api/{words,tts}`、`src/server/openai-service.ts`、旧 admin/词卡/IndexedDB 实现；`word-input.ts` 的规范化逻辑可迁移到 catalog 校验。

## API 契约
```text
GET /api/catalog
200 {
  "version": "catalog-v1",
  "units": [{
    "id": "unit-01", "title": "Unit 01", "sortOrder": 1,
    "words": [{
      "id": "w_apple", "word": "apple", "meaning": "n. 苹果",
      "phonetic": "ˈæpəl" | null, "example": "I eat an apple." | null,
      "audioKey": "<64位小写hex>" | null, "sortOrder": 1
    }]
  }]
}
GET /api/audio/:key
200 audio/mpeg；206 Range；404 {error:{code:"AUDIO_NOT_FOUND"}}；400 {error:{code:"INVALID_AUDIO_KEY"}}
```
- `units` 与 `words` 按 `sortOrder` 升序；`meaning` 为“词性 + 中文释义”合并串，非空；英文全局唯一。
- `/api/catalog` 使用 `Cache-Control: no-store`；音频 key 不可变，使用 `public,max-age=31536000,immutable`、`ETag`、`Accept-Ranges`、`Content-Length`。
- 无 POST、无鉴权、无 CORS（生产同源）；所有错误返回统一 JSON，客户端不得用假数据兜底。

## D1 表结构
```sql
PRAGMA foreign_keys = ON;
CREATE TABLE units (
  id TEXT PRIMARY KEY, title TEXT NOT NULL,
  sort_order INTEGER NOT NULL UNIQUE CHECK (sort_order BETWEEN 1 AND 8)
);
CREATE TABLE audio_assets (
  key TEXT PRIMARY KEY CHECK (length(key)=64 AND key NOT GLOB '*[^0-9a-f]*'),
  r2_key TEXT NOT NULL UNIQUE, mime TEXT NOT NULL DEFAULT 'audio/mpeg',
  bytes INTEGER NOT NULL CHECK (bytes > 0), etag TEXT
);
CREATE TABLE words (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  word TEXT NOT NULL,
  word_key TEXT NOT NULL UNIQUE,
  meaning TEXT NOT NULL,
  phonetic TEXT, example TEXT,
  audio_key TEXT REFERENCES audio_assets(key),
  sort_order INTEGER NOT NULL CHECK (sort_order BETWEEN 1 AND 10),
  UNIQUE (unit_id, sort_order)
);
CREATE INDEX words_unit_order_idx ON words(unit_id, sort_order);
CREATE INDEX words_audio_key_idx ON words(audio_key);
```
- `word_key` = 去首尾空白、折叠空格、弯撇号转直撇号、转小写；唯一约束保证英文全局唯一。
- 无 tenant/family 字段；单家庭边界由部署实例承担。

## R2 与 wrangler
- R2 key：`audio/v1/{audioKey}.mp3`；`audioKey` 由离线脚本按 `v1\nword\nmodel\nvoice\nformat` 计算 SHA-256，内容寻址，可安全长期缓存。
- `wrangler.jsonc` 要点：`main: "worker/index.ts"`；`assets.directory: "./out"`；`assets.binding: "ASSETS"`；`assets.run_worker_first: ["/api/*"]`；`assets.not_found_handling: "404-page"`；绑定 `DB`（D1）与 `AUDIO`（R2）；`routes: [{pattern:"word.20150212.xyz",custom_domain:true}]`；`workers_dev:false`；`observability.enabled:true`。
- Worker 只挂 `/api/*`；静态页面与字体/音效由 Assets 直出。`/api/audio/:key` 用 R2 `get(key,{range})` 流式返回，不把 MP3 读成 base64。

## Next 静态导出
- `next.config.ts` 改为 `output: "export"`、`trailingSlash: true`；移除 `cacheComponents`、`partialPrefetching` 和全部 `src/app/api` 路由。图片使用 `images.unoptimized: true`（若用到 `next/image`）。
- 所有查询参数只由客户端读取：`useSearchParams()` 放在叶子客户端组件，并用 `<Suspense fallback={稳定骨架}>` 包裹；不得在 Server Component 读 `searchParams`。静态导出时 query 只在 hydration 后可用，首屏必须有稳定骨架。
- 路由映射：`/unit?id=` 详情；`/practice?unit=` 或 `?word=` 开始练习；`/practice/result?unit=` 仅读内存；`/exam?unit=` 开始考试；`/exam/result?unit=` 仅读内存。参数缺失/未知 ID 显示错误态，不自动挑 Unit。
- 练习/考试轮次、结算结果只存 React 内存；切换 SPA 路由保留，刷新即丢失。`/practice/result`、`/exam/result` 无内存结果时回对应 Unit 并提示重新开始。

## IndexedDB
```text
DB: wordpark-progress, version 1
settings: keyPath "key"   {key:"sound", value:"on"|"off"} | {key:"schemaVersion", value:1}
units:    keyPath "unitId" {unitId, structureSig, bestScore:null|0..100, passed:boolean, completed:boolean}
words:    keyPath "wordId" {wordId, unitId, status:"unseen"|"practiced"|"wrong", spellingSig, updatedAt}
index:    words.unitId
```
- 只存进度、最高分、通过/完成锁、声音和签名；不缓存 catalog、释义、音频或轮次。
- 读取失败：显示持久错误条，禁用练习/考试，绝不以空状态覆盖旧数据。写入失败：保留当前揭晓，禁用“下一个词/查看结果”，提供重试；不得先显示“已保存”。

## 结构签名与状态迁移
```text
canonical = "v1\n" + unit.id + "\n" +
  words.map(w => `${w.id}\t${w.word.trim()}`)
       .sort((a,b) => a < b ? -1 : a > b ? 1 : 0).join("\n")
structureSig = "sig:v1:" + hex(SHA-256(UTF-8(canonical)))
spellingSig  = "wsig:v1:" + hex(SHA-256(UTF-8(`${word.id}\n${word.word.trim()}`)))
```
- 不纳入 title、meaning、phonetic、example、audioKey、sortOrder；增删词、改英文拼写或改 word id 会变。排序不改变签名。
- 启动顺序：先取 catalog（失败即错误页，不回退旧内容）→ 打开 DB → 按 unit 对账。
- 新 Unit：初始化 `bestScore=null,passed=false,completed=false`；签名相同：保留；签名变化：清空该 Unit 的最高分/通过/完成锁，删除已消失词；`spellingSig` 相同的词保留状态，变化或新词重置为 `unseen`；删除 catalog 中不存在的 Unit/词记录。
- 完成锁只置真：全部词为 `practiced` 且 `passed`。之后普通练习变错不撤销；只有结构签名变化才重置。
- 练习完成：有错误键 → `wrong`，无错误键 → `practiced`；提示不算错。考试答错 → `wrong`；答对不改状态。考试整轮结束才写最高分与累计通过（`score>=80`）。

## Demo 与生产隔离
- `npm run demo`：`next build` 后启动 `scripts/demo-server.mjs`，同时服务 `out/`、`/api/catalog`、`/api/audio/:key`；catalog 来自 `demo/catalog.json`，音频来自 `demo/audio/*.mp3`，无需 Cloudflare 账号。
- `npm run dev:demo`：demo API + `next dev`，`NEXT_PUBLIC_API_BASE=http://127.0.0.1:8788`；demo server 仅对 localhost 开 CORS。
- 生产构建必须为空 API base；`prebuild` 脚本拒绝 `NEXT_PUBLIC_API_BASE` 或 `DEMO_MODE`，并检查 `out/` 不含 `demo/` 引用。生产 Worker 只读 D1/R2，`demo/` 不在 `public/`，`src` 不 import。
- `content/` 是真实内容源；`npm run seed:remote` 校验后写 D1、上传 R2。内容变更即重新生成受影响的 `audioKey`。

## 测试与部署
- 单元：签名黄金用例（增删/拼写变化失效，改释义/音频/排序不变）；状态迁移；练习/考试状态规则；最高分/通过/完成锁；query 参数校验；catalog/audio 契约。
- 集成：`wrangler dev` 本地或远程冒烟 `/api/catalog`、音频 200/404/Range；Playwright 用 demo server 跑全部路由、刷新结果页、IndexedDB 写入失败注入、1280×800 与 1920×1200 无溢出。
- 构建守卫：生产 `out/` 无 admin/旧 API/demo 文案；客户端网络与 bundle 无密钥；无 `/api/words`、`/api/tts`。
- 部署：`npm ci` → `npm run validate:content` → `wrangler d1 create wordpark` → `wrangler r2 bucket create wordpark-audio` → `wrangler d1 migrations apply wordpark --remote` → `npm run seed:remote` → `npm run build` → `wrangler deploy`。首次创建后把 `database_id` 写入 `wrangler.jsonc`。
- 上线验收：`curl -I https://word.20150212.xyz/` 200；`/api/catalog` 返回真实 D1 数据；音频 200/206；断网不显示假 catalog；刷新结果页回 Unit；旧 admin 路径 404。
- 未验证项：静态导出构建、`useSearchParams` 的 Suspense 表现、真实 D1/R2 绑定、Cloudflare 中国访问延迟、Android Chrome 触控与音频策略、1280/1920 实际渲染；本文件未改 `src`。
