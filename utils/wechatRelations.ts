import { DB } from './db';

/** 微信里玩家与单个角色的关系，和查手机里角色↔角色的 PhoneContact 独立。 */
export type WeChatFriendStatus = 'friend' | 'stranger' | 'pending' | 'blocked';
export interface WeChatFriendRequestMessage {
    role: 'user' | 'character';
    text: string;
    at: number;
}
export interface WeChatRelation {
    status: WeChatFriendStatus;
    /** 角色封锁与玩家的私聊；解除好友关系不会静默解除封锁。 */
    chatLocked: boolean;
    /** 角色封锁的群聊编号；仅限制该角色在该群的对话。 */
    lockedGroupIds: string[];
    /** 加好友验证期间双方说过的话。成为好友后保留，可继续在申请页回看。 */
    requestThread: WeChatFriendRequestMessage[];
    updatedAt: number;
}
export interface WeChatRelationshipSettings {
    friendGate: boolean;
    allowBlock: boolean;
    allowLock: boolean;
}
export type WeChatChatGate = { allowed: boolean; reason: 'friend-required' | 'blocked' | 'locked' | null; relation: WeChatRelation };

const PREFIX = 'wechat_relation_v1_';
const MIGRATION_KEY = 'wechat_relations_legacy_migrated_v1';
const validStatus = (status: unknown): status is WeChatFriendStatus =>
    status === 'friend' || status === 'stranger' || status === 'pending' || status === 'blocked';
const defaultRelation = (status: WeChatFriendStatus = 'stranger'): WeChatRelation => ({ status, chatLocked: false, lockedGroupIds: [], requestThread: [], updatedAt: 0 });
const key = (charId: string) => `${PREFIX}${charId}`;
const queues = new Map<string, Promise<unknown>>();

export function parseWeChatRelation(raw: string | null | undefined, fallback: WeChatFriendStatus = 'stranger'): WeChatRelation {
    if (!raw) return defaultRelation(fallback);
    try {
        const value = JSON.parse(raw) as Partial<WeChatRelation>;
        return {
            status: validStatus(value.status) ? value.status : fallback,
            chatLocked: value.chatLocked === true,
            lockedGroupIds: Array.isArray(value.lockedGroupIds)
                ? [...new Set(value.lockedGroupIds.filter((id): id is string => typeof id === 'string' && !!id))] : [],
            requestThread: Array.isArray(value.requestThread)
                ? value.requestThread
                    .filter((entry, index) => index < 200 && entry && typeof entry === 'object'
                        && (entry as WeChatFriendRequestMessage).role !== undefined
                        && ((entry as WeChatFriendRequestMessage).role === 'user' || (entry as WeChatFriendRequestMessage).role === 'character')
                        && typeof (entry as WeChatFriendRequestMessage).text === 'string'
                        && !!(entry as WeChatFriendRequestMessage).text.trim())
                    .slice(-40)
                    .map((entry): WeChatFriendRequestMessage => ({
                        role: entry.role,
                        text: entry.text.trim().slice(0, 600),
                        at: typeof entry.at === 'number' && Number.isFinite(entry.at) ? entry.at : 0,
                    }))
                : [],
            updatedAt: typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) ? value.updatedAt : 0,
        };
    } catch { return defaultRelation(fallback); }
}

/** 首次启动时把已经存在的角色确认为好友；以后创建的角色保持陌生人。事务提交后才写入迁移标记。 */
export async function migrateLegacyWeChatFriends(characterIds: readonly string[]): Promise<void> {
    if (await DB.getAsset(MIGRATION_KEY)) return;
    const ids = [...new Set(characterIds.filter(Boolean))];
    const entries = await Promise.all(ids.map(async id => ({ id: key(id), data: await DB.getAsset(key(id)) })));
    await DB.saveAssetBatch([
        ...entries.filter(entry => entry.data === null).map(entry => ({ id: entry.id, data: JSON.stringify(defaultRelation('friend')) })),
        { id: MIGRATION_KEY, data: JSON.stringify({ version: 1, at: Date.now() }) },
    ]);
}

export async function readWeChatRelation(charId: string): Promise<WeChatRelation> {
    if (!charId) throw new Error('缺少联系人编号');
    const raw = await DB.getAsset(key(charId));
    if (raw !== null) return parseWeChatRelation(raw);
    // 没运行迁移的旧数据库不能把既有联系人误判成陌生人。
    const migration = await DB.getAsset(MIGRATION_KEY);
    return defaultRelation(migration ? 'stranger' : 'friend');
}

