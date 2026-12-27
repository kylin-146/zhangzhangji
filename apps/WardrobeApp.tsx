import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ImageSquare, Plus, Shuffle, Sparkle, Trash, TShirt, UploadSimple, X } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import TokenImg from '../components/os/TokenImg';
import { OutfitPreview } from '../experiments/chibi/OutfitPreview';
import { Puppet } from '../experiments/chibi/Puppet';
import { CreatorRollBridge } from '../apps/room3d/chibi/CreatorRollBridge';
import { decodeParts } from '../apps/room3d/chibi/visitor';
import {
    approvedGarments,
    approvedPresets,
    cleanApprovedWardrobe,
    wardrobeSlots,
    type ApprovedWardrobe,
    type WardrobeSlot,
} from '../apps/room3d/chibi/approvedWardrobe';
import { applyOutfit, outfitClothes, type SavedOutfit } from '../apps/room3d/chibi/outfitLibrary';
import { selectedHairAssets } from '../apps/room3d/chibi/types';
import type { HairSettings, Parts } from '../apps/room3d/chibi/types';
import { AppID } from '../types';
import type { CharacterProfile, HomeFigureSlot, UserProfile } from '../types';
import { processImageToBlob } from '../utils/file';
import { putImageBlob, useBlobRefUrl } from '../utils/blobRef';
import { loadCreatorPartsForRender } from '../utils/creatorPartsBlob';
import { roomLaunch } from '../utils/roomLaunch';
import { characterLaunch } from '../utils/characterLaunch';
import {
    addLookbookImage,
    getWardrobeOwner,
    importOutfitForOwner,
    pickRandomOwnedOutfit,
    removeLookbookImage,
    removeOutfitForOwner,
    saveOutfitForOwner,
    setAutoDress,
    takeDailyOutfit,
    todayKey,
    wardrobeOwnerKey,
    type WardrobeLookbookItem,
    type WardrobeOwner,
    type WardrobeOwnerState,
} from '../utils/wardrobeApp';
import './WardrobeApp.css';

const ASSET_BASE = `${((import.meta as any).env?.BASE_URL ?? '/') || '/'}wardrobe/`;
const asset = (name: string) => `${ASSET_BASE}${name}`;
const BODY_ASSET_BASE = `${((import.meta as any).env?.BASE_URL ?? '/') || '/'}room3d/wardrobe/thumbnails/`;

const BASE_HAIR: HairSettings = { layers: {}, extras: [], bodyShape: 'blank' };
const NON_HALLOWEEN_GARMENTS = approvedGarments.filter(garment => garment.collection !== 'halloween');

type Tab = 'outfits' | 'pieces' | 'materials';
type Person = {
    id: string;
    name: string;
    owner: WardrobeOwner;
    profile: CharacterProfile | UserProfile;
    avatar?: string;
    isPlayer: boolean;
};

function defaultHair(): HairSettings {
    return { ...BASE_HAIR, layers: {}, extras: [], wardrobe: approvedPresets.original.items };
}

function ownerHair(profile: CharacterProfile | UserProfile): HairSettings {
    const source = (profile as any).chibiStudio?.home3D?.hair as HairSettings | undefined;
    if (!source) return defaultHair();
    return {
        ...BASE_HAIR,
        ...source,
        layers: source.layers ?? {},
        extras: source.extras ?? [],
        wardrobe: cleanApprovedWardrobe(source.wardrobe ?? approvedPresets.original.items),
    };
}

function has3DSource(profile: CharacterProfile | UserProfile): boolean {
    const chibi = (profile as any).chibiStudio;
    return !!(
        chibi?.home3D?.state
        || chibi?.room?.state
        || chibi?.vr?.state
        || (profile as any).vrState?.chibi?.state
    );
}

function makePreviewParts(): Parts {
    const blank = new Image();
    blank.src = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22472%22 height=%22472%22%3E%3C/svg%3E';
    return {
        skin: blank, outfit: blank, eyes: blank, mouth: blank,
        fronthair: blank, earhair: blank, back1: blank, back2: blank,
        facemark: blank, faceDecor: blank, eyebrows: blank,
    };
}

function garmentPick<T>(items: T[], random = Math.random): T | undefined {
    return items.length ? items[Math.min(items.length - 1, Math.floor(random() * items.length))] : undefined;
}

function randomMixedHair(hair: HairSettings): HairSettings {
    const pool = NON_HALLOWEEN_GARMENTS;
    const bySlot = (slot: WardrobeSlot) => pool.filter(garment => garment.slot === slot);
    const next: ApprovedWardrobe = {};
    const onepiece = garmentPick(bySlot('onepiece'));
    if (onepiece && Math.random() < 0.35) {
        next.onepiece = onepiece.id;
    } else {
        const top = garmentPick(bySlot('top'));
        const bottom = garmentPick(bySlot('bottom'));
        if (top) next.top = top.id;
        if (bottom) next.bottom = bottom.id;
        if (Math.random() < 0.3) {
            const outer = garmentPick(bySlot('outer'));
            if (outer) next.outer = outer.id;
        }
    }
    const socks = garmentPick(bySlot('socks'));
    const shoes = garmentPick(bySlot('shoes'));
    if (socks) next.socks = socks.id;
    if (shoes) next.shoes = shoes.id;
    for (const slot of ['headwear', 'accessory', 'ears', 'tail'] as WardrobeSlot[]) {
        if (Math.random() < 0.28) {
            const item = garmentPick(bySlot(slot));
            if (item) next[slot] = item.id;
        }
    }
    return { ...hair, bodyShape: 'blank', wardrobe: cleanApprovedWardrobe(next) };
}

