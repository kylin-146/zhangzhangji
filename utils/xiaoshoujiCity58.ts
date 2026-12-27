import { DB, openDB } from './db';
import { createLocalId } from './localId';
import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';
import type { EconomyChannel, EconomyOwner, EconomyPayment } from './xiaoshoujiEconomy';
import { buyProperty, listProperties, listHousingDecisions } from './xiaoshoujiProperties';
import type { HousingProperty } from './xiaoshoujiPropertyCatalog';

/**
 * 58 同城：公司 / 岗位 / 招聘 / 租房 / 房产转售的本地业务底座。
 * 所有金额动作都走全局经济库；房产首次购买仍复用 xiaoshoujiProperties。
 */

export type City58ApplicationStatus = 'applied' | 'hired' | 'rejected';

export interface City58Company {
    id: string;
    name: string;
    industry: string;
    city: string;
    description: string;
    owner: EconomyOwner;
    treasury: { owner: EconomyOwner; channel: EconomyChannel };
    capitalCents: number;
    createdAt: number;
    seed?: boolean;
}

export interface City58Job {
    id: string;
    companyId: string;
    companyName: string;
    title: string;
    city: string;
    salaryCents: number;
    description: string;
    createdAt: number;
    seed?: boolean;
    active?: boolean;
}

export interface City58Application {
    id: string;
    jobId: string;
    companyId: string;
    jobTitle: string;
    applicant: EconomyOwner;
    status: City58ApplicationStatus;
    createdAt: number;
    decidedAt?: number;
}

export interface City58Rental {
    id: string;
    title: string;
    city: string;
    area: string;
    description: string;
    rentCents: number;
    depositCents: number;
    owner: EconomyOwner;
    status: 'available' | 'rented';
    tenant?: EconomyOwner;
    createdAt: number;
    rentedAt?: number;
    seed?: boolean;
}

export type City58ConversationSource = 'job' | 'rental' | 'sale' | 'company';

export interface City58Message {
    id: string;
    sender: EconomyOwner;
    text: string;
    createdAt: number;
}

export interface City58Conversation {
    id: string;
    source: City58ConversationSource;
    sourceId: string;
    subject: string;
    participants: [EconomyOwner, EconomyOwner];
    messages: City58Message[];
    /** Per-participant read cursor; a message is unread only when authored by the other participant. */
    readAt: Record<string, number>;
    createdAt: number;
    updatedAt: number;
}

export interface City58PropertySale {
    id: string;
    propertyId: string;
    seller: EconomyOwner;
    askingPriceCents: number;
    status: 'listed' | 'sold';
    buyer?: EconomyOwner;
    createdAt: number;
    soldAt?: number;
}

interface City58State {
    version: 1;
    seeded: boolean;
    companies: City58Company[];
    jobs: City58Job[];
    applications: City58Application[];
    rentals: City58Rental[];
    sales: City58PropertySale[];
    conversations: City58Conversation[];
}

export const CITY58_ASSET_KEY = 'xiaoshouji_city58_v1';
export const CITY58_CHANGED = 'xiaoshouji-city58-changed';
const economy = createEconomy(createIndexedDbEconomyStore(openDB));
let cache: City58State | null = null;
let loadPromise: Promise<City58State> | null = null;
let queue: Promise<unknown> = Promise.resolve();
const notify = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(CITY58_CHANGED)); };
const ownerKey = (owner: EconomyOwner) => owner.kind === 'player' ? 'player' : `character:${owner.characterId}`;
const sameOwner = (a: EconomyOwner, b: EconomyOwner) => ownerKey(a) === ownerKey(b);
const isSyntheticOwner = (owner: EconomyOwner) => owner.kind === 'character' && owner.characterId.startsWith('__city58_');

