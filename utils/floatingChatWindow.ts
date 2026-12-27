/**
 * 悬浮聊天窗口的会话状态。
 *
 * 窗口只有大小/收起两种呈现，会话本身始终是同一个角色。缩小、重新打开、进入全屏
 * 都只改 mode，不改 characterId；宿主组件因此可以让 Chat 一直保持挂载，消息不会被
 * 卸载后重新读库、重新生成而丢失或重复。
 */
export type FloatingChatMode = 'minimized' | 'windowed' | 'fullscreen';

export interface FloatingChatWindowState {
    characterId: string;
    mode: FloatingChatMode;
    openedAt: number;
}

type Listener = () => void;
let state: FloatingChatWindowState | null = null;
const listeners = new Set<Listener>();

const emit = () => {
    for (const listener of listeners) listener();
};

const setState = (next: FloatingChatWindowState | null) => {
    if (state === next) return;
    if (
        state &&
        next &&
        state.characterId === next.characterId &&
        state.mode === next.mode &&
        state.openedAt === next.openedAt
    ) {
        return;
    }
    state = next;
    emit();
};

export const subscribeFloatingChat = (listener: Listener) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export const getFloatingChatSnapshot = () => state;

/** 测试或无 window 渲染用；正式运行中由 openFloatingChat 触发更新。 */
export const getFloatingChatServerSnapshot = () => null;

/** 打开／重新打开一个角色的悬浮聊天。同角色只更新窗口形态，不换会话。 */
export const openFloatingChat = (characterId: string) => {
    const id = characterId.trim();
    if (!id) return;
    setState({
        characterId: id,
        mode: 'windowed',
        openedAt: state?.characterId === id ? state.openedAt : Date.now(),
    });
};

/** 收起为小气泡：保留会话和 Chat 挂载，只隐藏窗口。 */
export const minimizeFloatingChat = () => {
    if (!state || state.mode === 'minimized') return;
    setState({ ...state, mode: 'minimized' });
};

/** 从气泡重新打开。 */
export const restoreFloatingChat = () => {
    if (!state || state.mode !== 'minimized') return;
    setState({ ...state, mode: 'windowed' });
};

/** 进入全屏，仍是同一个会话。 */
export const expandFloatingChat = () => {
    if (!state || state.mode === 'fullscreen') return;
    setState({ ...state, mode: 'fullscreen' });
};

/** 从全屏回到小窗。 */
export const collapseFloatingChat = () => {
    if (!state || state.mode !== 'fullscreen') return;
    setState({ ...state, mode: 'windowed' });
};

/** 关闭窗口并结束这次悬浮会话；之后再打开会新建挂载。 */
export const closeFloatingChat = () => {
    if (!state) return;
    setState(null);
};

/** 只给测试用：清空会话语义，不改变订阅者。 */
export const resetFloatingChatForTests = () => {
    state = null;
};
