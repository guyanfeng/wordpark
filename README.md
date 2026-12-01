# WordPark · 单词公园

WordPark 是单家庭使用的英语拼写练习站。内容在发布前线下维护，运行时只读：

- Next 16 静态导出 `out/`
- Cloudflare Worker 提供 `GET /api/catalog` 与 `GET /api/audio/:key`
- D1 保存 Unit、词条和音频元数据
- R2 保存预生成的 MP3
- 学生进度、最高分和声音开关只保存在当前浏览器 IndexedDB

没有管理端、登录、云同步、运行时 LLM/TTS 或演示数据兜底。

## 本地运行

```bash
npm ci
npm run dev
```

打开 `http://localhost:3000`。`npm run dev` 会同时启动：

- demo API：`http://127.0.0.1:8788`，读取 `demo/catalog.json` 和 `demo/audio/`
- Next dev：`http://localhost:3000`，自动注入 `NEXT_PUBLIC_API_BASE=http://127.0.0.1:8788`

停止时 Ctrl+C 会同时清理两个进程。

预览生产式静态导出与同源 demo API：

```bash
npm run demo
```

构建完成后打开 `http://127.0.0.1:8788`。`npm run preview` 只启动已构建的 `out/` 与 demo API，不重新构建。

## 内容维护

真实内容位于 `content/catalog.json` 与 `content/audio/`。当前 `catalog.json` 是空模板；demo 内容只用于本地演示，不会进入生产构建。

词条格式：

```json
{
  "id": "w_apple",
  "word": "apple",
  "meaning": "n. 苹果",
  "phonetic": "ˈæpəl",
  "example": "I eat an apple.",
  "audioKey": "64 位小写十六进制 SHA-256",
  "sortOrder": 1
}
```

- `id` 全局唯一；`word` 英文全局唯一，不区分大小写。
- `meaning` 必填，使用“词性 + 中文释义”的合并串。
- `phonetic`、`example`、`audioKey` 可为 `null`；缺失时前端不渲染对应内容。
- Unit 的 `sortOrder` 为 1–8，词的 `sortOrder` 为 1–10，同一层内不可重复。
- 音频只读英文单词本身，不做浏览器内生成。

`audioKey` 是最终 MP3 字节的 SHA-256。推荐直接把文件命名为哈希值：

```bash
shasum -a 256 recording.mp3
# 将 recording.mp3 重命名为上一步输出的 64 位哈希.mp3，放进 content/audio/
```

校验内容与音频哈希：

```bash
npm run validate:content
# 或指定文件与音频目录
npx tsx scripts/validate-content.ts path/to/catalog.json --audio-dir path/to/audio
```

发布顺序固定为：完整校验 catalog → 上传缺失的音频到 R2 → 用单个 SQL 文件原子替换 D1。先干跑：

```bash
npm run seed:dry
```

## 测试

```bash
npm run typecheck
npm run lint
npm run test
npm run test:e2e
```

单元测试使用 `fake-indexeddb` 覆盖 catalog 校验/签名、进度事务与结果页内存态。demo API 可直接用 curl 检查：

```bash
curl -i http://127.0.0.1:8788/api/catalog
curl -i -H 'Range: bytes=0-9' http://127.0.0.1:8788/api/audio/<audioKey>
```

## Cloudflare 部署

首次部署：

```bash
npm ci
npx wrangler login
npx wrangler d1 create wordpark
npx wrangler r2 bucket create wordpark-audio
```

把 `wrangler.jsonc` 中 `database_id` 的占位值替换为创建 D1 后返回的 ID。然后执行迁移、发布内容和构建：

```bash
npx wrangler d1 migrations apply wordpark --remote
npm run validate:content
npm run seed:dry
npm run seed:remote
npm run build
npm run deploy
```

`npm run seed:remote` 只支持联网 Cloudflare；`npm run seed:local` 使用 Wrangler 本地 D1/R2，用于离线流程验证。R2 对象键为 `audio/v1/<audioKey>.mp3`，内容寻址，可长期缓存。

`wrangler.jsonc` 已配置：

- `out/` 作为静态 Assets
- `/api/*` 先交给 Worker
- D1 绑定 `DB`，迁移目录 `db/migrations`
- R2 绑定 `AUDIO`
- 自定义域 `word.20150212.xyz`
- 关闭 `workers.dev`

部署前需要确保域名已在当前 Cloudflare 账号中可用；如需换域，修改 `routes[0].pattern`。

## API 契约

```text
GET /api/catalog
200 catalog-v1：units / words 按 sortOrder 升序

GET /api/audio/:key
200 audio/mpeg
206 单段 Range，带 Content-Range / Content-Length
400 INVALID_AUDIO_KEY
404 AUDIO_NOT_FOUND
416 RANGE_NOT_SATISFIABLE
```

所有 API 错误使用 `{ "error": { "code": "..." } }`。生产不返回 CORS 头；demo server 仅对 localhost 来源开放本机开发所需的 CORS。

## 环境变量

| 变量 | 用途 |
| --- | --- |
| `NEXT_PUBLIC_API_BASE` | 仅 Next dev 使用；`npm run dev` 自动设为 `http://127.0.0.1:8788`。生产构建必须为空。 |
| `DEMO_MODE` | 演示占位；生产构建设置后会直接失败。 |

生产构建会拒绝非空的 `NEXT_PUBLIC_API_BASE`，避免把本地 demo API 写入静态 bundle。demo 内容位于 `demo/`，不在 `public/`，因此不会进入 `out/`。

## 本机进度

- 数据库：`wordpark-progress`，版本 1
- 单词状态：`unseen / practiced / wrong`
- Unit：最高分、累计通过、完成锁、结构签名
- 对账在一个 IndexedDB 事务中完成
- 增删词或修改英文拼写会清空当前 Unit 成绩，并只重置拼写变化的词；改名、释义、音标、例句、音频与排序不失效
- 考试逐题只保存错词；整轮结束且用户查看结果时才事务性保存本场成绩

## 未验证项

- 未连接真实 Cloudflare D1/R2，未实际执行远程 `seed:remote` 或部署
- 未验证自定义域 DNS、账号权限、Cloudflare 中国访问
- 未在真实 Android 平板和浏览器自动播放策略下验收
- 本轮基础层交付未完成八个页面与最终视觉组件；全项目 typecheck/build/E2E 需待 UI 迁移后统一验证
