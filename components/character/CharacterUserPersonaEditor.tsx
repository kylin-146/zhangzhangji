import React from 'react';
import type { CharacterUserPersona } from '../../utils/userPersona';

const FIELDS = [
    { key: 'name', label: '名字 / 称呼', placeholder: '留空沿用档案里的名字' },
    { key: 'appearance', label: '外貌', placeholder: '在 TA 面前的样子' },
    { key: 'supplement', label: '补充设定', placeholder: '只对这个角色补充的设定' },
] as const;

interface CharacterUserPersonaEditorProps {
    value?: CharacterUserPersona;
    onChange: (value: CharacterUserPersona) => void;
    /** 当前角色名，用来显示“角色会怎么称呼我”的预览和同名提示。 */
    characterName?: string;
    /** 全局个人档案里的名字，专属名字留空时沿用。 */
    fallbackName?: string;
    /** 其他角色的名字。与这里重名时，模型很容易把用户认成另一个角色。 */
    otherCharacterNames?: string[];
}

const normalizePersonaName = (name: string | undefined) => (name || '').trim().toLocaleLowerCase();

export default function CharacterUserPersonaEditor({ value = {}, onChange, characterName, fallbackName, otherCharacterNames = [] }: CharacterUserPersonaEditorProps) {
    const fieldClass = 'block w-full rounded-lg bg-slate-50 mt-1 p-2 text-slate-800 placeholder:text-slate-400 outline-none focus:ring-1 focus:ring-primary/40';
    const ownName = value.name?.trim() || '';
    const effectiveName = ownName || fallbackName?.trim() || '用户';
    const collidesWith = ownName
        ? otherCharacterNames.find(name => normalizePersonaName(name) === normalizePersonaName(ownName))
        : undefined;
    const hasAnyValue = Boolean(value.name?.trim() || value.appearance?.trim() || value.supplement?.trim());
    return <section className="border-t border-slate-100 pt-4 mt-4">
        <h3 className="text-sm font-bold text-slate-700">额外信息</h3>
        <p className="text-xs text-slate-400 my-3">留空沿用个人档案。这里只补充同一个人的不同侧面，原有经历与关系继续保留；另一个身份请使用新用户空间。</p>
        {characterName && <p data-persona-identity-preview="true" className="my-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
            在 {characterName} 面前，角色会称呼你为「{effectiveName}」。
            {ownName && fallbackName?.trim() && ownName !== fallbackName.trim() ? `它对应整体档案中的「${fallbackName.trim()}」，仍是同一个人。` : ''}
        </p>}
        {collidesWith && <p data-persona-name-collision="true" role="alert" className="my-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-700">
            「{ownName}」和另一位角色「{collidesWith}」同名。这样角色可能把你当成「{collidesWith}」。如果只是普通私聊，建议改回整体名字；确实是在演另一个身份时再保留。
        </p>}
        {FIELDS.map(({ key, label, placeholder }) => <label key={key} className="block text-xs text-slate-500 my-2">{label}
            {/* 名字是单行内容，用单行输入框；外貌和补充设定可能写几行，用不可拉伸的多行框 */}
            {key === 'name'
                ? <input value={value[key] || ''} onChange={e => onChange({ ...value, [key]: e.target.value })} placeholder={placeholder} className={fieldClass} />
                : <textarea value={value[key] || ''} onChange={e => onChange({ ...value, [key]: e.target.value })} placeholder={placeholder} rows={3} className={`${fieldClass} resize-none`} />}
        </label>)}
        <div className="mt-3 flex items-start justify-between gap-3">
            <p className="text-[10px] text-slate-400">修改自动保存，仅对当前角色生效。</p>
            {hasAnyValue && <button type="button" onClick={() => onChange({})} className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-500 active:bg-slate-50">
                清空专属文字资料
            </button>}
        </div>
    </section>;
}
