/**
 * 微信整机悬浮窗的状态。
 *
 * 和「悬浮聊天」不同，这里悬浮的是整个微信 App：收起时只隐藏窗口、保留内部页面状态，
 * 重新打开仍然是同一份微信界面；窗口的大小和位置由 WeChat 宿主组件自己管理。
 */
export type FloatingWeChatMode = 'minimized' | 'windowed' | 'fullscreen';

export interface FloatingWeChatWindowState {
    mode: FloatingWeChatMode;
    openedAt: number;
}

type Listener = () => void;
let state: FloatingWeChatWindowState | null = null;
const listeners = new Set<Listener>();
let pendingChatCharacterId: string | null = null;

const emit = () => {
    for (const listener of listeners) listener();
};

const setState = (next: FloatingWeChatWindowState | null) => {
    if (state === next) return;
    if (state && next && state.mode === next.mode && state.openedAt === next.openedAt) return;
    state = next;
    emit();
};

export const subscribeFloatingWeChat = (listener: Listener) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export const getFloatingWeChatSnapshot = () => state;

/** 测试或无 window 渲染用。 */
export const getFloatingWeChatServerSnapshot = () => null;

/** 打开或重新打开整机悬浮微信；已经打开时只切回窗口形态。 */
export const openFloatingWeChat = () => {
    setState({
        mode: 'windowed',
        openedAt: state?.openedAt ?? Date.now(),
    });
};

/**
 * 从全屏微信的聊天窗口缩成悬浮窗时，让新挂载/已经挂载的悬浮微信直接打开同一个角色的聊天。
 * 先记下待办再广播：悬浮宿主没挂载时新建的 WeChatApp 会消费待办；已经挂载时由事件监听接住。
 */
export const requestFloatingWeChatChat = (characterId: string) => {
    if (!characterId) return;
    pendingChatCharacterId = characterId;
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('floating-wechat-open-chat'));
    }
    openFloatingWeChat();
};
export const consumeFloatingWeChatChatRequest = (): string | null => {
    const id = pendingChatCharacterId;
    pendingChatCharacterId = null;
    return id;
};
/** 挂载初始值先读待办、等挂载后的副效应再清除，StrictMode 重复调用初始化器也不会把聊天丢掉。 */
export const peekFloatingWeChatChatRequest = (): string | null => pendingChatCharacterId;

/** 收起为气泡，保留 WeChatApp 的挂载和页面状态。 */
export const minimizeFloatingWeChat = () => {
    if (!state || state.mode === 'minimized') return;
    setState({ ...state, mode: 'minimized' });
};

export const restoreFloatingWeChat = () => {
    if (!state || state.mode !== 'minimized') return;
    setState({ ...state, mode: 'windowed' });
};

export const expandFloatingWeChat = () => {
    if (!state || state.mode === 'fullscreen') return;
    setState({ ...state, mode: 'fullscreen' });
};

export const collapseFloatingWeChat = () => {
    if (!state || state.mode !== 'fullscreen') return;
    setState({ ...state, mode: 'windowed' });
};

export const closeFloatingWeChat = () => {
    if (!state) return;
    setState(null);
};

/** 只给测试用。 */
export const resetFloatingWeChatForTests = () => {
    state = null;
    pendingChatCharacterId = null;
};
