import type { GroupModerationCommand } from '../groupModeration';

/** Parse and strip self-contained moderation markers from one model action. Invalid markers are dropped. */
export function extractGroupModerationCommands(content: string): { text: string; commands: GroupModerationCommand[] } {
    const commands: GroupModerationCommand[] = [];
    const text = content.replace(/\[\[GROUP_(MUTE|KICK)\s*[:：]\s*([^\]\r\n]+?)\]\]/gi, (_whole, kind: string, raw: string) => {
        const value = raw.trim();
        if (kind.toUpperCase() === 'KICK') {
            if (value && commands.length < 4) commands.push({ type: 'kick', target: value.slice(0, 80) });
            return '';
        }
        const separator = Math.max(value.lastIndexOf(':'), value.lastIndexOf('：'));
        if (separator <= 0) return '';
        const target = value.slice(0, separator).trim();
        const minutes = Number(value.slice(separator + 1).trim());
        if (target && Number.isFinite(minutes) && minutes > 0 && commands.length < 4) {
            commands.push({ type: 'mute', target: target.slice(0, 80), minutes });
        }
        return '';
    });
    return { text: text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), commands };
}
