/** 安装包访问授权：邀请码激活、设备绑定、每次使用时的服务端复核。 */

interface D1Result<T = unknown> { results?: T[]; success: boolean; meta?: { changes?: number } }
interface D1Statement {
    bind(...values: unknown[]): D1Statement;
    first<T = Record<string, unknown>>(): Promise<T | null>;
    all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
    run(): Promise<D1Result>;
}
interface D1Database { prepare(sql: string): D1Statement }
interface Env { DB?: D1Database; LICENSE_ADMIN_TOKEN?: string }
interface LicenseRow {
    id: string; code_hash: string; label: string; note: string; created_at: number; expires_at: number | null;
    max_devices: number; disabled_at: number | null; last_used_at: number | null;
}
interface DeviceRow {
    id: string; license_id: string; device_id: string; device_name: string; token_hash: string;
    bound_at: number; last_seen_at: number; revoked_at: number | null;
}
type JoinedDevice = DeviceRow & { license_label: string; license_expires_at: number | null; license_disabled_at: number | null };

class ApiError extends Error {
    status: number; code: string;
    constructor(code: string, status: number, message: string) { super(message); this.code = code; this.status = status; }
}

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
};
const NO_STORE = { 'Cache-Control': 'no-store' };
const encoder = new TextEncoder();