function seedState(state: City58State) {
    if (state.seeded) return;
    const now = 1_700_000_000_000;
    const seedOwner = (name: string): EconomyOwner => ({ kind: 'character', characterId: `__city58_seed_owner__:${name}` });
    const treasury = (name: string): { owner: EconomyOwner; channel: EconomyChannel } => ({
        owner: { kind: 'character', characterId: `__city58_seed_treasury__:${name}` }, channel: 'wechat',
    });
    const company = (id: string, name: string, industry: string, description: string): City58Company => ({
        id, name, industry, city: '本市', description, owner: seedOwner(id), treasury: treasury(id),
        capitalCents: 200000, createdAt: now, seed: true,
    });
    state.companies.push(
        company('city58-seed-company-design', '星光设计工作室', '设计', '做品牌、插画和小小的包装设计。'),
        company('city58-seed-company-cafe', '晚风咖啡', '餐饮', '街角咖啡馆，需要一位能记住常客口味的店员。'),
        company('city58-seed-company-ops', '远帆运营', '互联网运营', '本地生活内容与商家运营。'),
    );
    const job = (id: string, companyId: string, companyName: string, title: string, salaryCents: number, description: string): City58Job => ({
        id, companyId, companyName, title, city: '本市', salaryCents, description, createdAt: now, seed: true, active: true,
    });
    state.jobs.push(
        job('city58-seed-job-design', 'city58-seed-company-design', '星光设计工作室', '平面设计助理', 48000, '协助完成海报、包装与社交平台配图，会一点点插画更好。'),
        job('city58-seed-job-cafe', 'city58-seed-company-cafe', '晚风咖啡', '咖啡店员', 30000, '早班/晚班可选，负责点单、出品和打烊。'),
        job('city58-seed-job-ops', 'city58-seed-company-ops', '远帆运营', '商家运营助理', 42000, '联系本地商家，整理活动与内容排期。'),
    );
    state.rentals.push(
        {
            id: 'city58-seed-rental-river', title: '河畔一居室', city: '本市', area: '河畔路',
            description: '独立厨卫，有小阳台；离地铁口十分钟。',
            rentCents: 26000, depositCents: 26000, owner: seedOwner('river-rental'),
            status: 'available', createdAt: now, seed: true,
        },
        {
            id: 'city58-seed-rental-oldtown', title: '旧城合租单间', city: '本市', area: '旧城巷',
            description: '合租单间，公共厨房，适合刚工作的人。',
            rentCents: 12000, depositCents: 12000, owner: seedOwner('oldtown-rental'),
            status: 'available', createdAt: now, seed: true,
        },
    );
    state.seeded = true;
}

function emptyState(): City58State {
    return { version: 1, seeded: false, companies: [], jobs: [], applications: [], rentals: [], sales: [], conversations: [] };
}

function normalize(raw: unknown): City58State {
    const fallback = emptyState();
    if (!raw || typeof raw !== 'object') return fallback;
    const value = raw as Partial<City58State>;
    const state: City58State = {
        version: 1,
        seeded: !!value.seeded,
        companies: Array.isArray(value.companies) ? value.companies : [],
        jobs: Array.isArray(value.jobs) ? value.jobs : [],
        applications: Array.isArray(value.applications) ? value.applications : [],
        rentals: Array.isArray(value.rentals) ? value.rentals : [],
        sales: Array.isArray(value.sales) ? value.sales : [],
        conversations: Array.isArray(value.conversations) ? value.conversations : [],
    };
    return state;
}

async function readState(): Promise<City58State> {
    if (cache) return cache;
    if (!loadPromise) {
        loadPromise = (async () => {
            let state: City58State;
            try {
                const raw = await DB.getAsset(CITY58_ASSET_KEY);
                state = raw ? normalize(JSON.parse(raw)) : emptyState();
                if (!state.seeded) {
                    seedState(state);
                    await DB.saveAsset(CITY58_ASSET_KEY, JSON.stringify(state)).catch(() => {});
                }
            } catch {
                state = emptyState(); seedState(state);
            }
            cache = state;
            return state;
        })();
    }
    try { return await loadPromise; } catch (error) { loadPromise = null; throw error; }
}

async function persist(state: City58State) {
    await DB.saveAsset(CITY58_ASSET_KEY, JSON.stringify(state));
    cache = state;
    notify();
}

function serialize<T>(work: () => Promise<T>): Promise<T> {
    const run = queue.then(work, work);
    queue = run.then(() => undefined, () => undefined);
    return run;
}