function updateWeChatRelation(charId: string, updater: (current: WeChatRelation) => Partial<WeChatRelation>): Promise<WeChatRelation> {
    if (!charId) return Promise.reject(new Error('缺少联系人编号'));
    const previous = queues.get(charId) ?? Promise.resolve();
    const pending = previous.catch(() => {}).then(async () => {
        const current = await readWeChatRelation(charId);
        const next = parseWeChatRelation(JSON.stringify({ ...current, ...updater(current), updatedAt: Date.now() }), current.status);
        await DB.saveAsset(key(charId), JSON.stringify(next));
        return next;
    });
    queues.set(charId, pending);
    void pending.finally(() => { if (queues.get(charId) === pending) queues.delete(charId); }).catch(() => {});
    return pending;
}

/** 对同一角色串行读改写；写入失败不改 UI 的已持久状态。 */
export function setWeChatRelation(charId: string, patch: Partial<Pick<WeChatRelation, 'status' | 'chatLocked' | 'lockedGroupIds'>>): Promise<WeChatRelation> {
    return updateWeChatRelation(charId, () => patch);
}

/** 把一条验证消息追加到双方对话里；用户发消息时进入 pending，已拉黑的不改状态。 */
export function appendWeChatFriendRequestMessage(charId: string, message: WeChatFriendRequestMessage): Promise<WeChatRelation> {
    return updateWeChatRelation(charId, current => ({
        status: current.status === 'friend' || current.status === 'blocked' ? current.status : 'pending',
        requestThread: [...current.requestThread, { ...message, text: message.text.trim().slice(0, 600) }].slice(-40),
    }));
}

/** 角色通过了好友申请：成为好友，同时保留验证对话。 */
export function passWeChatFriendRequest(charId: string): Promise<WeChatRelation> {
    return updateWeChatRelation(charId, () => ({ status: 'friend' }));
}

export function requestWeChatFriend(charId: string): Promise<WeChatRelation> { return setWeChatRelation(charId, { status: 'pending' }); }
export function acceptWeChatFriend(charId: string): Promise<WeChatRelation> { return setWeChatRelation(charId, { status: 'friend' }); }
export function removeWeChatFriend(charId: string): Promise<WeChatRelation> { return setWeChatRelation(charId, { status: 'stranger' }); }
export function blockWeChatFriend(charId: string): Promise<WeChatRelation> { return setWeChatRelation(charId, { status: 'blocked' }); }
export function unlockWeChatGroup(charId: string, groupId: string, locked: boolean): Promise<WeChatRelation> {
    return queues.get(charId)?.catch(() => {}).then(() => readWeChatRelation(charId)).then(relation => setWeChatRelation(charId, {
        lockedGroupIds: locked ? [...relation.lockedGroupIds, groupId] : relation.lockedGroupIds.filter(id => id !== groupId),
    })) ?? readWeChatRelation(charId).then(relation => setWeChatRelation(charId, {
        lockedGroupIds: locked ? [...relation.lockedGroupIds, groupId] : relation.lockedGroupIds.filter(id => id !== groupId),
    }));
}

/** Chat.tsx 发送 / 生成 / 继续说前 await；设置页按角色与全局合并后传入生效设置。 */
export async function getWeChatChatGate(charId: string, settings: WeChatRelationshipSettings, groupId?: string): Promise<WeChatChatGate> {
    const relation = await readWeChatRelation(charId);
    // 已经存在的拉黑关系（包括玩家手动拉黑）始终生效；allowBlock 只决定角色是否能自主发起拉黑。
    const blocked = relation.status === 'blocked';
    const locked = settings.allowLock && (groupId ? relation.lockedGroupIds.includes(groupId) : relation.chatLocked);
    const friendRequired = settings.friendGate && relation.status !== 'friend';
    // 锁定是可见的关系状态，不是把玩家挡在门外；真正阻断输入的是拉黑与好友门禁。
    const reason = blocked ? 'blocked' : friendRequired ? 'friend-required' : locked ? 'locked' : null;
    return { allowed: !blocked && !friendRequired, reason, relation };
}
