import { expect, it } from 'vitest';
import { DB } from './db';

it('更新消息元数据直到事务提交才成功返回；更新器失败时保留原数据', async () => {
    const id = await DB.saveMessage({ charId: 'packet-commit-check', role: 'user', type: 'text', content: 'test', metadata: { status: 'pending' } });
    await DB.updateMessageMetadata(id, prev => ({ ...prev, status: 'funded' }));
    expect((await DB.getMessageById(id))?.metadata.status).toBe('funded');
    await expect(DB.updateMessageMetadata(id, () => { throw new Error('reject edit'); })).rejects.toThrow('reject edit');
    expect((await DB.getMessageById(id))?.metadata.status).toBe('funded');
    await expect(DB.updateMessageMetadata(Number.MAX_SAFE_INTEGER, () => ({}))).rejects.toThrow('Message not found');
});
