import React, { useState } from 'react';
import Modal from '../os/Modal';
import TokenImg from '../os/TokenImg';
import { useOS } from '../../context/OSContext';
import { aiJsonText, generateAiText, parseAiJsonArray } from '../../utils/aiTextGeneration';

interface Props {
    isOpen: boolean;
    onClose: () => void;
}

const NpcBatchModal: React.FC<Props> = ({ isOpen, onClose }) => {
    const { characters, apiConfig, addCharacter, updateCharacter, addToast } = useOS();
    const [prompt, setPrompt] = useState('');
    const [count, setCount] = useState(3);
    const [relatedIds, setRelatedIds] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);

    const toggleRelated = (id: string) => setRelatedIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);

    const generate = async () => {
        if (busy) return;
        setBusy(true);
        try {
            const related = characters.filter(character => relatedIds.includes(character.id));
            const relatedText = related.map(character => `- ${character.name}：${String(character.description || '').slice(0, 600)}${character.systemPrompt ? `\n  核心设定：${String(character.systemPrompt).slice(0, 900)}` : ''}`).join('\n');
            const countSafe = Math.max(1, Math.min(6, Math.round(count) || 3));
            const systemPrompt = '你是角色设定助手。请围绕给定角色创造与其有关联的 NPC，NPC 必须是独立人物，不抢主角，不要重复已有角色。只输出 JSON 数组，不要输出解释或 Markdown。每个元素格式：{"name":"NPC名字","description":"60字以内的简单人设，供角色列表显示","persona":"300-600字核心设定，包括性格、说话方式、背景以及与关联角色的互动方式","relations":{"给定角色名":"这个 NPC 与该角色的具体关系"}}。relations 必须覆盖用户给定的每一个关联角色。';
            const userPrompt = `${related.length ? `要把以下角色作为关联中心：\n${relatedText}\n` : '不指定关联中心，请创建有鲜明个性的独立 NPC。'}\n${prompt.trim() ? `用户额外提示：${prompt.trim()}\n` : ''}请生成 ${countSafe} 个 NPC。`;
            const raw = await generateAiText(apiConfig, systemPrompt, userPrompt, { maxTokens: 4000 });
            const rows = parseAiJsonArray(raw).filter((row): row is Record<string, any> => !!row && typeof row === 'object');
            if (!rows.length) throw new Error('AI 没有返回可用的 NPC 列表');
            let createdCount = 0;
            for (const row of rows.slice(0, countSafe)) {
                const name = aiJsonText(row.name, 40);
                if (!name) continue;
                const description = aiJsonText(row.description, 500) || '与关联角色有关的 NPC';
                const persona = aiJsonText(row.persona, 2000) || description;
                const rawRelations = row.relations && typeof row.relations === 'object' && !Array.isArray(row.relations) ? row.relations : {};
                const relations: Record<string, string> = {};
                for (const character of related) {
                    const value = aiJsonText(rawRelations[character.name], 120) || aiJsonText(rawRelations[character.id], 120);
                    if (value) relations[character.id] = value;
                }
                const created = await addCharacter();
                updateCharacter(created.id, {
                    isNpc: true,
                    name,
                    description,
                    systemPrompt: persona,
                    definedRelationships: Object.keys(relations).length ? { characters: relations } : undefined,
                });
                createdCount += 1;
            }
            if (!createdCount) throw new Error('AI 返回的 NPC 没有有效名字');
            addToast(`已创建 ${createdCount} 个关联 NPC`, 'success');
            setPrompt('');
            setRelatedIds([]);
            setCount(3);
            onClose();
        } catch (cause) {
            addToast(cause instanceof Error ? cause.message : 'NPC 生成失败，请检查 API 配置后重试', 'error');
        } finally {
            setBusy(false);
        }
    };

    return <Modal isOpen={isOpen} title="AI 批量创建 NPC" onClose={() => { if (!busy) onClose(); }} footer={
        <div className="flex w-full gap-2">
            <button type="button" disabled={busy} onClick={onClose} className="flex-1 rounded-xl bg-slate-100 py-3 text-sm font-semibold text-slate-600 disabled:opacity-40">取消</button>
            <button type="button" disabled={busy} onClick={() => void generate()} className="flex-[1.5] rounded-xl bg-primary py-3 text-sm font-bold text-white disabled:opacity-40">{busy ? '正在围绕设定生成…' : `生成并创建 ${count} 个 NPC`}</button>
        </div>
    }>
        <div className="space-y-4 pb-2">
            <section>
                <div className="flex items-center justify-between"><h3 className="text-sm font-bold text-slate-700">关联角色</h3><span className="text-[11px] text-slate-400">可多选，AI 会围绕这些角色创造 NPC</span></div>
                <div className="mt-2 flex flex-wrap gap-2">
                    {characters.map(character => <button type="button" key={character.id} aria-pressed={relatedIds.includes(character.id)} onClick={() => toggleRelated(character.id)} className={`flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold ${relatedIds.includes(character.id) ? 'border-primary bg-primary/10 text-primary' : 'border-slate-200 bg-white text-slate-500'}`}><TokenImg value={character.avatar} className="h-6 w-6 rounded-full object-cover" />{character.name}</button>)}
                    {characters.length === 0 && <p className="text-xs text-slate-400">还没有可关联的角色，也可以直接生成独立 NPC。</p>}
                </div>
            </section>
            <label className="block text-sm font-semibold text-slate-700">技能提示词 / 额外要求
                <textarea value={prompt} onChange={event => setPrompt(event.target.value)} placeholder="例如：围绕校园社团，生成几个性格不同的同学；其中一人和主角是旧识……" className="mt-2 min-h-24 w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-6 outline-none focus:border-primary" />
            </label>
            <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">生成数量
                <select aria-label="NPC 生成数量" value={count} onChange={event => setCount(Number(event.target.value))} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700">{[1, 2, 3, 4, 5, 6].map(value => <option key={value} value={value}>{value} 个</option>)}</select>
            </label>
            <p className="text-[11px] leading-relaxed text-slate-400">生成的 NPC 会归入「NPC」栏目，带有简短人设和与所选角色之间的关系；可稍后在角色详情里继续编辑或改回归类。</p>
        </div>
    </Modal>;
};

export default NpcBatchModal;
