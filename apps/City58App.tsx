import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOS } from '../context/OSContext';
import EconomyPaymentPicker from '../components/EconomyPaymentPicker';
import BackButton from '../components/os/BackButton';
import './city58Messages.css';
import {
    CITY58_CHANGED,
    applyCityJob,
    buyCityPropertySale,
    createCityCompany,
    decideCityApplication,
    getCity58OwnerAssets,
    getCity58State,
    listCityPropertyForSale,
    listCity58HousingDecisions,
    postCityJob,
    rentCityRental,
    runCity58RoleActions,
    addCity58AiMarketContent,
    city58UnreadCount,
    openCity58Conversation,
    readCity58Conversation,
    sendCity58Message,
} from '../utils/xiaoshoujiCity58';
import { extractJson, safeFetchJson } from '../utils/safeApi';
import type { City58Company, City58ConversationSource, City58Job, City58Rental } from '../utils/xiaoshoujiCity58';
import { buyProperty, listProperties } from '../utils/xiaoshoujiProperties';
import type { EconomyOwner, EconomyPayment } from '../utils/xiaoshoujiEconomy';

type Tab = 'home' | 'jobs' | 'housing' | 'messages' | 'companies' | 'me';
type HousingTab = 'buy' | 'sell' | 'rent';
type Actor = { id: string; name: string; owner: EconomyOwner };
type CityState = Awaited<ReturnType<typeof getCity58State>>;
type PropertyRow = Awaited<ReturnType<typeof listProperties>>[number];
type OwnerAssets = Awaited<ReturnType<typeof getCity58OwnerAssets>>;

const money = (value: number) => `¥${(value / 100).toFixed(2)}`;
const ownerKey = (owner: EconomyOwner) => owner.kind === 'player' ? 'player' : `character:${owner.characterId}`;
const sameOwner = (a: EconomyOwner, b: EconomyOwner) => ownerKey(a) === ownerKey(b);

