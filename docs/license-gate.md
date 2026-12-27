# 安装包邀请码授权

给分发的安卓 APK / iOS 安装包加一层「必须用邀请码激活，并可远程收回」的门禁。默认不启用；只有构建时配置了 `VITE_LICENSE_GATE_URL` 才会在启动前显示邀请码页。

## 结构

- Worker：`worker/license-gate/src/index.ts`（也可直接部署打包后的 `worker/license-gate/worker.bundle.js`）
- D1 迁移：`worker/license-gate/migrations/0001_init.sql`
- 管理后台：部署后的 `https://<你的 worker 地址>/admin`
- 客户端门禁：`components/LicenseGate.tsx`、`utils/licenseGate.ts`；在 `appEntry.tsx` 挂载，确认授权前不会调用 `startApp()`，因此数据库保活、推送与后台任务也不会启动。

## 部署（Cloudflare）

1. 登录 Cloudflare 并安装/使用 Wrangler：

   ```powershell
   npx wrangler login
   cd worker/license-gate
   ```

2. 创建 D1 数据库：

   ```powershell
   npx wrangler d1 create sully-license-gate
   ```

   把输出的 `database_id` 填进 `worker/license-gate/wrangler.toml` 的 `REPLACE_WITH_D1_DATABASE_ID`。

3. 建表：

   ```powershell
   npx wrangler d1 migrations apply sully-license-gate --remote
   ```

4. 设置管理员密码（也就是后台登录密码；建议至少 24 位随机字符，不要写进仓库或 `.env`）：

   ```powershell
   npx wrangler secret put LICENSE_ADMIN_TOKEN
   ```

5. 部署 Worker：

   ```powershell
   npx wrangler deploy
   ```

   记下输出的 HTTPS 地址，例如 `https://sully-license-gate.你的子域.workers.dev`。

6. 打开 `https://<worker 地址>/admin`，输入刚设置的 `LICENSE_ADMIN_TOKEN`，生成邀请码。新邀请码格式为 `azhang-XXXX-XXXX-XXXX`（输入时不区分大小写与连字符），明文只在生成时显示一次，服务器只保存哈希；可设置有效期、最多设备数、管理员备注。

## 国内直连入口（Cloudflare Pages）

`*.workers.dev` 在中国大陆常不可直连，官方安装包因此使用 Pages 的高级模式入口 `https://azhang-license-gate.pages.dev`。Pages 和 Worker 跑同一份 `worker.bundle.js`，共享同一个 D1，所以管理后台和两边的激活/收回状态完全一致。

- Pages 项目名：`azhang-license-gate`
- 配置：`worker/license-gate/pages/wrangler.toml`（`pages_build_output_dir = "./dist"`，D1 绑定 `DB`）
- 入口文件：把 `worker/license-gate/worker.bundle.js` 复制为 `worker/license-gate/pages/dist/_worker.js`
- 管理密码：通过 `wrangler pages secret put LICENSE_ADMIN_TOKEN --project-name azhang-license-gate` 写入；更新 secret 后需要再部署一次才生效
- 部署：`wrangler pages deploy` 的 Pages 配置不支持 `--config` 自定义路径，而且仓库根目录还有 Worker 用的 `wrangler.jsonc`，所以直接把 `wrangler.toml` 和 `dist/_worker.js` 复制到仓库外的临时目录，再在该目录运行 `wrangler pages deploy`。`dist/` 是打包生成物，不提交。

当前正式客户端地址在 `.env.capacitor`：

```env
VITE_LICENSE_GATE_URL=https://azhang-license-gate.pages.dev
```

`https://sully-license-gate.1462600174.workers.dev` 继续作为备用入口保留；修改 D1 数据或管理密码时两边同时生效（密码 secret 需要分别在 Worker 和 Pages 各写一份）。

## 构建带门禁的安装包

授权地址必须在打包时写进客户端：

```powershell
$env:VITE_LICENSE_GATE_URL = 'https://sully-license-gate.你的子域.workers.dev'
pnpm build:capacitor
```

或把这一行写进 `.env.capacitor`（不要提交真实管理密码）。**没有配置这个变量时门禁关闭，普通网页版/旧包行为不变。** 每换一个授权 Worker 或重新构建，记得用同一个地址重新打包。

## 行为

- 首次启动：只显示「邀请码激活」，不加载手机主界面。
- 激活成功：服务端登记 `license_devices`，给这台设备发一个高熵 `deviceToken`；客户端只存 `deviceToken + 本机随机 deviceId`，不保存邀请码明文。
- 后续启动：在进入主界面前调用 `/v1/check`。服务端检查邀请码是否停用/过期、设备的 `token_hash` 是否有效、设备是否被移除。
- 运行中：每 60 秒（可由 `VITE_LICENSE_RECHECK_MS` 调整，最低 10 秒）及回到前台/联网/窗口 focus 时重新检查。任何失败会整页重载，阻止旧后台保活/推送在授权失效后继续运行。
- 管理员「停用邀请码」：该邀请码下所有设备的新激活和 check 都会被拒绝；即使安装包已下载、已经激活过，下一次冷启动/回到前台也会显示「邀请码已被停用」。
- 管理员「移除设备」：只收回某一台设备，可恢复；解绑后设备槽位释放。
- 再次用同一有效邀请码激活同一设备：会轮换设备凭证，旧凭证失效。
- 严格联网：断网、授权服务器不可达或返回异常时显示「暂时无法验证授权」和重试，不允许离线进入；这是为了满足「取消后不能继续打开」而做的取舍。

## API

- `POST /v1/activate` `{code, deviceId, deviceName?}` → `{ok, deviceToken, licenseLabel, expiresAt}`
- `POST /v1/check` `{deviceId, deviceToken}` → `{ok, active, licenseLabel, expiresAt}`；拒绝返回固定 `code`：`license_disabled / license_expired / device_revoked / invalid_credentials`
- `GET /admin`：管理后台页面
- `GET /admin/api/codes`：列表（需 `Authorization: Bearer <LICENSE_ADMIN_TOKEN>`）
- `POST /admin/api/codes`：生成邀请码 `{label, note?, maxDevices?, expiresAt?}`
- `POST /admin/api/codes/:id/disable|enable`：停用/重新启用邀请码
- `POST /admin/api/devices/:id/revoke|restore`：移除/恢复设备授权

## 边界与安全说明

- 这是对普通用户的安装访问控制，不是针对逆向工程的绝对 DRM。懂技术的人可以修改或重打包前端 JS；真正值钱的密钥/服务不要放进客户端，应放服务端并按授权校验。
- 这是严格联网模式：离线时不能进入，除非改成允许短时离线凭证的模式。
- 清理 App 数据会生成新的 `deviceId`；旧绑定仍占设备名额，管理员可在后台「移除设备」释放。
- 邀请码和 deviceToken 都只保存 SHA-256 哈希在 D1；明文邀请码只在生成响应出现一次。管理员密码只存在 Worker secret，不要提交仓库。
- Worker 公网入口的 CORS 为 `*` 是给 Capacitor/网页客户端跨域调用 `/v1/*` 用的，接口靠随机邀请码/设备凭证鉴权，不依赖 Cookie。
- 这是 Cloudflare Worker + D1 部署，本仓库不包含你的 Cloudflare 账号凭据；部署和打包环境变量需要你用上面的步骤完成。
