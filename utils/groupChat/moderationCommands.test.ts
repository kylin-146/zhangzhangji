import { expect, it } from 'vitest';
import { extractGroupModerationCommands } from './moderationCommands';

it('解析并剥离禁言和踢人标记', () => {
    const result = extractGroupModerationCommands('先冷静一下\n[[GROUP_MUTE: 小林:60]]\n[[GROUP_KICK：阿杰]]\n其余照常');
    expect(result.commands).toEqual([
        { type: 'mute', target: '小林', minutes: 60 },
        { type: 'kick', target: '阿杰' },
    ]);
    expect(result.text).toBe('先冷静一下\n\n其余照常');
});

it('无效标记不会变成群管理操作，也不会留在消息里', () => {
    const result = extractGroupModerationCommands('正文[[GROUP_MUTE: 小林:0]][[GROUP_KICK: ]][[GROUP_MUTE: 小林]]');
    expect(result.commands).toEqual([]);
    expect(result.text).toBe('正文');
});