async function mutate<T>(work: (state: City58State) => Promise<T> | T): Promise<T> {
    return serialize(async () => {
        const state = await readState();
        const draft = structuredClone(state);
        const result = await work(draft);
        await persist(draft);
        return result;
    });
}

export async function getCity58State(): Promise<City58State> {
    return structuredClone(await readState());
}

function resolveCity58Contact(state: City58State, source: City58ConversationSource, sourceId: string): { owner: EconomyOwner; subject: string } {
    if (source === 'job') {
        const job = state.jobs.find(item => item.id === sourceId);
        const company = job && state.companies.find(item => item.id === job.companyId);
        if (!job || !company) throw new Error('岗位已不存在');
        return { owner: company.owner, subject: `${company.name} · ${job.title}` };
    }
    if (source === 'rental') {
        const rental = state.rentals.find(item => item.id === sourceId);
        if (!rental) throw new Error('房源已不存在');
        return { owner: rental.owner, subject: rental.title };
    }
    if (source === 'sale') {
        const sale = state.sales.find(item => item.id === sourceId);
        if (!sale) throw new Error('挂牌已不存在');
        return { owner: sale.seller, subject: `二手房 · ${sale.propertyId}` };
    }
    const company = state.companies.find(item => item.id === sourceId);
    if (!company) throw new Error('公司已不存在');
    return { owner: company.owner, subject: company.name };
}

function ensureCity58Conversation(state: City58State, source: City58ConversationSource, sourceId: string, actor: EconomyOwner): City58Conversation {
    const contact = resolveCity58Contact(state, source, sourceId);
    if (sameOwner(contact.owner, actor)) throw new Error('不能联系自己');
    const existing = state.conversations.find(item => item.source === source && item.sourceId === sourceId
        && item.participants.some(participant => sameOwner(participant, actor))
        && item.participants.some(participant => sameOwner(participant, contact.owner)));
    if (existing) return existing;
    const now = Date.now();
    const conversation: City58Conversation = {
        id: `city58-conversation-${createLocalId()}`, source, sourceId, subject: contact.subject,
        participants: [structuredClone(actor), structuredClone(contact.owner)], messages: [],
        readAt: { [ownerKey(actor)]: now, [ownerKey(contact.owner)]: now }, createdAt: now, updatedAt: now,
    };
    state.conversations.unshift(conversation);
    return conversation;
}

function appendCity58Message(conversation: City58Conversation, sender: EconomyOwner, text: string): City58Message {
    const now = Math.max(Date.now(), conversation.updatedAt + 1);
    const message: City58Message = { id: `city58-message-${createLocalId()}`, sender: structuredClone(sender), text, createdAt: now };
    conversation.messages.push(message);
    conversation.updatedAt = now;
    conversation.readAt ||= {};
    conversation.readAt[ownerKey(sender)] = now;
    return message;
}

/** A listing and a pair of actors have exactly one thread. */
export async function openCity58Conversation(source: City58ConversationSource, sourceId: string, actor: EconomyOwner): Promise<City58Conversation> {
    return mutate(state => structuredClone(ensureCity58Conversation(state, source, sourceId, actor)));
}

export async function sendCity58Message(conversationId: string, sender: EconomyOwner, text: string): Promise<City58Message> {
    const body = text.trim();
    if (!body) throw new Error('请输入消息内容');
    if (body.length > 1000) throw new Error('消息不能超过 1000 字');
    return mutate(state => {
        const conversation = state.conversations.find(item => item.id === conversationId);
        if (!conversation) throw new Error('会话不存在');
        if (!conversation.participants.some(item => sameOwner(item, sender))) throw new Error('你不在这段会话中');
        const now = Math.max(Date.now(), conversation.updatedAt + 1);
        const message: City58Message = { id: `city58-message-${createLocalId()}`, sender: structuredClone(sender), text: body, createdAt: now };
        conversation.messages.push(message);
        conversation.updatedAt = now;
        conversation.readAt[ownerKey(sender)] = now;
        return structuredClone(message);
    });
}