export default function City58App() {
    const { closeApp, characters, userProfile, apiConfig } = useOS();
    const [tab, setTab] = useState<Tab>('home');
    const [housingTab, setHousingTab] = useState<HousingTab>('buy');
    const [actorId, setActorId] = useState('player');
    const [state, setState] = useState<CityState | null>(null);
    const [properties, setProperties] = useState<PropertyRow[]>([]);
    const [decisions, setDecisions] = useState<Awaited<ReturnType<typeof listCity58HousingDecisions>>>([]);
    const [allAssets, setAllAssets] = useState<Array<{ actor: Actor; assets: OwnerAssets }>>([]);
    const [payment, setPayment] = useState<EconomyPayment>({ kind: 'wallet', channel: 'wechat' });
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [query, setQuery] = useState('');
    const [companyFormOpen, setCompanyFormOpen] = useState(false);
    const [companyName, setCompanyName] = useState('');
    const [companyIndustry, setCompanyIndustry] = useState('本地服务');
    const [companyDescription, setCompanyDescription] = useState('');
    const [companyCapital, setCompanyCapital] = useState('500');
    const [jobFormOpen, setJobFormOpen] = useState(false);
    const [jobTitle, setJobTitle] = useState('');
    const [jobSalary, setJobSalary] = useState('30');
    const [jobDescription, setJobDescription] = useState('');
    const [jobCity, setJobCity] = useState('本市');
    const [salePropertyId, setSalePropertyId] = useState<string | null>(null);
    const [salePrice, setSalePrice] = useState('');
    const [conversationId, setConversationId] = useState<string | null>(null);
    const [messageDraft, setMessageDraft] = useState('');
    const [messageFilter, setMessageFilter] = useState<'all' | 'unread'>('all');
    const messageEndRef = useRef<HTMLDivElement>(null);
    const autoRoleRanRef = useRef(false);

    const actors: Actor[] = useMemo(() => [
        { id: 'player', name: userProfile.name || '我', owner: { kind: 'player' } },
        ...characters.map(character => ({ id: character.id, name: character.name, owner: { kind: 'character' as const, characterId: character.id } })),
    ], [characters, userProfile.name]);
    const actor = actors.find(item => item.id === actorId) || actors[0];
    const names = useMemo(() => new Map(actors.map(item => [item.id, item.name])), [actors]);
    const ownerName = useCallback((owner: EconomyOwner) => {
        if (owner.kind === 'player') return userProfile.name || '我';
        return characters.find(character => character.id === owner.characterId)?.name || '平台';
    }, [characters, userProfile.name]);

    useEffect(() => {
        if (!actors.some(item => item.id === actorId) && actors[0]) setActorId(actors[0].id);
    }, [actors, actorId]);
    useEffect(() => {
        setPayment({ kind: 'wallet', channel: 'wechat' });
        setConversationId(null);
        setMessageDraft('');
    }, [actorId]);

    const load = useCallback(async () => {
        const [nextState, nextProperties, nextDecisions] = await Promise.all([
            getCity58State(), listProperties(), listCity58HousingDecisions(),
        ]);
        setState(nextState);
        setProperties(nextProperties);
        setDecisions(nextDecisions.slice(0, 8));
        const assets = await Promise.all(actors.map(async item => ({ actor: item, assets: await getCity58OwnerAssets(item.owner) })));
        setAllAssets(assets);
        setLoading(false);
    }, [actors]);

    useEffect(() => {
        let alive = true;
        const tick = () => { if (alive) void load().catch(() => { if (alive) setLoading(false); }); };
        void tick();
        const timer = window.setInterval(tick, 3000);
        const onChanged = () => { if (alive) void load().catch(() => {}); };
        window.addEventListener(CITY58_CHANGED, onChanged);
        return () => { alive = false; window.clearInterval(timer); window.removeEventListener(CITY58_CHANGED, onChanged); };
    }, [load]);

    // 角色会自己行动：每天首次打开 58 同城时按各自钱包执行一次，也保留手动触发按钮。
    useEffect(() => {
        if (autoRoleRanRef.current || loading || busy || !state || characters.length === 0) return;
        const today = new Date().toISOString().slice(0, 10);
        const marker = 'city58_auto_role_action_date';
        try {
            if (localStorage.getItem(marker) === today) { autoRoleRanRef.current = true; return; }
            localStorage.setItem(marker, today);
        } catch { /* 无 localStorage 时仍允许本次手动按钮 */ }
        autoRoleRanRef.current = true;
        void (async () => {
            try {
                const logs = await runCity58RoleActions(characters.map(character => ({ id: character.id, name: character.name })));
                const acted = logs.filter(line => !line.endsWith('暂时没有行动'));
                if (acted.length) {
                    setMessage(acted.join('；'));
                    await load();
                }
            } catch { /* 角色行动失败不影响页面 */ }
        })();
    }, [loading, busy, state, characters, load]);

    const assets = allAssets.find(item => item.actor.id === actor.id)?.assets;
    const myCompany = state?.companies.find(company => sameOwner(company.owner, actor.owner));
    const myProperties = properties.filter(row => row.ownership && sameOwner(row.ownership.owner, actor.owner));
    const availableSales = state?.sales.filter(item => item.status === 'listed') || [];
    const myApplications = state?.applications.filter(item => sameOwner(item.applicant, actor.owner)) || [];
    const ownerApplications = myCompany && state
        ? state.applications.filter(item => item.companyId === myCompany.id && item.status === 'applied')
        : [];
    const searchText = query.trim().toLowerCase();
    const filteredJobs = (state?.jobs || []).filter(job => !searchText || [job.title, job.companyName, job.city, job.description].some(value => value.toLowerCase().includes(searchText)));
    const filteredCompanies = (state?.companies || []).filter(company => !searchText || [company.name, company.industry, company.city, company.description].some(value => value.toLowerCase().includes(searchText)));
    const conversations = (state?.conversations || [])
        .filter(item => item.participants.some(participant => sameOwner(participant, actor.owner)))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    const unreadTotal = conversations.reduce((count, item) => count + city58UnreadCount(item, actor.owner), 0);
    const activeConversation = conversations.find(item => item.id === conversationId);
    const contactName = (source: City58ConversationSource, sourceId: string, other: EconomyOwner) => {
        if (source === 'job') return state?.jobs.find(item => item.id === sourceId)?.companyName || ownerName(other);
        if (source === 'company') return state?.companies.find(item => item.id === sourceId)?.name || ownerName(other);
        if (other.kind === 'character' && other.characterId.startsWith('__city58_')) return source === 'rental' ? '房东' : '卖家';
        return ownerName(other);
    };

    useEffect(() => {
        if (tab !== 'messages' || !activeConversation) return;
        if (city58UnreadCount(activeConversation, actor.owner) > 0) {
            void readCity58Conversation(activeConversation.id, actor.owner).catch(() => setMessage('消息标记已读失败'));
        }
    }, [tab, activeConversation, actor.owner]);
    useEffect(() => {
        if (tab === 'messages' && activeConversation) messageEndRef.current?.scrollIntoView({ block: 'end' });
    }, [tab, conversationId, activeConversation?.messages.length]);

    async function contact(source: City58ConversationSource, sourceId: string) {
        if (busy) return;
        setBusy(true); setMessage('');
        try {
            const conversation = await openCity58Conversation(source, sourceId, actor.owner);
            setConversationId(conversation.id);
            setMessageDraft('');
            setTab('messages');
            setQuery('');
            await load();
        } catch (cause) { setMessage(cause instanceof Error ? cause.message : '打开会话失败'); }
        finally { setBusy(false); }
    }

    async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!activeConversation || !messageDraft.trim() || busy) return;
        setBusy(true); setMessage('');
        try {
            await sendCity58Message(activeConversation.id, actor.owner, messageDraft);
            setMessageDraft('');
            await load();
        } catch (cause) { setMessage(cause instanceof Error ? cause.message : '发送失败'); }
        finally { setBusy(false); }
    }

    async function run(action: () => Promise<unknown>, success?: string | ((result: unknown) => string)) {
        if (busy) return;
        setBusy(true); setMessage('');
        try {
            const result = await action();
            if (success !== undefined) setMessage(typeof success === 'function' ? success(result) : success);
            await load();
        } catch (cause) {
            setMessage(cause instanceof Error ? cause.message : '操作失败');
        } finally { setBusy(false); }
    }

    async function createCompany() {
        if (!actor) return;
        await run(async () => {
            const capital = Number(companyCapital);
            if (!Number.isFinite(capital) || capital <= 0) throw new Error('请输入有效注册资本');
            await createCityCompany({ owner: actor.owner, name: companyName, industry: companyIndustry, description: companyDescription, capitalCents: Math.round(capital * 100) });
            setCompanyFormOpen(false); setCompanyName(''); setCompanyDescription('');
        }, '公司已成立，并自动放出了一个基础岗位');
    }

    async function postJob() {
        if (!myCompany) return;
        await run(async () => {
            const salary = Number(jobSalary);
            if (!Number.isFinite(salary) || salary <= 0) throw new Error('请输入有效工资');
            await postCityJob({ owner: actor.owner, companyId: myCompany.id, title: jobTitle, salaryCents: Math.round(salary * 100), description: jobDescription, city: jobCity });
            setJobFormOpen(false); setJobTitle(''); setJobDescription('');
        }, '岗位已发布');
    }

    async function generateAiContent() {
        if (busy) return;
        if (!apiConfig?.baseUrl || !apiConfig?.model) {
            setMessage('请先在设置里配置 API，再让 AI 生成同城内容');
            return;
        }
        setBusy(true); setMessage('AI 正在生成同城公司和租房内容…');
        try {
            const data = await safeFetchJson(
                `${apiConfig.baseUrl.replace(/\/+$/, '')}/chat/completions`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiConfig.apiKey || 'sk-none'}` },
                    body: JSON.stringify({
                        model: apiConfig.model,
                        messages: [{
                            role: 'user',
                            content: '你是58同城内容生成器。只输出 JSON 对象，不要 Markdown，不要解释。格式：'
                                + '{"companies":[{"name":"","industry":"","city":"本市","description":"","jobs":[{"title":"","salaryYuan":300,"description":""}]}],'
                                + '"rentals":[{"title":"","city":"本市","area":"","description":"","rentYuan":2600,"depositYuan":2600}]}。'
                                + '生成 2 家本地公司（每家公司 1-2 个岗位）和 2 条本地租房信息；中文、生活化、工资和租金在 100-8000 元之间。',
                        }],
                        temperature: 0.85, max_tokens: 1600, stream: false,
                    }),
                    __sullyFixedOutputLimit: true,
                },
                1, 0, { appName: '58同城', purpose: '同城内容生成' },
            );
            const raw = String(data?.choices?.[0]?.message?.content || '');
            const parsed = extractJson(raw, { silent: true });
            if (!parsed || typeof parsed !== 'object') throw new Error('AI 没有返回有效 JSON，请稍后再试');
            const source = parsed as { companies?: unknown[]; rentals?: unknown[] };
            const companies = (Array.isArray(source.companies) ? source.companies : []).slice(0, 4).map((item: any) => ({
                name: String(item?.name || '').trim().slice(0, 30),
                industry: String(item?.industry || '本地服务').trim().slice(0, 20),
                city: String(item?.city || '本市').trim().slice(0, 20),
                description: String(item?.description || '').trim().slice(0, 200),
                jobs: (Array.isArray(item?.jobs) ? item.jobs : []).slice(0, 4).map((job: any) => ({
                    title: String(job?.title || '').trim().slice(0, 30),
                    salaryCents: Math.max(1, Math.round(Number(job?.salaryYuan) * 100)) || 1,
                    description: String(job?.description || '').trim().slice(0, 300),
                })),
            })).filter((item: { name: string }) => item.name);
            const rentals = (Array.isArray(source.rentals) ? source.rentals : []).slice(0, 4).map((item: any) => ({
                title: String(item?.title || '').trim().slice(0, 30),
                city: String(item?.city || '本市').trim().slice(0, 20),
                area: String(item?.area || '同城').trim().slice(0, 40),
                description: String(item?.description || '').trim().slice(0, 200),
                rentCents: Math.max(1, Math.round(Number(item?.rentYuan) * 100)) || 1,
                depositCents: Math.max(0, Math.round(Number(item?.depositYuan) * 100)) || 0,
            })).filter((item: { title: string }) => item.title);
            const result = await addCity58AiMarketContent({ companies, rentals });
            setMessage(`AI 生成了 ${result.companies} 家公司、${result.jobs} 个岗位、${result.rentals} 条租房信息`);
            await load();
        } catch (cause) {
            setMessage(cause instanceof Error ? cause.message : 'AI 生成失败');
        } finally { setBusy(false); }
    }

    async function rent(rental: City58Rental) {
        await run(() => rentCityRental(rental.id, actor.owner), `租下了${rental.title}，已支付押金与首月房租`);
    }

    async function startSale(propertyId: string) {
        setSalePropertyId(propertyId);
        const property = properties.find(row => row.property.id === propertyId)?.property;
        setSalePrice(property ? String(property.priceCents / 100) : '');
    }

    async function submitSale() {
        if (!salePropertyId) return;
        await run(async () => {
            const price = Number(salePrice);
            if (!Number.isFinite(price) || price <= 0) throw new Error('请输入有效挂牌价');
            await listCityPropertyForSale(salePropertyId, actor.owner, Math.round(price * 100));
            setSalePropertyId(null); setSalePrice('');
        }, '房源已挂牌，其他角色和玩家可以购买');
    }

    const renderJob = (job: City58Job) => {
        const applied = state?.applications.some(item => item.jobId === job.id && sameOwner(item.applicant, actor.owner) && item.status === 'applied');
        return (
            <article key={job.id} className="rounded-2xl bg-white p-4 text-left shadow-sm">
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <h3 className="truncate text-[15px] font-bold text-slate-900">{job.title}</h3>
                        <p className="mt-1 text-[11px] text-slate-400">{job.companyName} · {job.city}</p>
                    </div>
                    <span className="shrink-0 text-[14px] font-black text-orange-600">{money(job.salaryCents)}<span className="text-[10px] font-normal text-slate-400">/月</span></span>
                </div>
                <p className="mt-2 text-[12px] leading-5 text-slate-500">{job.description}</p>
                <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-300">岗位编号 {job.id.slice(-8)}</span>
                    <span className="flex shrink-0 items-center gap-2">
                    {!sameOwner(state?.companies.find(company => company.id === job.companyId)?.owner || actor.owner, actor.owner) &&
                        <button type="button" disabled={busy} onClick={() => void contact('job', job.id)} className="rounded-full bg-orange-50 px-3 py-2 text-[12px] font-bold text-orange-700 disabled:opacity-40">联系招聘方</button>}
                    <button type="button" disabled={busy || applied} onClick={() => void run(() => applyCityJob(job.id, actor.owner), '已投递，等待公司回应')}
                        className="rounded-full bg-orange-500 px-4 py-2 text-[12px] font-bold text-white disabled:bg-slate-200 disabled:text-slate-500">
                        {applied ? '已投递' : '应聘'}
                    </button></span>
                </div>
            </article>
        );
    };

    const renderCompany = (company: City58Company) => {
        const jobs = state?.jobs.filter(job => job.companyId === company.id) || [];
        const mine = sameOwner(company.owner, actor.owner);
        return (
            <article key={company.id} className="rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <h3 className="truncate text-[15px] font-bold text-slate-900">{company.name}</h3>
                            {mine && <span className="shrink-0 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-700">我的公司</span>}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">{company.industry} · {company.city} · {jobs.length} 个岗位</p>
                    </div>
                    <span className="shrink-0 text-[12px] font-bold text-slate-500">{money(company.capitalCents)}</span>
                </div>
                <p className="mt-2 text-[12px] leading-5 text-slate-500">{company.description}</p>
                <div className="mt-2 flex items-center justify-between gap-2"><p className="min-w-0 truncate text-[10px] text-slate-400">老板：{ownerName(company.owner)}</p>
                    {!mine && <button type="button" disabled={busy} onClick={() => void contact('company', company.id)} className="shrink-0 rounded-full bg-orange-50 px-3 py-1.5 text-[11px] font-bold text-orange-700 disabled:opacity-40">联系公司</button>}
                </div>
                {mine && (
                    <div className="mt-3 space-y-2">
                        {ownerApplications.length === 0 && <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-400">还没有人投递岗位</p>}
                        {ownerApplications.map(application => (
                            <div key={application.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                                <span className="min-w-0 truncate text-[11px] text-slate-600">{ownerName(application.applicant)} 应聘 {application.jobTitle}</span>
                                <span className="flex shrink-0 gap-1.5">
                                    <button type="button" disabled={busy} onClick={() => void run(() => decideCityApplication(application.id, actor.owner, 'hired'), '已录用，首月工资已从公司账户支付')}
                                        className="rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40">录用</button>
                                    <button type="button" disabled={busy} onClick={() => void run(() => decideCityApplication(application.id, actor.owner, 'rejected'), '已拒绝')}
                                        className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-slate-500 disabled:opacity-40">拒绝</button>
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </article>
        );
    };

    const renderHome = () => (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5 no-scrollbar">
            {message && <div role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{message}</div>}
            <section className="mt-3 rounded-3xl bg-gradient-to-br from-orange-500 to-red-500 p-5 text-white shadow-sm">
                <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">58 · 本地生活</div>
                <h2 className="mt-1 text-[23px] font-black leading-tight">找工作，找房子，<br />开公司，都在同城</h2>
                <p className="mt-2 max-w-[92%] text-[12px] leading-5 text-white/80">玩家和角色都能招聘、应聘、租房、买房卖房。钱从各自的钱包出，也能在「我的」里看资产。</p>
                <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" onClick={() => { setTab('jobs'); setQuery(''); }} className="rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-orange-700">找工作</button>
                    <button type="button" onClick={() => { setTab('housing'); setHousingTab('buy'); setQuery(''); }} className="rounded-full bg-white/20 px-3 py-1.5 text-[11px] font-bold text-white">找房子</button>
                    <button type="button" onClick={() => { setTab('companies'); setQuery(''); }} className="rounded-full bg-white/20 px-3 py-1.5 text-[11px] font-bold text-white">开公司</button>
                </div>
            </section>
            <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                    { label: '在招岗位', value: state?.jobs.length || 0, tab: 'jobs' as const, emoji: '💼' },
                    { label: '可看房源', value: properties.length, tab: 'housing' as const, emoji: '🏠' },
                    { label: '入驻公司', value: state?.companies.length || 0, tab: 'companies' as const, emoji: '🏢' },
                ].map(item => (
                    <button key={item.label} type="button" onClick={() => { setTab(item.tab); if (item.tab === 'housing') setHousingTab('buy'); setQuery(''); }}
                        className="rounded-2xl bg-white p-3 text-left shadow-sm">
                        <div className="text-xl">{item.emoji}</div>
                        <div className="mt-2 text-[18px] font-black text-slate-900">{item.value}</div>
                        <div className="text-[11px] text-slate-400">{item.label}</div>
                    </button>
                ))}
            </div>
            <div className="mt-4 flex items-center justify-between px-1">
                <h2 className="text-[14px] font-bold text-slate-800">同城热门岗位</h2>
                <button type="button" onClick={() => setTab('jobs')} className="text-[11px] text-orange-600">查看全部</button>
            </div>
            <div className="mt-2 space-y-2">{(state?.jobs || []).slice(0, 3).map(renderJob)}</div>
            <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3 className="text-[14px] font-bold text-slate-800">AI 生成同城内容</h3>
                        <p className="mt-1 text-[11px] leading-5 text-slate-400">让模型生成新的公司、岗位和租房信息，补充到 58 同城市场。</p>
                    </div>
                    <button type="button" disabled={busy || !apiConfig?.baseUrl || !apiConfig?.model} onClick={() => void generateAiContent()}
                        className="shrink-0 rounded-full bg-orange-500 px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-40">
                        {busy ? '生成中…' : 'AI 生成'}
                    </button>
                </div>
            </div>
            <div className="mt-3 rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                    <div>
                        <h3 className="text-[14px] font-bold text-slate-800">让角色自己在这座城市行动</h3>
                        <p className="mt-1 text-[11px] leading-5 text-slate-400">每天首次打开会自动行动：有资本就开公司，买得起就买房，其次租房，最后投递岗位。每位角色只花自己的钱。</p>
                    </div>
                </div>
                <button type="button" disabled={busy || characters.length === 0} onClick={() => void run(async () => {
                    return await runCity58RoleActions(characters.map(character => ({ id: character.id, name: character.name })));
                }, result => Array.isArray(result) && result.length ? result.join('；') : '角色暂时没有行动')}
                    className="mt-3 w-full rounded-xl bg-slate-900 py-2.5 text-[12px] font-bold text-white disabled:opacity-40">
                    {busy ? '行动中…' : '让角色行动'}
                </button>
            </div>
        </div>
    );

    const renderJobs = () => (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5 no-scrollbar">
            {message && <div role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{message}</div>}
            <div className="mt-3 flex items-center justify-between px-1">
                <h2 className="text-[15px] font-bold text-slate-900">招聘 · {filteredJobs.length} 个岗位</h2>
                <span className="text-[11px] text-slate-400">当前应聘者：{actor.name}</span>
            </div>
            <div className="mt-2 space-y-2">
                {filteredJobs.map(renderJob)}
                {!loading && filteredJobs.length === 0 && <div className="rounded-2xl bg-white py-16 text-center text-sm text-slate-400">没有找到相关岗位</div>}
            </div>
        </div>
    );

    const renderHousing = () => (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5 no-scrollbar">
            {message && <div role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{message}</div>}
            <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                    { id: 'buy' as const, label: '买房', emoji: '🏡' },
                    { id: 'sell' as const, label: '卖房', emoji: '🏷️' },
                    { id: 'rent' as const, label: '租房', emoji: '🔑' },
                ].map(item => (
                    <button key={item.id} type="button" onClick={() => { setHousingTab(item.id); setSalePropertyId(null); }}
                        className={`rounded-xl py-2.5 text-[12px] font-bold ${housingTab === item.id ? 'bg-orange-500 text-white' : 'bg-white text-slate-600'}`}>
                        {item.emoji} {item.label}
                    </button>
                ))}
            </div>
            <div className="mt-3 rounded-2xl bg-white p-3 shadow-sm">
                <EconomyPaymentPicker actorId={actor.id} payment={payment} onChange={setPayment} names={names} />
            </div>
            {housingTab === 'buy' && (
                <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between px-1"><h2 className="text-[14px] font-bold text-slate-800">在售房源</h2><span className="text-[11px] text-slate-400">{properties.length} 套</span></div>
                    {properties.map(row => {
                        const ownership = row.ownership;
                        const mine = ownership ? sameOwner(ownership.owner, actor.owner) : false;
                        return (
                            <article key={row.property.id} className="rounded-2xl bg-white p-4 shadow-sm">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <h3 className="truncate text-[15px] font-bold text-slate-900">{row.property.name}</h3>
                                        <p className="mt-1 text-[11px] text-slate-400">{row.property.city} · {row.property.area}</p>
                                    </div>
                                    <span className="shrink-0 text-[15px] font-black text-orange-600">{money(row.property.priceCents)}</span>
                                </div>
                                <p className="mt-2 text-[12px] leading-5 text-slate-500">{row.property.description}</p>
                                <div className="mt-3 flex items-center justify-between gap-2">
                                    <span className="min-w-0 truncate text-[11px] text-slate-400">{ownership ? `产权：${ownerName(ownership.owner)}` : '暂未成交'}</span>
                                    {ownership ? <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-[11px] text-slate-500">{mine ? '我的房产' : '已售'}</span>
                                        : <button type="button" disabled={busy} onClick={() => void run(() => buyProperty(row.property.id, actor.owner, payment), `买下了${row.property.name}`)}
                                            className="shrink-0 rounded-full bg-orange-500 px-4 py-2 text-[12px] font-bold text-white disabled:opacity-40">购买</button>}
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}
            {housingTab === 'sell' && (
                <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between px-1"><h2 className="text-[14px] font-bold text-slate-800">我的房产</h2><span className="text-[11px] text-slate-400">{myProperties.length} 套</span></div>
                    {myProperties.length === 0 && <div className="rounded-2xl bg-white py-12 text-center text-sm text-slate-400">你名下还没有房产，先去「买房」</div>}
                    {myProperties.map(row => (
                        <article key={row.property.id} className="rounded-2xl bg-white p-4 shadow-sm">
                            <div className="flex items-start justify-between gap-2">
                                <div><h3 className="text-[15px] font-bold text-slate-900">{row.property.name}</h3><p className="mt-1 text-[11px] text-slate-400">{row.property.city} · {row.property.area}</p></div>
                                <button type="button" disabled={busy} onClick={() => void startSale(row.property.id)} className="rounded-full bg-orange-100 px-3 py-1.5 text-[11px] font-bold text-orange-700">挂牌出售</button>
                            </div>
                            {salePropertyId === row.property.id && (
                                <div className="mt-3 flex items-center gap-2">
                                    <input aria-label="挂牌价" type="number" min="0.01" step="0.01" value={salePrice} onChange={event => setSalePrice(event.target.value)}
                                        className="min-h-10 min-w-0 flex-1 rounded-xl border border-orange-200 px-3 text-sm outline-none" placeholder="挂牌价(元)" />
                                    <button type="button" disabled={busy} onClick={() => void submitSale()} className="rounded-xl bg-orange-500 px-4 py-2 text-[12px] font-bold text-white">确定</button>
                                </div>
                            )}
                        </article>
                    ))}
                    <div className="mt-4 flex items-center justify-between px-1"><h2 className="text-[14px] font-bold text-slate-800">同城挂牌房源</h2><span className="text-[11px] text-slate-400">{availableSales.length} 套</span></div>
                    {availableSales.map(sale => {
                        const property = properties.find(row => row.property.id === sale.propertyId)?.property;
                        if (!property) return null;
                        const mine = sameOwner(sale.seller, actor.owner);
                        return (
                            <article key={sale.id} className="rounded-2xl bg-white p-4 shadow-sm">
                                <div className="flex items-start justify-between gap-2">
                                    <div><h3 className="text-[15px] font-bold text-slate-900">{property.name}</h3><p className="mt-1 text-[11px] text-slate-400">卖家：{ownerName(sale.seller)}</p></div>
                                    <span className="text-[15px] font-black text-orange-600">{money(sale.askingPriceCents)}</span>
                                </div>
                                {!mine && <div className="mt-3 flex gap-2"><button type="button" disabled={busy} onClick={() => void contact('sale', sale.id)} className="rounded-xl bg-orange-50 px-3 py-2.5 text-[12px] font-bold text-orange-700 disabled:opacity-40">联系卖家</button>
                                    <button type="button" disabled={busy} onClick={() => void run(() => buyCityPropertySale(sale.id, actor.owner, payment), '已买下这套二手房')}
                                    className="min-w-0 flex-1 rounded-xl bg-orange-500 py-2.5 text-[12px] font-bold text-white disabled:opacity-40">购买</button></div>}
                                {mine && <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-400">这是你自己的挂牌</div>}
                            </article>
                        );
                    })}
                    {availableSales.length === 0 && <div className="rounded-2xl bg-white py-10 text-center text-sm text-slate-400">还没有人挂牌卖房</div>}
                </div>
            )}
            {housingTab === 'rent' && (
                <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between px-1"><h2 className="text-[14px] font-bold text-slate-800">可租房源</h2><span className="text-[11px] text-slate-400">{state?.rentals.length || 0} 套</span></div>
                    {(state?.rentals || []).map(rental => (
                        <article key={rental.id} className="rounded-2xl bg-white p-4 shadow-sm">
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0"><h3 className="truncate text-[15px] font-bold text-slate-900">{rental.title}</h3><p className="mt-1 text-[11px] text-slate-400">{rental.city} · {rental.area} · 房东：{ownerName(rental.owner)}</p></div>
                                <span className="shrink-0 text-[14px] font-black text-orange-600">{money(rental.rentCents)}<span className="text-[10px] font-normal text-slate-400">/月</span></span>
                            </div>
                            <p className="mt-2 text-[12px] leading-5 text-slate-500">{rental.description}</p>
                            <div className="mt-3 flex items-center justify-between gap-2">
                                <span className="text-[11px] text-slate-400">押金 {money(rental.depositCents)}</span>
                                <span className="flex shrink-0 items-center gap-2">
                                {!sameOwner(rental.owner, actor.owner) && <button type="button" disabled={busy} onClick={() => void contact('rental', rental.id)} className="rounded-full bg-orange-50 px-3 py-2 text-[11px] font-bold text-orange-700 disabled:opacity-40">联系房东</button>}
                                {rental.status === 'rented'
                                    ? <span className="rounded-full bg-slate-100 px-3 py-1.5 text-[11px] text-slate-500">已租给 {rental.tenant ? ownerName(rental.tenant) : '别人'}</span>
                                    : <button type="button" disabled={busy} onClick={() => void rent(rental)} className="rounded-full bg-orange-500 px-4 py-2 text-[12px] font-bold text-white disabled:opacity-40">租下</button>}
                                </span>
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </div>
    );

    const renderCompanies = () => (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5 no-scrollbar">
            {message && <div role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{message}</div>}
            <div className="mt-3 flex items-center justify-between px-1">
                <h2 className="text-[15px] font-bold text-slate-900">同城公司</h2>
                <button type="button" onClick={() => setCompanyFormOpen(open => !open)} className="rounded-full bg-orange-500 px-3 py-1.5 text-[11px] font-bold text-white">{myCompany ? '我已有公司' : companyFormOpen ? '收起' : '开公司'}</button>
            </div>
            {companyFormOpen && !myCompany && (
                <div className="mt-3 space-y-2 rounded-2xl bg-white p-4 shadow-sm">
                    <h3 className="text-[14px] font-bold text-slate-800">开一家公司</h3>
                    <p className="text-[11px] leading-5 text-slate-400">注册资本会从当前身份的钱包转入公司账户，之后用来发工资和经营。</p>
                    <input aria-label="公司名称" value={companyName} onChange={event => setCompanyName(event.target.value)} placeholder="公司名称" className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none" />
                    <input aria-label="公司行业" value={companyIndustry} onChange={event => setCompanyIndustry(event.target.value)} placeholder="行业" className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none" />
                    <textarea aria-label="公司介绍" value={companyDescription} onChange={event => setCompanyDescription(event.target.value)} placeholder="公司简介" className="min-h-20 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none" />
                    <label className="block text-[12px] text-slate-600">注册资本（元）
                        <input aria-label="注册资本" type="number" min="100" step="1" value={companyCapital} onChange={event => setCompanyCapital(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none" />
                    </label>
                    <button type="button" disabled={busy} onClick={() => void createCompany()} className="w-full rounded-xl bg-orange-500 py-2.5 text-[12px] font-bold text-white disabled:opacity-40">成立公司</button>
                </div>
            )}
            <div className="mt-2 space-y-2">
                {filteredCompanies.map(renderCompany)}
                {!loading && filteredCompanies.length === 0 && <div className="rounded-2xl bg-white py-16 text-center text-sm text-slate-400">没有找到相关公司</div>}
            </div>
            {myCompany && (
                <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                        <div><h3 className="text-[14px] font-bold text-slate-800">我的公司 · 招聘</h3><p className="mt-1 text-[11px] text-slate-400">{myCompany.name}</p></div>
                        <button type="button" onClick={() => setJobFormOpen(open => !open)} className="rounded-full bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white">{jobFormOpen ? '收起' : '发布岗位'}</button>
                    </div>
                    {jobFormOpen && (
                        <div className="mt-3 space-y-2">
                            <input aria-label="岗位名称" value={jobTitle} onChange={event => setJobTitle(event.target.value)} placeholder="岗位名称" className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none" />
                            <div className="grid grid-cols-2 gap-2">
                                <input aria-label="岗位工资" type="number" min="0.01" step="0.01" value={jobSalary} onChange={event => setJobSalary(event.target.value)} placeholder="月薪(元)" className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm outline-none" />
                                <input aria-label="工作城市" value={jobCity} onChange={event => setJobCity(event.target.value)} placeholder="城市" className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm outline-none" />
                            </div>
                            <textarea aria-label="岗位描述" value={jobDescription} onChange={event => setJobDescription(event.target.value)} placeholder="岗位描述" className="min-h-16 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none" />
                            <button type="button" disabled={busy} onClick={() => void postJob()} className="w-full rounded-xl bg-orange-500 py-2.5 text-[12px] font-bold text-white disabled:opacity-40">发布</button>
                        </div>
                    )}
                    <div className="mt-3 space-y-2">
                        {(state?.jobs || []).filter(job => job.companyId === myCompany.id).map(job => (
                            <div key={job.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                                <div className="min-w-0"><div className="truncate text-[12px] font-bold text-slate-700">{job.title}</div><div className="text-[10px] text-slate-400">{money(job.salaryCents)}/月</div></div>
                                <span className="shrink-0 text-[10px] text-slate-400">招聘中</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );

    const renderMessages = () => {
        if (activeConversation) {
            const other = activeConversation.participants.find(participant => !sameOwner(participant, actor.owner))!;
            const name = contactName(activeConversation.source, activeConversation.sourceId, other);
            return <section className="city58-chat flex min-h-0 flex-1 flex-col" aria-label={`与${name}的会话`}>
                <div className="city58-chat-heading flex shrink-0 items-center gap-2 border-b border-slate-100 bg-white px-4 py-2">
                    <BackButton onClick={() => { setConversationId(null); setMessageDraft(''); }} aria-label="返回消息列表" />
                    <div className="min-w-0 flex-1"><h2 className="truncate text-[15px] font-bold text-slate-900">{name}</h2><p className="truncate text-[11px] text-slate-500">{activeConversation.subject}</p></div>
                    <span className="rounded-full bg-orange-50 px-2 py-1 text-[10px] font-medium text-orange-700">{activeConversation.source === 'job' || activeConversation.source === 'company' ? '招聘' : '房产'}</span>
                </div>
                {message && <div role="status" className="mx-4 mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{message}</div>}
                <div className="city58-chat-log min-h-0 flex-1 overflow-y-auto px-4 py-4" role="log" aria-label="会话消息">
                    {activeConversation.messages.length === 0 && <div className="city58-empty mx-auto mt-12 max-w-[240px] text-center"><div className="city58-empty-mark mx-auto" aria-hidden="true" /><p className="mt-4 text-[13px] font-semibold text-slate-600">关于{activeConversation.subject}，开始聊聊吧</p></div>}
                    {activeConversation.messages.map(item => {
                        const mine = sameOwner(item.sender, actor.owner);
                        return <div key={item.id} className={`city58-bubble-row mb-3 flex ${mine ? 'justify-end' : 'justify-start'}`}>
                            <div className="city58-bubble-wrap max-w-[83%]"><div className={`city58-bubble whitespace-pre-wrap break-words px-3.5 py-2.5 text-[13px] leading-5 ${mine ? 'city58-bubble-mine' : 'city58-bubble-other'}`}>{item.text}</div>
                                <time className={`mt-1 block text-[10px] text-slate-400 ${mine ? 'text-right' : 'text-left'}`} dateTime={new Date(item.createdAt).toISOString()}>{new Date(item.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
                            </div>
                        </div>;
                    })}
                    <div ref={messageEndRef} />
                </div>
                <form className="city58-composer flex shrink-0 items-end gap-2 border-t border-slate-100 bg-white px-3 py-2" onSubmit={event => void sendMessage(event)}>
                    <textarea aria-label="消息内容" value={messageDraft} maxLength={1000} onChange={event => setMessageDraft(event.target.value)} placeholder="聊聊房源或岗位…" rows={1}
                        onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
                        className="min-h-10 max-h-28 min-w-0 flex-1 resize-none rounded-2xl bg-slate-100 px-3 py-2.5 text-[13px] text-slate-800 outline-none focus:ring-2 focus:ring-orange-200" />
                    <button type="submit" disabled={busy || !messageDraft.trim()} className="min-h-10 shrink-0 rounded-full bg-[#ff552e] px-4 text-[12px] font-bold text-white disabled:bg-slate-200 disabled:text-slate-500">发送</button>
                </form>
            </section>;
        }
        const visible = conversations.filter(item => (messageFilter !== 'unread' || city58UnreadCount(item, actor.owner) > 0)
            && (!searchText || [item.subject, ...item.messages.slice(-1).map(row => row.text)].some(text => text.toLowerCase().includes(searchText))));
        return <section className="city58-inbox min-h-0 flex-1 overflow-y-auto px-3 pb-5" aria-label="同城消息">
            {message && <div role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{message}</div>}
            <div className="flex items-center justify-between px-1 pb-2 pt-4"><h2 className="text-[19px] font-black text-slate-900">消息<span className="ml-2 text-[12px] font-semibold text-slate-400">{conversations.length}</span></h2><span className="text-[11px] text-slate-400">当前身份：{actor.name}</span></div>
            <div className="city58-filter flex gap-2 pb-3" role="group" aria-label="筛选消息">
                <button type="button" aria-pressed={messageFilter === 'all'} onClick={() => setMessageFilter('all')} className={messageFilter === 'all' ? 'selected' : ''}>全部</button>
                <button type="button" aria-pressed={messageFilter === 'unread'} onClick={() => setMessageFilter('unread')} className={messageFilter === 'unread' ? 'selected' : ''}>未读{unreadTotal > 0 ? ` ${unreadTotal}` : ''}</button>
            </div>
            {visible.length === 0 ? <div className="city58-empty rounded-2xl bg-white px-5 py-14 text-center shadow-sm"><div className="city58-empty-mark mx-auto" aria-hidden="true" /><p className="mt-4 text-[13px] font-semibold text-slate-700">{messageFilter === 'unread' ? '暂时没有未读消息' : searchText ? '没有找到相关消息' : '还没有同城消息'}</p><p className="mt-1 text-[11px] text-slate-400">{messageFilter === 'all' && !searchText ? '可在房源、岗位或公司页联系对方' : ''}</p></div>
                : <div className="city58-conversations overflow-hidden rounded-2xl bg-white shadow-sm">{visible.map(item => {
                    const other = item.participants.find(participant => !sameOwner(participant, actor.owner))!;
                    const name = contactName(item.source, item.sourceId, other);
                    const unread = city58UnreadCount(item, actor.owner);
                    const last = item.messages.at(-1);
                    return <button key={item.id} type="button" onClick={() => { setConversationId(item.id); setMessageDraft(''); }} className="city58-conversation flex w-full items-center gap-3 border-b border-slate-100 px-3 py-3 text-left last:border-b-0">
                        <span className="city58-avatar flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-[17px] font-black" aria-hidden="true">{name.slice(0, 1)}</span>
                        <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[13px] font-bold text-slate-900">{name}</span><time className="shrink-0 text-[10px] text-slate-400" dateTime={new Date(item.updatedAt).toISOString()}>{new Date(item.updatedAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}</time></span>
                        <span className="mt-0.5 block truncate text-[11px] text-slate-500">{item.subject}</span><span className="mt-1 block truncate text-[11px] text-slate-400">{last ? `${sameOwner(last.sender, actor.owner) ? '我：' : ''}${last.text}` : '还没有消息'}</span></span>
                        {unread > 0 && <span className="city58-unread flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white" aria-label={`${unread}条未读`}>{unread > 99 ? '99+' : unread}</span>}
                    </button>;
                })}</div>}
        </section>;
    };

    const renderMe = () => (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5 no-scrollbar">
            {message && <div role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{message}</div>}
            <div className="mt-3 rounded-3xl bg-slate-900 p-4 text-white shadow-sm">
                <div className="flex items-start justify-between gap-2">
                    <div><div className="text-[11px] text-white/50">当前资产</div><div className="mt-1 text-[20px] font-black">{actor.name}</div></div>
                    <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] text-white/70">全城经济</span>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                    {[
                        ['微信', assets?.balances.wechat],
                        ['支付宝', assets?.balances.alipay],
                        ['银行卡', assets?.balances.bank],
                    ].map(([label, value]) => (
                        <div key={label as string} className="rounded-xl bg-white/10 p-2.5"><div className="text-[10px] text-white/50">{label}</div><div className="mt-1 text-[13px] font-bold">{money(Number(value || 0))}</div></div>
                    ))}
                </div>
                <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                    {[
                        ['房产', assets?.properties.length || 0],
                        ['公司', assets?.companies.length || 0],
                        ['租约', assets?.leases.length || 0],
                        ['应聘', assets?.applications.length || 0],
                    ].map(([label, value]) => <div key={label as string}><div className="text-[17px] font-black">{value}</div><div className="text-[10px] text-white/50">{label}</div></div>)}
                </div>
            </div>
            <div className="mt-3 flex items-center justify-between px-1">
                <h2 className="text-[14px] font-bold text-slate-800">同城里的每个人</h2>
                <span className="text-[11px] text-slate-400">切换身份可查看</span>
            </div>
            <div className="mt-2 space-y-2">
                {allAssets.map(item => (
                    <button key={item.actor.id} type="button" onClick={() => setActorId(item.actor.id)}
                        className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left shadow-sm ${item.actor.id === actor.id ? 'bg-orange-50 ring-1 ring-orange-200' : 'bg-white'}`}>
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-100 text-[14px] font-black text-orange-700">{item.actor.name.slice(0, 1)}</div>
                        <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-bold text-slate-800">{item.actor.name}</div><div className="mt-0.5 text-[11px] text-slate-400">房产 {item.assets.properties.length} · 公司 {item.assets.companies.length} · 租约 {item.assets.leases.length}</div></div>
                        <div className="shrink-0 text-right text-[12px] font-black text-slate-800">{money(item.assets.balances.wechat + item.assets.balances.alipay + item.assets.balances.bank)}</div>
                    </button>
                ))}
            </div>
            <button type="button" disabled={busy || characters.length === 0} onClick={() => void run(async () => {
                return await runCity58RoleActions(characters.map(character => ({ id: character.id, name: character.name })));
            }, result => Array.isArray(result) && result.length ? result.join('；') : '角色暂时没有行动')}
                className="mt-4 w-full rounded-xl bg-slate-900 py-3 text-[12px] font-bold text-white disabled:opacity-40">
                {busy ? '角色行动中…' : '让角色在 58 同城行动'}
            </button>
            {decisions.length > 0 && (
                <div className="mt-4">
                    <h2 className="px-1 text-[14px] font-bold text-slate-800">购房记录</h2>
                    <div className="mt-2 space-y-2">
                        {decisions.map(decision => (
                            <div key={decision.eventId} className="rounded-2xl bg-white p-3 text-[11px] shadow-sm">
                                <div className="flex justify-between gap-2"><b className="text-slate-700">{ownerName({ kind: 'character', characterId: decision.characterId })}</b><span className="text-slate-400">{decision.status}</span></div>
                                <div className="mt-1 truncate text-slate-400">{decision.propertyId}</div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );

    const content = tab === 'home' ? renderHome() : tab === 'jobs' ? renderJobs() : tab === 'housing' ? renderHousing() : tab === 'messages' ? renderMessages() : tab === 'companies' ? renderCompanies() : renderMe();

    return (
        <main className="absolute inset-0 flex flex-col overflow-hidden bg-[#f4f5f7] text-slate-900" data-city58-app="true" data-statusbar-tone="light">
            <header className="shrink-0 bg-[#ff552e] px-4 pb-3 text-white" style={{ paddingTop: 'var(--chrome-top)' }}>
                <div className="flex h-12 items-center justify-between gap-3">
                    <div><h1 className="text-[22px] font-black tracking-tight">58同城</h1><p className="mt-0.5 text-[10px] text-white/70">找工作 · 找房子 · 开公司</p></div>
                    <div className="flex items-center gap-2">
                        <select aria-label="当前身份" value={actor.id} onChange={event => setActorId(event.target.value)}
                            className="max-w-[112px] rounded-full border border-white/20 bg-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white outline-none">
                            {actors.map(item => <option key={item.id} value={item.id} className="text-slate-800">{item.name}</option>)}
                        </select>
                        <button type="button" aria-label="关闭58同城" onClick={closeApp} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-sm">✕</button>
                    </div>
                </div>
                {(!conversationId || tab !== 'messages') && <div className="mt-2 flex min-h-10 items-center gap-2 rounded-full bg-white px-3 text-slate-500">
                    <span>⌕</span>
                    <input aria-label="58同城搜索" value={query} onChange={event => setQuery(event.target.value)}
                        placeholder={tab === 'messages' ? '搜索消息' : '搜索岗位、公司、房源'} className="min-w-0 flex-1 bg-transparent py-2 text-[13px] text-slate-700 outline-none placeholder:text-slate-400" />
                    {query && <button type="button" aria-label="清空搜索" onClick={() => setQuery('')} className="text-slate-400">✕</button>}
                </div>}
            </header>
            {content}
            <nav aria-label="58同城底部导航" className="grid shrink-0 grid-cols-6 border-t border-black/5 bg-white" style={{ paddingBottom: 'var(--safe-bottom)' }}>
                {([
                    { id: 'home' as const, label: '首页', emoji: '🏠' },
                    { id: 'jobs' as const, label: '招聘', emoji: '💼' },
                    { id: 'housing' as const, label: '房产', emoji: '🏡' },
                    { id: 'messages' as const, label: '消息', emoji: '✉️' },
                    { id: 'companies' as const, label: '公司', emoji: '🏢' },
                    { id: 'me' as const, label: '我的', emoji: '👤' },
                ]).map(item => (
                    <button key={item.id} type="button" aria-label={item.label} aria-current={tab === item.id ? 'page' : undefined}
                        onClick={() => { setTab(item.id); setQuery(''); if (item.id !== 'messages') setConversationId(null); }}
                        className={`flex flex-col items-center gap-0.5 py-1.5 text-[10px] font-semibold ${tab === item.id ? 'text-orange-600' : 'text-slate-400'}`}>
                        <span className="relative text-[17px]">{item.emoji}{item.id === 'messages' && unreadTotal > 0 && <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-600 px-0.5 text-[9px] text-white">{unreadTotal > 99 ? '99+' : unreadTotal}</span>}</span>{item.label}
                    </button>
                ))}
            </nav>
        </main>
    );
}
