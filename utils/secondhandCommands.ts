// 角色在私聊/群聊里对二手商品卡的动作指令。
// 只有以下四个动作，聊天里的“退款”“下架”等文字永远不能改变订单。
export type SecondhandAction = 'buy' | 'pack' | 'ship' | 'receive';

export interface SecondhandCommand {
    action: SecondhandAction;
    listingId: string;
    tracking?: string;
}

const COMMAND_RE = /\[\[\s*SECONDHAND_(BUY|PACK|SHIP|RECEIVE)\s*[:：]\s*([^\]\n]+?)\s*\]\]/gi;
const LISTING_ID_RE = /^[A-Za-z0-9_-]{6,100}$/;

/**
 * Remove command markers from the visible reply and return every valid command.
 * Malformed markers are still stripped so raw tags never leak into chat bubbles.
 */
export function extractSecondhandCommands(content: string): { text: string; commands: SecondhandCommand[] } {
    const commands: SecondhandCommand[] = [];
    const text = String(content ?? '').replace(COMMAND_RE, (_match, rawAction: string, rawArgs: string) => {
        const action = rawAction.toLowerCase() as SecondhandAction;
        const [rawListingId, ...trackingParts] = rawArgs.split(/[|｜]/);
        const listingId = rawListingId.trim();
        if (!LISTING_ID_RE.test(listingId)) return '';
        const tracking = trackingParts.join('|').trim().slice(0, 80) || undefined;
        commands.push({ action, listingId, ...(tracking ? { tracking } : {}) });
        return '';
    });
    return { text: text.trim(), commands };
}