export async function readCity58Conversation(conversationId: string, reader: EconomyOwner): Promise<void> {
    await serialize(async () => {
        const state = await readState();
        const conversation = state.conversations.find(item => item.id === conversationId);
        if (!conversation || !conversation.participants.some(item => sameOwner(item, reader))) throw new Error('会话不存在');
        const latest = conversation.messages.at(-1)?.createdAt || conversation.createdAt;
        if ((conversation.readAt?.[ownerKey(reader)] || 0) >= latest) return;
        const draft = structuredClone(state);
        const target = draft.conversations.find(item => item.id === conversationId)!;
        target.readAt ||= {};
        target.readAt[ownerKey(reader)] = latest;
        await persist(draft);
    });
}

export function city58UnreadCount(conversation: City58Conversation, owner: EconomyOwner): number {
    if (!conversation.participants.some(item => sameOwner(item, owner))) return 0;
    const lastRead = conversation.readAt?.[ownerKey(owner)] || 0;
    return conversation.messages.filter(item => !sameOwner(item.sender, owner) && item.createdAt > lastRead).length;
}

export async function pickCity58Channel(owner: EconomyOwner, amountCents: number): Promise<EconomyChannel> {
    const balances = await economy.getBalances(owner);
    const channel = (['wechat', 'alipay', 'bank'] as const).find(item => balances[item] >= amountCents);
    if (!channel) throw new Error('余额不足');
    return channel;
}

export async function createCityCompany(input: {
    owner: EconomyOwner; name: string; industry: string; city?: string; description: string; capitalCents: number; fromChannel?: EconomyChannel;
}): Promise<City58Company> {
    const name = input.name.trim().slice(0, 30);
    const industry = input.industry.trim().slice(0, 20) || '本地服务';
    const description = input.description.trim().slice(0, 160);
    const capitalCents = Math.max(0, Math.round(input.capitalCents));
    if (!name) throw new Error('请填写公司名称');
    if (capitalCents < 10000) throw new Error('注册资本至少 ¥100');
    return serialize(async () => {
        const state = await readState();
        const draft = structuredClone(state);
        if (draft.companies.some(company => sameOwner(company.owner, input.owner))) throw new Error('你已经有一家公司了');
        const id = `city58-company-${createLocalId()}`;
        const company: City58Company = {
            id, name, industry, city: input.city?.trim() || '本市', description: description || '一家刚刚起步的公司。',
            owner: structuredClone(input.owner),
            treasury: { owner: { kind: 'character', characterId: `__city58_company__:${id}` }, channel: 'wechat' },
            capitalCents, createdAt: Date.now(),
        };
        const channel = input.fromChannel || await pickCity58Channel(input.owner, capitalCents);
        await economy.execute({
            type: 'transfer', actor: input.owner, fromChannel: channel,
            to: { owner: company.treasury.owner, channel: company.treasury.channel },
            amountCents: capitalCents, note: '公司注册资本',
            commandId: `city58-company-capital:${id}`, at: Date.now(),
        });
        draft.companies.unshift(company);
        // 新公司默认放出一个基础岗位，让城市里有人可以来应聘。
        draft.jobs.unshift({
            id: `city58-job-${createLocalId()}`, companyId: company.id, companyName: company.name,
            title: '店员 / 助理', city: company.city, salaryCents: 22000,
            description: '新公司招聘基础岗位，具体工作可以在聊天里继续谈。', createdAt: Date.now(), active: true,
        });
        await persist(draft);
        return structuredClone(company);
    });
}

export async function postCityJob(job: {
    owner: EconomyOwner; companyId: string; title: string; salaryCents: number; description: string; city?: string;
}): Promise<City58Job> {
    const title = job.title.trim().slice(0, 30);
    const description = job.description.trim().slice(0, 300);
    const salaryCents = Math.round(job.salaryCents);
    if (!title) throw new Error('请填写岗位名称');
    if (salaryCents < 1) throw new Error('请填写有效工资');
    return mutate(state => {
        const company = state.companies.find(item => item.id === job.companyId);
        if (!company) throw new Error('公司不存在');
        if (!sameOwner(company.owner, job.owner)) throw new Error('只有公司所有者可以招聘');
        const row: City58Job = {
            id: `city58-job-${createLocalId()}`, companyId: company.id, companyName: company.name,
            title, city: job.city?.trim() || company.city, salaryCents, description: description || '岗位详情可在聊天里继续了解。',
            createdAt: Date.now(), active: true,
        };
        state.jobs.unshift(row);
        return structuredClone(row);
    });
}