function json(data: unknown, status = 200): Response {
    return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...NO_STORE } });
}
function errorResponse(error: ApiError): Response {
    return json({ ok: false, code: error.code, message: error.message }, error.status);
}
function requireDb(env: Env): D1Database {
    if (!env.DB) throw new ApiError('misconfigured', 503, '授权服务尚未绑定数据库');
    return env.DB;
}
function base64url(bytes: Uint8Array): string {
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function randomToken(bytes = 32): string {
    const value = new Uint8Array(bytes); crypto.getRandomValues(value); return base64url(value);
}
async function sha256(value: string): Promise<string> {
    const hash = await crypto.subtle.digest('SHA-256', encoder.encode(value));
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
function normalizeCode(value: string): string { return value.toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function generateCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(12); crypto.getRandomValues(bytes);
    const chars = Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
    return `SULLY-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}
async function readJson(request: Request, maxBytes = 8192): Promise<Record<string, unknown>> {
    const raw = await request.text();
    if (raw.length > maxBytes) throw new ApiError('invalid_request', 413, '请求内容过大');
    try {
        const value = JSON.parse(raw);
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not object');
        return value as Record<string, unknown>;
    } catch { throw new ApiError('invalid_request', 400, '请求格式不正确'); }
}
function validDeviceId(value: unknown): value is string { return typeof value === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(value); }
function validToken(value: unknown): value is string { return typeof value === 'string' && /^[A-Za-z0-9_-]{32,200}$/.test(value); }
function cleanText(value: unknown, max: number): string { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function sameSecret(left: string, right: string): boolean {
    const a = encoder.encode(left), b = encoder.encode(right);
    let diff = a.length ^ b.length;
    for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
    return diff === 0;
}
function requireAdmin(request: Request, env: Env): void {
    if (!env.LICENSE_ADMIN_TOKEN || env.LICENSE_ADMIN_TOKEN.length < 16) throw new ApiError('misconfigured', 503, '尚未配置管理密码');
    const supplied = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '') || request.headers.get('x-admin-token') || '';
    if (!sameSecret(supplied, env.LICENSE_ADMIN_TOKEN)) throw new ApiError('admin_unauthorized', 401, '管理密码不正确');
}

async function activate(request: Request, env: Env): Promise<Response> {
    const db = requireDb(env);
    const body = await readJson(request);
    const code = typeof body.code === 'string' ? normalizeCode(body.code) : '';
    const deviceId = body.deviceId;
    if (!code || code.length < 8 || code.length > 64) throw new ApiError('invalid_code', 403, '邀请码无效或已停用');
    if (!validDeviceId(deviceId)) throw new ApiError('invalid_request', 400, '缺少设备标识');
    const deviceName = cleanText(body.deviceName, 120);
    const now = Date.now();
    const license = await db.prepare('SELECT * FROM licenses WHERE code_hash = ?').bind(await sha256(code)).first<LicenseRow>();
    if (!license || license.disabled_at) throw new ApiError('invalid_code', 403, '邀请码无效或已停用');
    if (license.expires_at !== null && license.expires_at <= now) throw new ApiError('license_expired', 403, '邀请码已过期');
    const existing = await db.prepare('SELECT * FROM license_devices WHERE license_id = ? AND device_id = ?').bind(license.id, deviceId).first<DeviceRow>();
    const token = randomToken();
    const tokenHash = await sha256(token);
    if (existing) {
        if (existing.revoked_at) throw new ApiError('device_revoked', 403, '这台设备的授权已被移除');
        await db.prepare('UPDATE license_devices SET token_hash = ?, device_name = ?, last_seen_at = ? WHERE id = ?').bind(tokenHash, deviceName || existing.device_name, now, existing.id).run();
    } else {
        const inserted = await db.prepare(
            `INSERT INTO license_devices (id, license_id, device_id, device_name, token_hash, bound_at, last_seen_at, revoked_at)
             SELECT ?, ?, ?, ?, ?, ?, ?, NULL
             WHERE (SELECT COUNT(*) FROM license_devices WHERE license_id = ? AND revoked_at IS NULL) < ?`,
        ).bind(crypto.randomUUID(), license.id, deviceId, deviceName, tokenHash, now, now, license.id, license.max_devices).run();
        if ((inserted.meta?.changes || 0) === 0) throw new ApiError('device_limit', 409, '这个邀请码绑定的设备数已满');
    }
    await db.prepare('UPDATE licenses SET last_used_at = ? WHERE id = ?').bind(now, license.id).run();
    return json({ ok: true, deviceToken: token, licenseLabel: license.label, expiresAt: license.expires_at });
}

async function checkLicense(request: Request, env: Env): Promise<Response> {
    const db = requireDb(env);
    const body = await readJson(request);
    if (!validToken(body.deviceToken) || !validDeviceId(body.deviceId)) throw new ApiError('invalid_credentials', 401, '授权凭证无效，请重新输入邀请码');
    const tokenHash = await sha256(body.deviceToken);
    const row = await db.prepare(
        `SELECT d.*, l.label AS license_label, l.expires_at AS license_expires_at, l.disabled_at AS license_disabled_at
         FROM license_devices d JOIN licenses l ON l.id = d.license_id WHERE d.token_hash = ?`,
    ).bind(tokenHash).first<JoinedDevice>();
    if (!row || row.device_id !== body.deviceId) throw new ApiError('invalid_credentials', 401, '授权凭证无效，请重新输入邀请码');
    if (row.revoked_at) throw new ApiError('device_revoked', 403, '这台设备的授权已被移除');
    if (row.license_disabled_at) throw new ApiError('license_disabled', 403, '邀请码已被停用');
    const now = Date.now();
    if (row.license_expires_at !== null && row.license_expires_at <= now) throw new ApiError('license_expired', 403, '邀请码已过期');
    await db.prepare('UPDATE license_devices SET last_seen_at = ? WHERE id = ?').bind(now, row.id).run();
    await db.prepare('UPDATE licenses SET last_used_at = ? WHERE id = ?').bind(now, row.license_id).run();
    return json({ ok: true, active: true, licenseLabel: row.license_label, expiresAt: row.license_expires_at });
}

async function adminCodes(request: Request, env: Env, db: D1Database): Promise<Response> {
    requireAdmin(request, env);
    if (request.method === 'GET') {
        const licenses = (await db.prepare('SELECT * FROM licenses ORDER BY created_at DESC').all<LicenseRow>()).results || [];
        const devices = (await db.prepare('SELECT * FROM license_devices ORDER BY bound_at DESC').all<DeviceRow>()).results || [];
        const now = Date.now();
        return json({ ok: true, codes: licenses.map(license => ({
            id: license.id, label: license.label, note: license.note, maxDevices: license.max_devices, createdAt: license.created_at,
            expiresAt: license.expires_at, disabledAt: license.disabled_at, lastUsedAt: license.last_used_at,
            expired: license.expires_at !== null && license.expires_at <= now,
            devices: devices.filter(device => device.license_id === license.id).map(device => ({
                id: device.id, deviceName: device.device_name || '未命名设备', deviceId: device.device_id,
                boundAt: device.bound_at, lastSeenAt: device.last_seen_at, revokedAt: device.revoked_at,
            })),
        })) });
    }
    if (request.method === 'POST') {
        const body = await readJson(request);
        const label = cleanText(body.label, 80) || '未命名邀请码';
        const note = cleanText(body.note, 200);
        const maxDevices = body.maxDevices === undefined ? 1 : Number(body.maxDevices);
        if (!Number.isInteger(maxDevices) || maxDevices < 1 || maxDevices > 100) throw new ApiError('invalid_request', 400, '设备数须为 1 到 100');
        const expiresAt = body.expiresAt === null || body.expiresAt === undefined ? null : Number(body.expiresAt);
        if (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= Date.now())) throw new ApiError('invalid_request', 400, '到期时间必须晚于现在');
        const now = Date.now();
        for (let attempt = 0; attempt < 5; attempt++) {
            const code = generateCode();
            const id = crypto.randomUUID();
            const inserted = await db.prepare('INSERT OR IGNORE INTO licenses (id, code_hash, label, note, created_at, expires_at, max_devices) VALUES (?, ?, ?, ?, ?, ?, ?)')
                .bind(id, await sha256(normalizeCode(code)), label, note, now, expiresAt, maxDevices).run();
            if ((inserted.meta?.changes || 0) > 0) return json({ ok: true, code, license: { id, label, note, maxDevices, createdAt: now, expiresAt, disabledAt: null, lastUsedAt: null, expired: false, devices: [] } }, 201);
        }
        throw new ApiError('server_error', 500, '生成邀请码失败，请重试');
    }
    throw new ApiError('method_not_allowed', 405, '不支持的请求方法');
}

async function adminAction(request: Request, env: Env, db: D1Database, path: string): Promise<Response> {
    requireAdmin(request, env);
    if (request.method !== 'POST') throw new ApiError('method_not_allowed', 405, '不支持的请求方法');
    const codeAction = /^\/admin\/api\/codes\/([^/]+)\/(disable|enable)$/.exec(path);
    if (codeAction) {
        const result = await db.prepare('UPDATE licenses SET disabled_at = ? WHERE id = ?').bind(codeAction[2] === 'disable' ? Date.now() : null, decodeURIComponent(codeAction[1])).run();
        if (!(result.meta?.changes || 0)) throw new ApiError('not_found', 404, '邀请码不存在');
        return json({ ok: true });
    }
    const deviceAction = /^\/admin\/api\/devices\/([^/]+)\/(revoke|restore)$/.exec(path);
    if (deviceAction) {
        const result = await db.prepare('UPDATE license_devices SET revoked_at = ? WHERE id = ?').bind(deviceAction[2] === 'revoke' ? Date.now() : null, decodeURIComponent(deviceAction[1])).run();
        if (!(result.meta?.changes || 0)) throw new ApiError('not_found', 404, '设备不存在');
        return json({ ok: true });
    }
    throw new ApiError('not_found', 404, '接口不存在');
}

const ADMIN_HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>SullyOS 邀请码管理</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f6fb;color:#202637;font:14px/1.6 system-ui,"Microsoft YaHei",sans-serif}main{max-width:980px;margin:0 auto;padding:24px 16px 60px}.card{background:#fff;border:1px solid #e8ebf3;border-radius:18px;padding:18px;margin-bottom:14px;box-shadow:0 6px 24px #36466d0c}h1{font-size:23px;margin:0}.muted{color:#8790a3;font-size:12px}input,textarea,button{font:inherit}input,textarea{width:100%;border:1px solid #dfe3ed;border-radius:11px;background:#fafbfe;padding:10px 12px;outline:none;color:#202637}input:focus,textarea:focus{border-color:#ff93b7;background:#fff}label{display:block;font-size:12px;color:#727b8f;font-weight:600;margin-top:10px}label input,label textarea{margin-top:5px}button{border:0;border-radius:10px;padding:9px 14px;background:#272c3a;color:#fff;font-weight:650;cursor:pointer}button:disabled{opacity:.5;cursor:default}button.ghost{background:#f1f3f8;color:#596175}button.danger{background:#ffecef;color:#c84965}button.good{background:#e1f8f0;color:#148873}button.small{padding:5px 10px;font-size:12px;border-radius:8px}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.grow{flex:1}.grid4{display:grid;grid-template-columns:2fr 1fr 1fr 1fr;gap:10px}.hero{display:flex;justify-content:space-between;align-items:center;gap:12px}.hidden{display:none!important}.code{font:700 21px/1.4 ui-monospace,Consolas,monospace;letter-spacing:.06em;background:#fff3f8;border:1px dashed #ffabc5;border-radius:12px;padding:13px 15px;color:#ce3e70;word-break:break-all}.license{border:1px solid #edf0f5;border-radius:16px;padding:14px;margin-top:12px;background:#fcfcff}.badge{font-size:11px;border-radius:999px;padding:2px 8px;font-weight:700}.on{background:#e1f8f0;color:#12856f}.off{background:#ffe9ed;color:#c74961}.expired{background:#fff1d7;color:#a16b17}.device{background:#f6f8fc;border-radius:11px;padding:9px 11px;margin-top:8px;display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap}.mono{font-family:ui-monospace,Consolas,monospace;font-size:11px;color:#8a93a6;word-break:break-all}.error{background:#ffecef;color:#ba3e59;padding:9px 12px;border-radius:10px;margin-top:10px}.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#202636;color:#fff;padding:11px 17px;border-radius:999px;box-shadow:0 8px 28px #20263644;transition:opacity .2s;opacity:0;pointer-events:none}.toast.show{opacity:1}.login{max-width:420px;margin:12vh auto}.check{display:flex;gap:7px;align-items:flex-start;font-weight:500;color:#596175}.check input{width:auto;margin-top:3px}
@media(max-width:650px){.grid4{grid-template-columns:1fr 1fr}.hero{align-items:flex-start}.hide-mobile{display:none}}
</style></head><body><main>
<div id="login" class="card login"><h1>SullyOS 使用授权</h1><p class="muted">管理员后台 · 请输入部署时设置的 LICENSE_ADMIN_TOKEN</p><label>管理密码<input id="adminPassword" type="password" autocomplete="current-password" placeholder="管理密码"></label><div class="row" style="margin-top:14px"><button id="loginBtn" class="grow">进入管理后台</button></div><p id="loginError" class="error hidden"></p></div>
<div id="panel" class="hidden"><div class="hero"><div><h1>邀请码管理</h1><p class="muted">取消邀请码后，已安装客户端的下一次启动或回到前台会被拦下。</p></div><button id="logoutBtn" class="ghost">退出管理</button></div>
<div class="card" style="margin-top:16px"><div class="row"><strong class="grow">生成新邀请码</strong><span class="muted">明文只显示一次，请立即复制发送</span></div><div class="grid4"><label>备注名（给谁用）<input id="newLabel" maxlength="80" placeholder="例如：朋友 A 的安卓包"></label><label>最多设备数<input id="newMax" type="number" min="1" max="100" value="1"></label><label>有效小时数（留空永久）<input id="newHours" type="number" min="1" placeholder="例如 72"></label><label>&nbsp;<button id="createBtn" style="width:100%;background:#ff5b94">生成邀请码</button></label></div><label>内部备注（仅管理员可见）<input id="newNote" maxlength="200" placeholder="可选"></label><div id="newCodeBox" class="hidden" style="margin-top:14px"><div class="muted">新邀请码 · 仅显示这一次</div><div class="code" id="newCode"></div><div class="row" style="margin-top:8px"><button id="copyCodeBtn" class="ghost">复制邀请码</button></div></div><p id="createError" class="error hidden"></p></div>
<div class="row"><strong class="grow">全部邀请码</strong><button id="refreshBtn" class="ghost small">刷新</button></div><div id="list"></div></div>
<div id="toast" class="toast" role="status"></div></main>
<script>
var token=sessionStorage.getItem('licenseAdminToken')||'';
var $=function(id){return document.getElementById(id)};
function esc(value){return String(value==null?'':value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function toast(message){var node=$('toast');node.textContent=message;node.className='toast show';setTimeout(function(){node.className='toast'},1800)}
function showError(id,message){var node=$(id);node.textContent=message||'';node.className=message?'error':'error hidden'}
async function api(path,method,body){var response=await fetch(path,{method:method||'GET',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:body===undefined?undefined:JSON.stringify(body)});var data;try{data=await response.json()}catch(e){data={}}if(!response.ok){var error=new Error(data.message||data.code||('请求失败 '+response.status));error.status=response.status;throw error}return data}
function fmt(ms){if(!ms)return '—';var d=new Date(ms);return d.toLocaleString('zh-CN',{hour12:false})}
function render(codes){var root=$('list');if(!codes.length){root.innerHTML='<div class="card muted">还没有邀请码，点上方生成一个。</div>';return}root.innerHTML=codes.map(function(c){
var status=c.disabledAt?'<span class="badge off">已停用</span>':c.expired?'<span class="badge expired">已过期</span>':'<span class="badge on">有效</span>';
var active=c.devices.filter(function(d){return !d.revokedAt}).length;
var devices=c.devices.map(function(d){return '<div class="device"><div class="grow"><strong>'+esc(d.deviceName)+'</strong>'+(d.revokedAt?' <span class="badge off">已移除</span>':'')+'<div class="muted">最近检查：'+esc(fmt(d.lastSeenAt))+' · 绑定：'+esc(fmt(d.boundAt))+'</div><div class="mono">设备 ID：'+esc(d.deviceId)+'</div></div><button class="small '+(d.revokedAt?'good':'danger')+'" data-device="'+esc(d.id)+'" data-action="'+(d.revokedAt?'restore':'revoke')+'">'+(d.revokedAt?'恢复设备':'移除设备')+'</button></div>'}).join('');
return '<div class="license"><div class="row"><strong>'+esc(c.label)+'</strong>'+status+'<span class="muted">已绑定 '+active+' / '+c.maxDevices+' 台</span><span class="grow"></span><button class="small '+(c.disabledAt?'good':'danger')+'" data-code="'+esc(c.id)+'" data-action="'+(c.disabledAt?'enable':'disable')+'">'+(c.disabledAt?'重新启用':'停用邀请码')+'</button></div>'+(c.note?'<div class="muted">备注：'+esc(c.note)+'</div>':'')+'<div class="muted">创建：'+esc(fmt(c.createdAt))+' · 到期：'+esc(c.expiresAt?fmt(c.expiresAt):'永久')+' · 最近使用：'+esc(fmt(c.lastUsedAt))+'</div>'+(devices||'<div class="muted" style="margin-top:7px">尚未绑定任何设备</div>')+'</div>'}).join('');
Array.from(root.querySelectorAll('button[data-code]')).forEach(function(button){button.onclick=async function(){if(button.dataset.action==='disable'&&!confirm('确定停用这个邀请码？已安装的设备下次检查时将无法进入。'))return;try{await api('/admin/api/codes/'+encodeURIComponent(button.dataset.code)+'/'+button.dataset.action,'POST',{});toast(button.dataset.action==='disable'?'邀请码已停用':'邀请码已重新启用');await load()}catch(e){toast(e.message)}}});
Array.from(root.querySelectorAll('button[data-device]')).forEach(function(button){button.onclick=async function(){try{await api('/admin/api/devices/'+encodeURIComponent(button.dataset.device)+'/'+button.dataset.action,'POST',{});toast(button.dataset.action==='revoke'?'设备授权已移除':'设备授权已恢复');await load()}catch(e){toast(e.message)}}});
}
async function load(){if(!token){$('login').classList.remove('hidden');$('panel').classList.add('hidden');return}try{var data=await api('/admin/api/codes');$('login').classList.add('hidden');$('panel').classList.remove('hidden');render(data.codes)}catch(e){if(e.status===401){token='';sessionStorage.removeItem('licenseAdminToken');$('login').classList.remove('hidden');$('panel').classList.add('hidden')}showError('loginError',e.message)}}
$('loginBtn').onclick=function(){token=$('adminPassword').value.trim();if(!token){showError('loginError','请输入管理密码');return}sessionStorage.setItem('licenseAdminToken',token);showError('loginError','');load()};
$('adminPassword').onkeydown=function(event){if(event.key==='Enter')$('loginBtn').click()};
$('logoutBtn').onclick=function(){token='';sessionStorage.removeItem('licenseAdminToken');$('adminPassword').value='';load()};
$('refreshBtn').onclick=function(){load()};
$('copyCodeBtn').onclick=function(){navigator.clipboard&&navigator.clipboard.writeText($('newCode').textContent).then(function(){toast('邀请码已复制')},function(){toast('复制失败，请手动复制')})};
$('createBtn').onclick=async function(){showError('createError','');var hours=Number($('newHours').value);var body={label:$('newLabel').value.trim(),note:$('newNote').value.trim(),maxDevices:Number($('newMax').value||1),expiresAt:$('newHours').value&&Number.isFinite(hours)&&hours>0?Date.now()+hours*3600000:null};if(body.expiresAt!==null&&!Number.isFinite(body.expiresAt)){showError('createError','有效小时数不正确');return}var button=$('createBtn');button.disabled=true;try{var data=await api('/admin/api/codes','POST',body);$('newCode').textContent=data.code;$('newCodeBox').classList.remove('hidden');$('newLabel').value='';$('newNote').value='';$('newHours').value='';await load();toast('新邀请码已生成')}catch(e){showError('createError',e.message)}finally{button.disabled=false}};
load();
</script></body></html>`;

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const url = new URL(request.url);
        try {
            if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
            if (url.pathname === '/health' && request.method === 'GET') return json({ ok: true, service: 'sully-license-gate' });
            if ((url.pathname === '/admin' || url.pathname === '/admin/') && request.method === 'GET') {
                return new Response(ADMIN_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', ...NO_STORE, 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:" } });
            }
            if (url.pathname === '/v1/activate') {
                if (request.method !== 'POST') throw new ApiError('method_not_allowed', 405, '不支持的请求方法');
                return await activate(request, env);
            }
            if (url.pathname === '/v1/check') {
                if (request.method !== 'POST') throw new ApiError('method_not_allowed', 405, '不支持的请求方法');
                return await checkLicense(request, env);
            }
            if (url.pathname === '/admin/api/codes') return await adminCodes(request, env, requireDb(env));
            if (url.pathname.startsWith('/admin/api/')) return await adminAction(request, env, requireDb(env), url.pathname);
            throw new ApiError('not_found', 404, '接口不存在');
        } catch (error) {
            if (error instanceof ApiError) return errorResponse(error);
            console.error('license-gate error', error);
            return json({ ok: false, code: 'server_error', message: '授权服务暂时不可用' }, 500);
        }
    },
};
