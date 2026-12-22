import { DB } from './db';
import type { APIConfig, CharacterProfile, UserProfile } from '../types';
import { dialogueMaxTokens, resolveDialogueApi } from './characterApi';
import { safeFetchJson, extractContent } from './safeApi';
import type { ShareableMusic } from './musicSharing';

export interface MusicComment {
    id: string;
    author: string;
    authorId?: string;
    text: string;
    createdAt: number;
}

const keyFor = (songId: number) => `music_comments_v1_${songId}`;

export async function readMusicComments(songId: number): Promise<MusicComment[]> {
    if (!Number.isSafeInteger(songId)) return [];
    const raw = await DB.getAsset(keyFor(songId));
    if (!raw) return [];
    try {
        const value = JSON.parse(raw);
        if (!Array.isArray(value)) return [];
        return value.filter((row): row is MusicComment =>
            !!row && typeof row.id === 'string' && typeof row.author === 'string' &&
            typeof row.text === 'string' && typeof row.createdAt === 'number' && Number.isFinite(row.createdAt)
        ).slice(-100);
    } catch { return []; }
}

/** Comment records are additive and scoped to one song. Invalid input never changes saved data. */
export async function addMusicComment(songId: number, author: string, text: string, authorId?: string): Promise<MusicComment> {
    const body = text.trim();
    if (!Number.isSafeInteger(songId)) throw new Error('歌曲编号无效');
    if (!body || body.length > 500) throw new Error('评论须为 1–500 字');
    const comment: MusicComment = {
        id: crypto.randomUUID(), author: author.trim().slice(0, 80) || '我',
        text: body, createdAt: Date.now(), ...(authorId ? { authorId } : {}),
    };
    const previous = await readMusicComments(songId);
    await DB.saveAsset(keyFor(songId), JSON.stringify([...previous, comment].slice(-100)));
    return comment;
}

/** Ask the selected character's configured dialogue API for one short comment. Never save failed or empty output. */
export async function generateCharacterMusicComment(options: {
    song: ShareableMusic;
    character: CharacterProfile;
    user: UserProfile;
    apiConfig: APIConfig;
}): Promise<MusicComment> {
    const { song, character, user, apiConfig } = options;
    const api = resolveDialogueApi(apiConfig, character);
    if (!api.baseUrl?.trim() || !api.model?.trim()) throw new Error('请先为角色配置对话 API');
    const history = await readMusicComments(song.id);
    const response = await safeFetchJson(api.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${api.apiKey || 'sk-none'}` },
        body: JSON.stringify({
            model: api.model,
            stream: false,
            temperature: api.temperature ?? 0.85,
            max_tokens: Math.min(400, dialogueMaxTokens(api)),
            messages: [
                { role: 'system', content: `你是${character.name}。${character.description || ''}\n${character.systemPrompt || ''}\n请以自己的口吻给一首歌留一条简短评论。不要冒充其他人；只输出评论正文，不要虚构听过尚未播放的音频细节。` },
                { role: 'user', content: `${(user.name || '我').slice(0, 80)}邀请你评论歌曲《${song.name.slice(0, 120)}》— ${(song.artists || '未知歌手').slice(0, 120)}。已有评论：${history.slice(-5).map(c => `${c.author.slice(0, 80)}：${c.text.slice(0, 200)}`).join('；') || '无'}` },
            ],
        }),
    }, 0, 0, { appId: 'music', appName: '音乐', charId: character.id, charName: character.name, purpose: '角色歌曲评论' });
    const text = extractContent(response)?.trim();
    if (!text) throw new Error('角色没有返回评论');
    return addMusicComment(song.id, character.name, text.slice(0, 500), character.id);
}