export async function applyCityJob(jobId: string, applicant: EconomyOwner): Promise<City58Application> {
    return mutate(state => {
        const job = state.jobs.find(item => item.id === jobId);
        if (!job) throw new Error('岗位不存在');
        const company = state.companies.find(item => item.id === job.companyId);
        if (company && sameOwner(company.owner, applicant)) throw new Error('不能应聘自己的公司');
        if (state.applications.some(item => item.jobId === jobId && sameOwner(item.applicant, applicant) && item.status === 'applied')) {
            throw new Error('已经投过这个岗位了');
        }
        const application: City58Application = {
            id: `city58-application-${createLocalId()}`, jobId, companyId: job.companyId, jobTitle: job.title,
            applicant: structuredClone(applicant), status: 'applied', createdAt: Date.now(),
        };
        state.applications.unshift(application);
        return structuredClone(application);
    });
}

export async function decideCityApplication(applicationId: string, actor: EconomyOwner, decision: 'hired' | 'rejected'): Promise<City58Application> {
    return serialize(async () => {
        const state = await readState();
        const draft = structuredClone(state);
        const application = draft.applications.find(item => item.id === applicationId);
        if (!application) throw new Error('应聘记录不存在');
        if (application.status !== 'applied') throw new Error('这份应聘已经处理过了');
        const company = draft.companies.find(item => item.id === application.companyId);
        if (!company) throw new Error('公司不存在');
        if (!sameOwner(company.owner, actor)) throw new Error('只有公司所有者可以处理应聘');
        if (decision === 'hired') {
            const job = draft.jobs.find(item => item.id === application.jobId);
            if (!job) throw new Error('岗位不存在');
            await economy.execute({
                type: 'transfer', actor: company.treasury.owner, fromChannel: company.treasury.channel,
                to: { owner: application.applicant, channel: 'wechat' }, amountCents: job.salaryCents,
                note: `入职首月工资 · ${job.title}`,
                commandId: `city58-hire:${application.id}`, at: Date.now(),
            });
            company.capitalCents = Math.max(0, company.capitalCents - job.salaryCents);
        }
        application.status = decision;
        application.decidedAt = Date.now();
        await persist(draft);
        return structuredClone(application);
    });
}

export async function rentCityRental(rentalId: string, tenant: EconomyOwner): Promise<City58Rental> {
    return serialize(async () => {
        const state = await readState();
        const draft = structuredClone(state);
        const rental = draft.rentals.find(item => item.id === rentalId);
        if (!rental) throw new Error('租房信息不存在');
        if (rental.status !== 'available') throw new Error('这套房子已经租出去了');
        if (sameOwner(rental.owner, tenant)) throw new Error('不能租自己的房子');
        const total = rental.rentCents + rental.depositCents;
        const channel = await pickCity58Channel(tenant, total);
        await economy.execute({
            type: 'transfer', actor: tenant, fromChannel: channel,
            to: { owner: rental.owner, channel: 'wechat' }, amountCents: total,
            note: `租房押金与首月房租 · ${rental.title}`,
            commandId: `city58-rent:${rental.id}:${ownerKey(tenant)}`, at: Date.now(),
        });
        rental.status = 'rented';
        rental.tenant = structuredClone(tenant);
        rental.rentedAt = Date.now();
        await persist(draft);
        return structuredClone(rental);
    });
}