function lookbookName(fileName: string): string {
    return fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 40) || '衣柜素材';
}

function LookbookImage({ item, onDelete, busy }: { item: WardrobeLookbookItem; onDelete: () => void; busy: boolean }) {
    const url = useBlobRefUrl(item.imageRef);
    return (
        <article className="relative overflow-hidden rounded-[16px] border border-[#e8d9c8] bg-[#fff9f0]">
            <div className="grid aspect-square place-items-center overflow-hidden bg-[#f1e4d5]">
                {url ? <img src={url} alt={item.name} className="h-full w-full object-cover" /> : <ImageSquare size={28} className="text-[#bd9f86]" />}
            </div>
            <div className="flex items-center gap-1 px-2 py-2">
                <span className="min-w-0 flex-1 truncate text-[10px] font-bold text-[#6c4a3e]">{item.name}</span>
                <button type="button" aria-label={`删除素材 ${item.name}`} disabled={busy} onClick={onDelete} className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[#a97b6f] disabled:opacity-40"><Trash size={13} /></button>
            </div>
        </article>
    );
}

export default function WardrobeApp() {
    const { closeApp, openApp, characters, userProfile, activeCharacterId, isDataLoaded, updateCharacter, updateUserProfile, addToast } = useOS();
    const [ownerId, setOwnerId] = useState('player');
    const [ownerData, setOwnerData] = useState<WardrobeOwnerState | null>(null);
    const [ownerLoading, setOwnerLoading] = useState(true);
    const [tab, setTab] = useState<Tab>('outfits');
    const [pieceSlot, setPieceSlot] = useState<WardrobeSlot>('top');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [saveOpen, setSaveOpen] = useState(false);
    const [saveName, setSaveName] = useState('');
    const [importOpen, setImportOpen] = useState(false);
    const [characterParts, setCharacterParts] = useState<Parts>();
    const [characterAssets, setCharacterAssets] = useState<Record<string, string>>({});
    const [previewCreatorReady, setPreviewCreatorReady] = useState(false);
    const [previewError, setPreviewError] = useState('');
    const [previewBridgeKey, setPreviewBridgeKey] = useState(0);
    const [extraItems, setExtraItems] = useState<unknown[]>();
    const outfitInputRef = useRef<HTMLInputElement>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const initializedOwnerRef = useRef(false);
    const autoRanRef = useRef(false);

    const persons: Person[] = useMemo(() => [
        { id: 'player', name: userProfile.name || '我', owner: { kind: 'player' }, profile: userProfile, avatar: userProfile.avatar, isPlayer: true },
        ...characters.map(character => ({
            id: `character:${character.id}`,
            name: character.name,
            owner: { kind: 'character' as const, characterId: character.id },
            profile: character,
            avatar: character.avatar,
            isPlayer: false,
        })),
    ], [characters, userProfile]);
    const selected = persons.find(person => person.id === ownerId) || persons[0];
    const hair = ownerHair(selected.profile);
    const mannequinParts = useMemo(makePreviewParts, []);
    const previewView = useMemo(() => ({ x: 0, y: 0, zoom: 1 }), []);
    const ownerKey = wardrobeOwnerKey(selected.owner);
    const characterState = useMemo(() => {
        const profile = selected.profile as any;
        return profile.chibiStudio?.home3D?.state
            ?? profile.chibiStudio?.room?.state
            ?? profile.chibiStudio?.vr?.state
            ?? profile.vrState?.chibi?.state;
    }, [selected.profile]);

    useEffect(() => {
        if (initializedOwnerRef.current || !characters.length) return;
        initializedOwnerRef.current = true;
        if (activeCharacterId && characters.some(character => character.id === activeCharacterId)) {
            setOwnerId(`character:${activeCharacterId}`);
        }
    }, [activeCharacterId, characters]);

    useEffect(() => {
        if (persons.some(person => person.id === ownerId)) return;
        setOwnerId(persons[0]?.id || 'player');
    }, [ownerId, persons]);

    useEffect(() => {
        let alive = true;
        setOwnerLoading(true);
        setOwnerData(null);
        void getWardrobeOwner(selected.owner).then(data => {
            if (!alive) return;
            setOwnerData(data);
        }).catch(error => {
            if (!alive) return;
            setNotice(error instanceof Error ? error.message : '衣柜读取失败');
        }).finally(() => {
            if (alive) setOwnerLoading(false);
        });
        return () => { alive = false; };
    }, [ownerKey]);

    const previewOwnerRef = useRef(ownerKey);
    previewOwnerRef.current = ownerKey;

    useEffect(() => {
        let alive = true;
        void loadCreatorPartsForRender().then(items => {
            if (alive) setExtraItems(items.map(item => ({ ...item, categoryKey: (item as any).categoryKey })));
        }).catch(() => {
            if (alive) setExtraItems([]);
        });
        return () => { alive = false; };
    }, []);

    useEffect(() => {
        setCharacterParts(undefined);
        setCharacterAssets({});
        setPreviewError('');
        setPreviewCreatorReady(false);
        setPreviewBridgeKey(key => key + 1);
    }, [characterState, ownerKey]);

    const applyOwnerHair = useCallback((person: Person, nextHair: HairSettings) => {
        const makePatch = (previous: CharacterProfile | UserProfile) => {
            const existing = (previous as any).chibiStudio?.home3D as HomeFigureSlot | undefined;
            const chibi = (previous as any).chibiStudio;
            const state = existing?.state ?? chibi?.room?.state ?? chibi?.vr?.state ?? (previous as any).vrState?.chibi?.state;
            const image = existing?.img ?? chibi?.room?.img ?? chibi?.vr?.img ?? (previous as any).sprites?.chibi ?? (previous as any).vrState?.chibi?.img;
            const home3D: HomeFigureSlot = {
                ...(existing || {}),
                ...(state !== undefined ? { state } : {}),
                ...(image ? { img: image } : {}),
                hair: nextHair,
                updatedAt: Date.now(),
            };
            return { chibiStudio: { ...chibi, home3D } };
        };
        if (person.isPlayer) updateUserProfile(previous => makePatch(previous));
        else if (person.owner.kind === 'character') updateCharacter(person.owner.characterId, previous => makePatch(previous));
    }, [updateCharacter, updateUserProfile]);

    // 每天打开衣柜时，拥有 3D 形象的角色会从自己衣柜里自主挑一套。
    useEffect(() => {
        if (!isDataLoaded || autoRanRef.current) return;
        autoRanRef.current = true;
        void (async () => {
            let changed = 0;
            for (const person of persons) {
                if (!has3DSource(person.profile)) continue;
                try {
                    const picked = await takeDailyOutfit(person.owner, todayKey());
                    if (picked) {
                        applyOwnerHair(person, applyOutfit(ownerHair(person.profile), picked));
                        changed += 1;
                    }
                } catch {
                    // 某个身份的资料读失败时，其他角色继续。
                }
            }
            if (changed) addToast('角色们已经按今天的心情自己搭好了衣服', 'success');
        })();
    }, [addToast, applyOwnerHair, isDataLoaded, persons]);

    const currentOutfit = useMemo(() => {
        if (!ownerData) return undefined;
        const current = JSON.stringify(outfitClothes(hair));
        return ownerData.outfits.find(outfit => JSON.stringify(outfitClothes(outfit.clothes)) === current);
    }, [hair, ownerData]);
    const pieceCount = Object.keys(cleanApprovedWardrobe(hair.wardrobe ?? approvedPresets.original.items)).length;

    async function toggleAutoDress() {
        if (!ownerData || busy) return;
        const enabled = !ownerData.autoDress;
        setBusy(true);
        try {
            const data = await setAutoDress(selected.owner, enabled);
            setOwnerData(data);
            if (enabled) {
                const picked = await takeDailyOutfit(selected.owner, todayKey());
                if (picked) {
                    applyOwnerHair(selected, applyOutfit(hair, picked));
                    setNotice(`${selected.name} 自己挑了一套「${picked.name}」`);
                }
            }
        } catch (error) {
            addToast(error instanceof Error ? error.message : '保存失败', 'error');
        } finally {
            setBusy(false);
        }
    }

    async function wearRandom() {
        if (busy) return;
        setBusy(true);
        try {
            const picked = await pickRandomOwnedOutfit(selected.owner);
            if (!picked) {
                setNotice('衣柜里还没有可穿的搭配');
                return;
            }
            applyOwnerHair(selected, applyOutfit(hair, picked));
            setNotice(`${selected.name} 穿上了「${picked.name}」`);
        } catch (error) {
            addToast(error instanceof Error ? error.message : '随机搭配失败', 'error');
        } finally {
            setBusy(false);
        }
    }

    function wearOutfit(outfit: SavedOutfit) {
        if (busy) return;
        applyOwnerHair(selected, applyOutfit(hair, outfit));
        setNotice(`换上了「${outfit.name}」`);
    }

    function randomMix() {
        if (busy) return;
        applyOwnerHair(selected, randomMixedHair(hair));
        setNotice('随机混搭了一套');
    }

    function chooseGarment(slot: WardrobeSlot, garmentId?: string) {
        if (busy) return;
        const next: ApprovedWardrobe = { ...cleanApprovedWardrobe(hair.wardrobe ?? approvedPresets.original.items) };
        if (!garmentId) {
            delete next[slot];
        } else {
            next[slot] = garmentId;
            if (slot === 'onepiece') {
                delete next.top;
                delete next.bottom;
            } else if (slot === 'top' || slot === 'bottom') {
                delete next.onepiece;
            }
        }
        applyOwnerHair(selected, { ...hair, bodyShape: 'blank', wardrobe: cleanApprovedWardrobe(next) });
        setNotice(`${wardrobeSlots[slot]}已更换`);
    }

    async function submitSave() {
        if (busy) return;
        setBusy(true);
        try {
            const result = await saveOutfitForOwner(selected.owner, hair, saveName);
            setOwnerData(previous => previous ? { ...previous, outfits: result.outfits } : previous);
            setSaveOpen(false);
            setSaveName('');
            setNotice(`已把「${result.outfit.name}」收进衣柜`);
            addToast('搭配已保存', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : '保存失败', 'error');
        } finally {
            setBusy(false);
        }
    }

    async function submitOutfitImport(file: File) {
        if (busy) return;
        setBusy(true);
        try {
            const result = await importOutfitForOwner(selected.owner, await file.text());
            setOwnerData(previous => previous ? { ...previous, outfits: result.outfits } : previous);
            setImportOpen(false);
            setNotice(`已导入「${result.outfit.name}」`);
            addToast('搭配文件已导入衣柜', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : '搭配文件导入失败', 'error');
        } finally {
            setBusy(false);
        }
    }

    async function submitImageImport(files: File[]) {
        if (!files.length || busy) return;
        setBusy(true);
        try {
            let latest = ownerData?.lookbook ?? [];
            for (const file of files) {
                const blob = await processImageToBlob(file, { maxWidth: 1200, quality: 0.86 });
                const imageRef = await putImageBlob(blob);
                latest = await addLookbookImage(selected.owner, lookbookName(file.name), imageRef);
            }
            setOwnerData(previous => previous ? { ...previous, lookbook: latest } : previous);
            setImportOpen(false);
            setNotice(`已导入 ${files.length} 张衣柜素材`);
            addToast('素材图已导入衣柜', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : '素材导入失败', 'error');
        } finally {
            setBusy(false);
        }
    }

    async function deleteOutfit(outfit: SavedOutfit) {
        if (busy) return;
        setBusy(true);
        try {
            const outfits = await removeOutfitForOwner(selected.owner, outfit.id);
            setOwnerData(previous => previous ? { ...previous, outfits } : previous);
            setNotice(`已删除「${outfit.name}」`);
        } catch (error) {
            addToast(error instanceof Error ? error.message : '删除失败', 'error');
        } finally {
            setBusy(false);
        }
    }

    async function deleteLookbook(item: WardrobeLookbookItem) {
        if (busy) return;
        setBusy(true);
        try {
            const lookbook = await removeLookbookImage(selected.owner, item.id);
            setOwnerData(previous => previous ? { ...previous, lookbook } : previous);
        } catch (error) {
            addToast(error instanceof Error ? error.message : '删除失败', 'error');
        } finally {
            setBusy(false);
        }
    }

    if (!isDataLoaded) {
        return (
            <main className="absolute inset-0 flex items-center justify-center bg-[#f7efe3] text-[#6b443d]" data-wardrobe-app="true">
                <div className="text-center">
                    <TShirt size={54} weight="duotone" className="mx-auto text-[#b57d86]" />
                    <p className="mt-2 text-sm font-bold">正在打开衣柜…</p>
                </div>
            </main>
        );
    }

    return (
        <main className="wardrobe-app absolute inset-0 flex flex-col overflow-hidden bg-[#f7efe3] text-[#4d3531]" data-wardrobe-app="true" data-statusbar-tone="dark">
            <header className="shrink-0 border-b border-[#ead8c7] bg-[#fff9f0] px-4 pb-2 shadow-[0_2px_12px_rgba(102,70,52,0.05)]" style={{ paddingTop: 'var(--chrome-top)' }}>
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <p className="text-[9px] font-black tracking-[0.24em] text-[#b9858b]">WARDROBE</p>
                        <h1 className="mt-0.5 text-[25px] font-black leading-none tracking-[0.04em] text-[#4b302e]">衣柜</h1>
                        <p className="mt-1 text-[10px] font-bold text-[#a27b72]">给自己，也给 TA 换一身</p>
                    </div>
                    <button type="button" aria-label="关闭衣柜" onClick={closeApp} className="grid h-9 w-9 place-items-center rounded-full border border-[#ddc6b7] bg-white/80 text-[#76524b]"><X size={16} weight="bold" /></button>
                </div>
                <div className="mt-3 flex gap-2 overflow-x-auto pb-1 no-scrollbar" role="tablist" aria-label="换装主人">
                    {persons.map(person => {
                        const active = person.id === selected.id;
                        return (
                            <button key={person.id} type="button" role="tab" aria-selected={active} onClick={() => { setOwnerId(person.id); setNotice(''); }} className={`flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1.5 text-[11px] font-bold transition ${active ? 'border-[#a96c73] bg-[#f0d7d5] text-[#6b3c42]' : 'border-[#e9d9cb] bg-[#fffdf8] text-[#8b6a60]'}`}>
                                {person.avatar ? <TokenImg value={person.avatar} alt="" className="h-6 w-6 rounded-full object-cover" /> : <span className="grid h-6 w-6 place-items-center rounded-full bg-[#ecd9c8] text-[10px] font-black text-[#8f6054]">{person.name.slice(0, 1)}</span>}
                                {person.name}
                            </button>
                        );
                    })}
                </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-7 no-scrollbar">
                <section className="relative mt-3 overflow-hidden rounded-[24px] border border-[#e5d0bf] shadow-[0_5px_0_#d5bfa9]">
                    <img src={asset('hero.webp')} alt="Muse 生成的衣帽间" className="h-[118px] w-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#3c2b25]/55 via-transparent to-transparent" />
                    <div className="absolute inset-y-0 left-0 flex max-w-[65%] flex-col justify-center px-4 text-white">
                        <span className="text-[9px] font-black tracking-[0.2em] text-white/75">MUSE CLOSET</span>
                        <strong className="mt-1 text-[15px] font-black leading-tight">把今天穿成<br />喜欢的样子</strong>
                    </div>
                </section>

                {notice && <div role="status" className="mt-2 rounded-2xl border border-[#e5cfb9] bg-[#fffaf2] px-3 py-2 text-[11px] font-bold text-[#764b43]">{notice}</div>}

                <section className="mt-3 rounded-[26px] border border-[#e4d0bf] bg-[#fffaf2] p-3 shadow-[0_3px_0_#dcc7b2]">
                    <div className="flex gap-3">
                        <div className="w-[44%] shrink-0">
                            <div className="relative aspect-[4/5] overflow-hidden rounded-[19px] border border-[#ead9c8] bg-[#f2e7da]">
                                {characterParts ? (
                                    <Puppet parts={characterParts} hair={{ ...hair, assets: { ...characterAssets, ...(hair.assets ?? {}) } }} view={previewView} yaw={0} motion="idle" wire={false} playing={false} appearance="outfit" focus="body" />
                                ) : characterState && !previewError ? (
                                    <div className="grid h-full place-items-center px-2 text-center text-[10px] font-bold text-[#a17b70]">正在换上角色本人的形象…</div>
                                ) : (
                                    <OutfitPreview hair={hair} parts={mannequinParts} name={`${selected.name}的当前搭配`} />
                                )}
                                <div className="pointer-events-none absolute left-2 top-2 flex max-w-[92%] items-center gap-1 rounded-full bg-white/85 px-1.5 py-1 shadow-sm backdrop-blur">
                                    {selected.avatar ? <TokenImg value={selected.avatar} alt="" className="h-4 w-4 rounded-full object-cover" /> : <span className="grid h-4 w-4 place-items-center rounded-full bg-[#ecd9c8] text-[8px] font-black text-[#8f6054]">{selected.name.slice(0, 1)}</span>}
                                    <span className="truncate text-[8px] font-black text-[#76524b]">{selected.name}</span>
                                </div>
                            </div>
                            <p className="mt-1.5 text-center text-[9px] font-bold text-[#b08b7c]">{characterParts ? '角色本人预览' : characterState && !previewError ? '正在准备角色形象' : previewError ? '角色预览失败 · 服装模特代替' : '服装模特预览'} · 3D 家园同步</p>
                        </div>
                        <div className="min-w-0 flex-1">
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#e7eadf] px-2 py-1 text-[9px] font-black text-[#5e775b]"><Sparkle size={11} weight="fill" /> 3D 家园形象</span>
                            <h2 className="mt-2 text-[15px] font-black leading-tight text-[#4b302e]">{selected.name} 的今日造型</h2>
                            <p className="mt-1 truncate text-[10px] font-bold text-[#a17b70]">{currentOutfit ? `「${currentOutfit.name}」` : '自由混搭'} · {pieceCount} 件单品</p>
                            <p className="mt-1 text-[10px] leading-4 text-[#8e6d63]">换装后写入共享的 3D 家园形象，小小窝、3D 拜访与首页居家会一起更新。</p>
                            {!has3DSource(selected.profile) && <p className="mt-1 text-[9px] font-bold leading-4 text-[#b06f66]">这个身份还没有 3D 形象，所以现在只能看到服装模特；先捏一个 3D 形象，衣服就会穿到本人身上。</p>}
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                                <button type="button" disabled={busy} onClick={() => void wearRandom()} className="inline-flex items-center gap-1 rounded-full border border-[#8f5b63] bg-[#eac7c8] px-2.5 py-1.5 text-[10px] font-black text-[#62383f] disabled:opacity-50"><Shuffle size={12} /> 随机一套</button>
                                <button type="button" disabled={busy} onClick={() => setSaveOpen(true)} className="inline-flex items-center gap-1 rounded-full border border-[#b89674] bg-[#f4dfbf] px-2.5 py-1.5 text-[10px] font-black text-[#664a32] disabled:opacity-50"><Plus size={12} weight="bold" /> 保存当前</button>
                                <button type="button" disabled={busy} onClick={() => setImportOpen(true)} className="inline-flex items-center gap-1 rounded-full border border-[#b99a83] bg-[#fffdf8] px-2.5 py-1.5 text-[10px] font-black text-[#77554a] disabled:opacity-50"><UploadSimple size={12} /> 导入</button>
                            </div>
                            <button type="button" role="switch" aria-checked={!!ownerData?.autoDress} disabled={busy || !ownerData || !has3DSource(selected.profile)} onClick={() => void toggleAutoDress()} className="mt-2.5 flex w-full items-center justify-between gap-2 rounded-2xl border border-[#ead4c2] bg-[#fffdf8] px-2.5 py-2 text-left text-[9px] font-bold text-[#8b665b] disabled:opacity-50">
                                <span>{selected.isPlayer ? '每天随机一套' : '每天自己挑一套'}</span>
                                <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${ownerData?.autoDress ? 'bg-[#8f6870]' : 'bg-[#ddcfc1]'}`}><span className={`absolute h-3.5 w-3.5 rounded-full bg-white shadow transition ${ownerData?.autoDress ? 'right-0.5' : 'left-0.5'}`} /></span>
                            </button>
                            {selected.owner.kind === 'character' && has3DSource(selected.profile) && (
                                <button type="button" onClick={() => { roomLaunch.request({ tab: 'home3D', charId: selected.owner.kind === 'character' ? selected.owner.characterId : '' }); openApp(AppID.Room); }} className="mt-2 inline-flex items-center gap-1 rounded-full px-1.5 py-1 text-[9px] font-black text-[#a26d74]">去3D家园看本人 →</button>
                            )}
                            {selected.owner.kind === 'character' && !has3DSource(selected.profile) && (
                                <button type="button" onClick={() => { characterLaunch.request({ charId: selected.owner.kind === 'character' ? selected.owner.characterId : '', openChibiStudio: true }); openApp(AppID.Character); }} className="mt-2 inline-flex items-center gap-1 rounded-full px-1.5 py-1 text-[9px] font-black text-[#a26d74]">先为 TA 捏 3D 形象 →</button>
                            )}
                            {selected.isPlayer && !has3DSource(selected.profile) && (
                                <button type="button" onClick={() => openApp(AppID.User)} className="mt-2 inline-flex items-center gap-1 rounded-full px-1.5 py-1 text-[9px] font-black text-[#a26d74]">去用户手办柜捏 3D 形象 →</button>
                            )}
                        </div>
                    </div>
                </section>

                <div className="mt-4 flex rounded-full border border-[#e6d4c2] bg-[#eadfcf] p-1" role="tablist" aria-label="衣柜分类">
                    <button type="button" role="tab" aria-selected={tab === 'outfits'} onClick={() => setTab('outfits')} className={`flex-1 rounded-full px-2 py-2 text-[11px] font-black transition ${tab === 'outfits' ? 'bg-[#fffaf2] text-[#5f3d42] shadow-sm' : 'text-[#94756a]'}`}>搭配</button>
                    <button type="button" role="tab" aria-selected={tab === 'pieces'} onClick={() => setTab('pieces')} className={`flex-1 rounded-full px-2 py-2 text-[11px] font-black transition ${tab === 'pieces' ? 'bg-[#fffaf2] text-[#5f3d42] shadow-sm' : 'text-[#94756a]'}`}>单品</button>
                    <button type="button" role="tab" aria-selected={tab === 'materials'} onClick={() => setTab('materials')} className={`flex-1 rounded-full px-2 py-2 text-[11px] font-black transition ${tab === 'materials' ? 'bg-[#fffaf2] text-[#5f3d42] shadow-sm' : 'text-[#94756a]'}`}>素材</button>
                </div>

                {tab === 'outfits' && (
                    <section className="mt-3">
                        <div className="mb-2 flex items-center justify-between px-1">
                            <div>
                                <h2 className="text-[14px] font-black text-[#4f3330]">衣柜里的搭配</h2>
                                <p className="mt-0.5 text-[10px] font-bold text-[#a17b70]">角色会从这些搭配里随机挑选</p>
                            </div>
                            <span className="text-[10px] font-black text-[#b18578]">{ownerLoading ? '读取中' : `${ownerData?.outfits.length ?? 0} 套`}</span>
                        </div>
                        {ownerLoading && <p className="rounded-2xl bg-[#fffaf2] p-4 text-center text-[11px] font-bold text-[#a17b70]">正在打开 TA 的衣柜…</p>}
                        {!ownerLoading && ownerData && (
                            <div className="grid grid-cols-2 gap-2.5">
                                {ownerData.outfits.map(outfit => (
                                    <article key={outfit.id} className="rounded-[20px] border border-[#e7d4c2] bg-[#fffaf2] p-2 shadow-[0_2px_0_#dfcbb7]">
                                        <button type="button" aria-label={`穿上${outfit.name}`} onClick={() => wearOutfit(outfit)} className="block w-full text-left">
                                            <div className="overflow-hidden rounded-[14px] border border-[#eedccb] bg-[#f1e6d8]"><OutfitPreview hair={applyOutfit(hair, outfit)} parts={mannequinParts} name={outfit.name} /></div>
                                            <strong className="mt-2 block truncate px-1 text-[11px] font-black text-[#5c3c37]">{outfit.name}</strong>
                                            <span className="mt-0.5 block px-1 text-[9px] font-bold text-[#ad877b]">{Object.keys(cleanApprovedWardrobe(outfit.clothes.wardrobe)).length} 件</span>
                                        </button>
                                        {!outfit.id.startsWith('starter-') && (
                                            <button type="button" aria-label={`删除${outfit.name}`} disabled={busy} onClick={() => void deleteOutfit(outfit)} className="ml-1 mt-1 inline-flex items-center gap-1 rounded-full px-1.5 py-1 text-[9px] font-bold text-[#b0766c] disabled:opacity-40"><Trash size={11} /> 删除</button>
                                        )}
                                    </article>
                                ))}
                            </div>
                        )}
                    </section>
                )}

                {tab === 'pieces' && (
                    <section className="mt-3">
                        <div className="mb-2 flex items-center justify-between gap-2 px-1">
                            <div>
                                <h2 className="text-[14px] font-black text-[#4f3330]">单品衣橱</h2>
                                <p className="mt-0.5 text-[10px] font-bold text-[#a17b70]">点衣服直接穿上，随时换回来</p>
                            </div>
                            <button type="button" disabled={busy} onClick={randomMix} className="inline-flex items-center gap-1 rounded-full border border-[#a9777c] bg-[#f0d4d4] px-2.5 py-1.5 text-[10px] font-black text-[#6c4247] disabled:opacity-50"><Shuffle size={12} /> 随机混搭</button>
                        </div>
                        <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar" role="tablist" aria-label="衣服分类">
                            {(Object.entries(wardrobeSlots) as Array<[WardrobeSlot, string]>).map(([slot, label]) => (
                                <button key={slot} type="button" role="tab" aria-selected={pieceSlot === slot} onClick={() => setPieceSlot(slot)} className={`shrink-0 rounded-full border px-3 py-1.5 text-[10px] font-black ${pieceSlot === slot ? 'border-[#8f5f68] bg-[#e9c9ca] text-[#5c343b]' : 'border-[#e5d3c1] bg-[#fffaf2] text-[#96766b]'}`}>{label}</button>
                            ))}
                        </div>
                        <div className="mt-1 grid grid-cols-3 gap-2">
                            <button type="button" aria-label={`不穿${wardrobeSlots[pieceSlot]}`} onClick={() => chooseGarment(pieceSlot)} className={`flex aspect-[1/1.12] flex-col items-center justify-center rounded-[16px] border-2 bg-[#fffaf2] text-[#b08b7d] ${cleanApprovedWardrobe(hair.wardrobe ?? approvedPresets.original.items)[pieceSlot] === undefined ? 'border-[#c08a8e]' : 'border-[#e7d5c3]'}`}>
                                <span className="text-[26px] font-light">∅</span>
                                <span className="mt-1 text-[9px] font-black">不穿</span>
                            </button>
                            {NON_HALLOWEEN_GARMENTS.filter(garment => garment.slot === pieceSlot).map(garment => {
                                const active = cleanApprovedWardrobe(hair.wardrobe ?? approvedPresets.original.items)[pieceSlot] === garment.id;
                                return (
                                    <button key={garment.id} type="button" aria-label={garment.label} aria-pressed={active} onClick={() => chooseGarment(pieceSlot, garment.id)} className={`relative overflow-hidden rounded-[16px] border-2 bg-[#f6ecdf] p-1 text-left transition ${active ? 'border-[#a56c77] shadow-[0_2px_0_#d8b9a6]' : 'border-[#ebdac9]'}`}>
                                        <img src={`${BODY_ASSET_BASE}${garment.id}.png`} alt="" loading="lazy" className="h-[86px] w-full object-contain" onError={event => { (event.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }} />
                                        <span className="block truncate px-0.5 pb-1 pt-1 text-[9px] font-black leading-tight text-[#715046]">{garment.label}</span>
                                        {active && <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-[#9d6872] text-white"><Check size={10} weight="bold" /></span>}
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                )}

                {tab === 'materials' && (
                    <section className="mt-3">
                        <div className="mb-2 flex items-center justify-between px-1">
                            <div>
                                <h2 className="text-[14px] font-black text-[#4f3330]">衣柜素材</h2>
                                <p className="mt-0.5 text-[10px] font-bold text-[#a17b70]">导入搭配文件，或把造型灵感图收进衣柜</p>
                            </div>
                            <button type="button" disabled={busy} onClick={() => setImportOpen(true)} className="inline-flex items-center gap-1 rounded-full border border-[#b99a83] bg-[#fffaf2] px-2.5 py-1.5 text-[10px] font-black text-[#77554a] disabled:opacity-50"><UploadSimple size={12} /> 导入</button>
                        </div>
                        <div className="mb-3 grid grid-cols-2 gap-2">
                            <figure className="overflow-hidden rounded-[18px] border border-[#e8d8c6] bg-[#fffaf2]"><img src={asset('muse-look-sage.webp')} alt="Muse 灵感：苔绿开衫套装" className="aspect-square w-full object-cover" /><figcaption className="px-3 py-2 text-[10px] font-black text-[#705147]">Muse · 苔绿开衫套装</figcaption></figure>
                            <figure className="overflow-hidden rounded-[18px] border border-[#e8d8c6] bg-[#fffaf2]"><img src={asset('muse-look-rose.webp')} alt="Muse 灵感：莓粉夏日连衣裙" className="aspect-square w-full object-cover" /><figcaption className="px-3 py-2 text-[10px] font-black text-[#705147]">Muse · 莓粉夏日连衣裙</figcaption></figure>
                        </div>
                        <div className="mb-2 flex items-center justify-between px-1">
                            <h3 className="text-[12px] font-black text-[#5a3c37]">我的素材图</h3>
                            <span className="text-[10px] font-bold text-[#b08b7d]">{ownerData?.lookbook.length ?? 0} 张</span>
                        </div>
                        {ownerData && ownerData.lookbook.length > 0 ? (
                            <div className="grid grid-cols-3 gap-2">
                                {ownerData.lookbook.map(item => <LookbookImage key={item.id} item={item} busy={busy} onDelete={() => void deleteLookbook(item)} />)}
                            </div>
                        ) : (
                            <button type="button" disabled={busy} onClick={() => setImportOpen(true)} className="flex w-full flex-col items-center justify-center gap-2 rounded-[20px] border-2 border-dashed border-[#dfc9b5] bg-[#fffaf2] px-4 py-7 text-[#ae887a] disabled:opacity-50">
                                <ImageSquare size={30} weight="duotone" />
                                <span className="text-[11px] font-black">还没有素材图，点这里导入</span>
                                <span className="text-[9px] font-bold">支持 PNG / JPG / WebP</span>
                            </button>
                        )}
                    </section>
                )}
            </div>

            {characterState && extraItems !== undefined && (
                <CreatorRollBridge
                    key={`${ownerKey}:${previewBridgeKey}`}
                    request={previewCreatorReady ? 1 : 0}
                    savedState={characterState}
                    extraItems={extraItems}
                    onReady={() => setPreviewCreatorReady(true)}
                    onResult={result => {
                        if (previewOwnerRef.current !== ownerKey) return;
                        setCharacterAssets(selectedHairAssets(result.state));
                        void decodeParts(result, hair).then(parts => {
                            if (previewOwnerRef.current === ownerKey) setCharacterParts(parts);
                        }).catch(() => {
                            if (previewOwnerRef.current === ownerKey) setPreviewError('角色形象加载失败，先用服装模特预览。');
                        });
                    }}
                    onError={() => {
                        if (previewOwnerRef.current === ownerKey) setPreviewError('角色形象加载失败，先用服装模特预览。');
                    }}
                />
            )}
            <input ref={outfitInputRef} type="file" accept=".json,.sully-outfit.json,application/json" className="hidden" aria-label="导入搭配文件" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void submitOutfitImport(file); }} />
            <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple className="hidden" aria-label="导入素材图片" onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) void submitImageImport(files); }} />

            {saveOpen && (
                <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#3a2522]/35 p-3" onClick={() => !busy && setSaveOpen(false)}>
                    <form className="w-full max-w-md rounded-[26px] border border-[#ead5c3] bg-[#fffaf2] p-4 shadow-2xl" onClick={event => event.stopPropagation()} onSubmit={event => { event.preventDefault(); void submitSave(); }}>
                        <h2 className="text-[16px] font-black text-[#4f3330]">把当前搭配收进衣柜</h2>
                        <p className="mt-1 text-[10px] font-bold text-[#a17b70]">保存后，角色之后就能自己随机穿到这套。</p>
                        <input autoFocus aria-label="搭配名称" maxLength={40} value={saveName} onChange={event => setSaveName(event.target.value)} placeholder="给这套搭配起个名字" className="mt-3 w-full rounded-2xl border border-[#dfc9b6] bg-white px-3 py-3 text-[13px] font-bold text-[#5b3b36] outline-none placeholder:text-[#c1a59a]" />
                        <div className="mt-3 flex justify-end gap-2">
                            <button type="button" disabled={busy} onClick={() => setSaveOpen(false)} className="rounded-full px-4 py-2 text-[11px] font-black text-[#9b766b]">取消</button>
                            <button type="submit" disabled={busy} className="rounded-full border border-[#7e5159] bg-[#e9c5c7] px-4 py-2 text-[11px] font-black text-[#5d353c] disabled:opacity-50">保存搭配</button>
                        </div>
                    </form>
                </div>
            )}

            {importOpen && (
                <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#3a2522]/35 p-3" onClick={() => !busy && setImportOpen(false)}>
                    <div className="w-full max-w-md rounded-[26px] border border-[#ead5c3] bg-[#fffaf2] p-4 shadow-2xl" onClick={event => event.stopPropagation()}>
                        <div className="flex items-center justify-between">
                            <h2 className="text-[16px] font-black text-[#4f3330]">导入到衣柜</h2>
                            <button type="button" aria-label="关闭导入" disabled={busy} onClick={() => setImportOpen(false)} className="grid h-8 w-8 place-items-center rounded-full bg-[#f3e6d8] text-[#896458]"><X size={14} /></button>
                        </div>
                        <p className="mt-1 text-[10px] font-bold text-[#a17b70]">搭配文件会变成可穿的衣服，图片会进入素材图。</p>
                        <button type="button" disabled={busy} onClick={() => outfitInputRef.current?.click()} className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-[#e6d2bf] bg-white p-3 text-left active:bg-[#fdf7ee]">
                            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#f1e3d3] text-[#835c53]"><TShirt size={20} weight="duotone" /></span>
                            <span className="min-w-0"><strong className="block text-[12px] font-black text-[#5d3d37]">导入搭配文件</strong><small className="block text-[10px] font-bold text-[#ac887b]">.json / .sully-outfit.json</small></span>
                        </button>
                        <button type="button" disabled={busy} onClick={() => imageInputRef.current?.click()} className="mt-2 flex w-full items-center gap-3 rounded-2xl border border-[#e6d2bf] bg-white p-3 text-left active:bg-[#fdf7ee]">
                            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#f1e3d3] text-[#835c53]"><ImageSquare size={20} weight="duotone" /></span>
                            <span className="min-w-0"><strong className="block text-[12px] font-black text-[#5d3d37]">导入素材图片</strong><small className="block text-[10px] font-bold text-[#ac887b]">收进衣柜素材图，作为造型灵感</small></span>
                        </button>
                    </div>
                </div>
            )}
        </main>
    );
}