export async function listCityPropertyForSale(propertyId: string, seller: EconomyOwner, askingPriceCents: number): Promise<City58PropertySale> {
    const asking = Math.round(askingPriceCents);
    if (asking < 1) throw new Error('请填写有效的挂牌价');
    return serialize(async () => {
        const ownership = await economy.getProperty(propertyId);
        if (!ownership) throw new Error('找不到你的产权记录');
        if (!sameOwner(ownership.owner, seller)) throw new Error('只有产权人可以挂牌出售');
        const state = await readState();
        const draft = structuredClone(state);
        if (draft.sales.some(item => item.propertyId === propertyId && item.status === 'listed')) throw new Error('这套房已经在挂牌了');
        const sale: City58PropertySale = {
            id: `city58-sale-${createLocalId()}`, propertyId, seller: structuredClone(seller), askingPriceCents: asking,
            status: 'listed', createdAt: Date.now(),
        };
        draft.sales.unshift(sale);
        await persist(draft);
        return structuredClone(sale);
    });
}

export async function buyCityPropertySale(saleId: string, buyer: EconomyOwner, payment: EconomyPayment): Promise<City58PropertySale> {
    return serialize(async () => {
        const state = await readState();
        const draft = structuredClone(state);
        const sale = draft.sales.find(item => item.id === saleId);
        if (!sale || sale.status !== 'listed') throw new Error('这套房已经成交或下架');
        if (sameOwner(sale.seller, buyer)) throw new Error('不能买自己挂牌的房子');
        await economy.execute({
            type: 'sell-property', actor: sale.seller, buyer, propertyId: sale.propertyId,
            payment, amountCents: sale.askingPriceCents, toChannel: 'wechat',
            commandId: `city58-resale:${sale.id}`, at: Date.now(),
        });
        sale.status = 'sold';
        sale.buyer = structuredClone(buyer);
        sale.soldAt = Date.now();
        await persist(draft);
        return structuredClone(sale);
    });
}

export interface City58AiMarketInput {
    companies: Array<{ name: string; industry: string; city?: string; description: string; jobs: Array<{ title: string; salaryCents: number; description: string }> }>;
    rentals: Array<{ title: string; city?: string; area: string; description: string; rentCents: number; depositCents: number }>;
}

/** 把 AI 生成的公司/岗位/租房内容写入同城市场；平台内容使用合成账户，不动玩家或角色的钱包。 */
export async function addCity58AiMarketContent(input: City58AiMarketInput): Promise<{ companies: number; jobs: number; rentals: number }> {
    return mutate(state => {
        let companies = 0, jobs = 0, rentals = 0;
        for (const item of input.companies.slice(0, 4)) {
            const name = String(item.name || '').trim().slice(0, 30);
            if (!name) continue;
            const id = `city58-ai-company-${createLocalId()}`;
            const owner: EconomyOwner = { kind: 'character', characterId: `__city58_ai_owner__:${id}` };
            const company: City58Company = {
                id, name, industry: String(item.industry || '本地服务').trim().slice(0, 20) || '本地服务',
                city: String(item.city || '本市').trim().slice(0, 20) || '本市',
                description: String(item.description || '').trim().slice(0, 200) || 'AI 生成的同城公司。',
                owner,
                treasury: { owner: { kind: 'character', characterId: `__city58_ai_treasury__:${id}` }, channel: 'wechat' },
                capitalCents: 100000, createdAt: Date.now(),
            };
            state.companies.unshift(company);
            companies += 1;
            for (const jobItem of item.jobs.slice(0, 4)) {
                const title = String(jobItem.title || '').trim().slice(0, 30);
                if (!title) continue;
                const salaryCents = Math.max(1, Math.round(Number(jobItem.salaryCents) || 0));
                state.jobs.unshift({
                    id: `city58-ai-job-${createLocalId()}`, companyId: id, companyName: name, title,
                    city: company.city, salaryCents,
                    description: String(jobItem.description || '').trim().slice(0, 300) || '岗位详情可以继续了解。',
                    createdAt: Date.now(), active: true,
                });
                jobs += 1;
            }
        }
        for (const item of input.rentals.slice(0, 4)) {
            const title = String(item.title || '').trim().slice(0, 30);
            if (!title) continue;
            const id = `city58-ai-rental-${createLocalId()}`;
            state.rentals.unshift({
                id, title, city: String(item.city || '本市').trim().slice(0, 20) || '本市',
                area: String(item.area || '同城').trim().slice(0, 40) || '同城',
                description: String(item.description || '').trim().slice(0, 200) || 'AI 生成的同城租房。',
                rentCents: Math.max(1, Math.round(Number(item.rentCents) || 0)),
                depositCents: Math.max(0, Math.round(Number(item.depositCents) || 0)),
                owner: { kind: 'character', characterId: `__city58_ai_rental_owner__:${id}` },
                status: 'available', createdAt: Date.now(),
            });
            rentals += 1;
        }
        return { companies, jobs, rentals };
    });
}

export async function getCity58OwnerAssets(owner: EconomyOwner): Promise<{
    balances: Record<EconomyChannel, number>;
    properties: Array<{ property: HousingProperty; ownership?: Awaited<ReturnType<typeof listProperties>>[number]['ownership'] }>;
    companies: City58Company[];
    leases: City58Rental[];
    applications: City58Application[];
}> {
    const [balances, rows, state] = await Promise.all([economy.getBalances(owner), listProperties(), readState()]);
    return {
        balances,
        properties: rows.filter(row => row.ownership && sameOwner(row.ownership.owner, owner)),
        companies: state.companies.filter(company => sameOwner(company.owner, owner)),
        leases: state.rentals.filter(rental => rental.tenant && sameOwner(rental.tenant, owner)),
        applications: state.applications.filter(item => sameOwner(item.applicant, owner)),
    };
}

export async function listCity58HousingDecisions() {
    return listHousingDecisions();
}

/**
 * 角色自主行动：有资本先开公司，否则买得起就买房，其次租房，最后去应聘。
 * 这是 58 同城的“角色执行选项”，不是聊天里的自动消费；角色仍然按自己的钱包付款。
 */
export async function runCity58RoleActions(roles: Array<{ id: string; name: string }>): Promise<string[]> {
    const messages: string[] = [];
    for (const role of roles) {
        const owner: EconomyOwner = { kind: 'character', characterId: role.id };
        try {
            const state = await readState();
            const assets = await getCity58OwnerAssets(owner);
            const balance = assets.balances.wechat + assets.balances.alipay + assets.balances.bank;
            const company = state.companies.find(item => sameOwner(item.owner, owner));
            if (!company && balance >= 50000) {
                try {
                    await createCityCompany({
                        owner, name: `${role.name}的工作室`, industry: '本地服务', description: '从一个小想法开始的个人事业。',
                        capitalCents: 50000,
                    });
                    messages.push(`${role.name} 开了一家公司`);
                    continue;
                } catch { /* 余额或存储失败时继续尝试其它选项 */ }
            }
            if (assets.properties.length === 0) {
                const rows = await listProperties();
                const available = rows.find(row => !row.ownership && row.property.priceCents <= balance);
                if (available) {
                    try {
                        await buyProperty(available.property.id, owner, await pickCity58Channel(owner, available.property.priceCents));
                        messages.push(`${role.name} 买下了${available.property.name}`);
                        continue;
                    } catch { /* 继续 */ }
                }
            }
            if (assets.leases.length === 0) {
                const rental = state.rentals.find(item => item.status === 'available' && item.rentCents + item.depositCents <= balance);
                if (rental) {
                    try {
                        await rentCityRental(rental.id, owner);
                        messages.push(`${role.name} 租下了${rental.title}`);
                        continue;
                    } catch { /* 继续 */ }
                }
            }
            if (assets.applications.length === 0) {
                const job = state.jobs.find(item => item.active !== false && !state.companies.some(company => company.id === item.companyId && sameOwner(company.owner, owner)));
                if (job) {
                    try {
                        await applyCityJob(job.id, owner);
                        messages.push(`${role.name} 应聘了${job.companyName}·${job.title}`);
                        continue;
                    } catch { /* 继续 */ }
                }
            }
            messages.push(`${role.name} 暂时没有行动`);
        } catch {
            messages.push(`${role.name} 暂时没有行动`);
        }
    }
    return messages;
}

export function isCity58Synthetic(owner: EconomyOwner): boolean {
    return isSyntheticOwner(owner);
}
