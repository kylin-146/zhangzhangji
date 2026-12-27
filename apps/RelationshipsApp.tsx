import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useOS } from '../context/OSContext';
import BackButton from '../components/os/BackButton';
import { relationLabel } from '../utils/definedRelationships';
import { trackEvent } from '../utils/analytics';
import { DB } from '../utils/db';
import type { CharacterProfile } from '../types';
import {
    DEFAULT_RELATIONSHIP_GRAPH_SIZE,
    PLAYER_NODE_ID,
    RELATIONSHIP_GRAPH_ZOOM_STEP,
    RELATIONSHIP_GROUP_ALL,
    RELATIONSHIP_GROUP_UNGROUPED,
    buildRelationshipGraph,
    defaultRelationshipGraphViewport,
    filterRelationshipGraph,
    layoutRelationshipGraph,
    panRelationshipGraph,
    relationshipCharacterNodeId,
    relationshipGroupFilterValue,
    relationshipSelectionForNode,
    sameRelationshipSelection,
    zoomRelationshipGraph,
    type RelationshipGraphEdge,
    type RelationshipGraphViewport,
    type RelationshipSelection,
    type RelationshipViewMode,
} from '../utils/relationshipGraph';

function relationshipPatch(current: CharacterProfile, targetId: string, playerView: boolean, value: string): Pick<CharacterProfile, 'definedRelationships'> {
    const before = current.definedRelationships ?? {};
    if (targetId === 'player') return { definedRelationships: { ...before,
        [playerView ? 'fromPlayer' : 'toPlayer']: value || undefined } };
    const relations = { ...before.characters };
    if (value) relations[targetId] = value;
    else delete relations[targetId];
    return { definedRelationships: { ...before, characters: relations } };
}

function isActivationKey(event: React.KeyboardEvent): boolean {
    return event.key === 'Enter' || event.key === ' ';
}

export default function RelationshipsApp() {
    const { characters, characterGroups, updateCharacter, closeApp, userProfile } = useOS();
    const [view, setView] = useState<RelationshipViewMode>('list');
    const [characterId, setCharacterId] = useState('');
    const [targetId, setTargetId] = useState('player');
    const [playerView, setPlayerView] = useState(false);
    const [draft, setDraft] = useState('');
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [query, setQuery] = useState('');
    const [groupFilter, setGroupFilter] = useState(RELATIONSHIP_GROUP_ALL);
    const [viewport, setViewport] = useState<RelationshipGraphViewport>(() => defaultRelationshipGraphViewport());
    const [graphSize, setGraphSize] = useState(DEFAULT_RELATIONSHIP_GRAPH_SIZE);
    const [dragging, setDragging] = useState(false);
    const [revealTick, setRevealTick] = useState(0);
    const character = characters.find(c => c.id === characterId) ?? characters[0];
    const target = targetId === 'player' ? null : characters.find(c => c.id === targetId);
    const label = useMemo(() => character
        ? targetId === 'player'
            ? (playerView ? character.definedRelationships?.fromPlayer : character.definedRelationships?.toPlayer) ?? ''
            : character.definedRelationships?.characters?.[targetId] ?? ''
        : '', [character, targetId, playerView]);
    useEffect(() => { setDraft(label); }, [label, character?.id, targetId, playerView]);
    useEffect(() => { setSaved(false); }, [character?.id, targetId, playerView]);

    const sourceName = playerView && !target ? userProfile.name || '我' : character?.name || '角色';
    const targetName = playerView && !target ? character?.name || '角色' : target?.name || (userProfile.name || '我');

    const hasCharacter = Boolean(character);
    const playerName = userProfile.name?.trim() || '我';
    const graph = useMemo(() => buildRelationshipGraph(characters, playerName), [characters, playerName]);
    const filteredGraph = useMemo(
        () => filterRelationshipGraph(graph, { query, groupFilter, groups: characterGroups }),
        [graph, query, groupFilter, characterGroups],
    );
    const graphLayout = useMemo(
        () => layoutRelationshipGraph(filteredGraph, graphSize.width, graphSize.height),
        [filteredGraph, graphSize.width, graphSize.height],
    );
    const selection: RelationshipSelection | null = character
        ? { characterId: character.id, targetId, playerView }
        : null;
    const visibleCharacterCount = graphLayout.nodes.filter(node => node.kind === 'character').length;
    const ownerNodeId = character ? relationshipCharacterNodeId(character.id) : null;
    const targetNodeId = targetId === PLAYER_NODE_ID ? PLAYER_NODE_ID : relationshipCharacterNodeId(targetId);
    const selectedEdge = selection
        ? graphLayout.edges.find(edge => sameRelationshipSelection(edge.selection, selection))
        : undefined;
    const orderedEdges = selectedEdge
        ? [...graphLayout.edges.filter(edge => edge.id !== selectedEdge.id), selectedEdge]
        : graphLayout.edges;

    const editorRef = useRef<HTMLElement>(null);
    const graphHostRef = useRef<HTMLDivElement>(null);
    const svgRef = useRef<SVGSVGElement>(null);
    const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
    const pinchRef = useRef<{ distance: number; mid: { x: number; y: number } } | null>(null);
    const lastPointerRef = useRef<{ x: number; y: number } | null>(null);

    const markerPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '') || 'relationship';
    const arrowMarkerId = `${markerPrefix}-arrow`;
    const activeArrowMarkerId = `${markerPrefix}-arrow-active`;
    const primaryColor = 'hsl(var(--primary-hue), var(--primary-sat), var(--primary-lightness))';
    const hasVisibleGraph = hasCharacter && graphLayout.nodes.length > 0;

    useEffect(() => {
        if (view !== 'graph' || !hasCharacter) return;
        const host = graphHostRef.current;
        if (!host) return;
        const measure = () => {
            const rect = host.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const width = Math.round(rect.width);
            const height = Math.round(rect.height);
            setGraphSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
        };
        measure();
        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', measure);
            return () => window.removeEventListener('resize', measure);
        }
        const observer = new ResizeObserver(measure);
        observer.observe(host);
        return () => observer.disconnect();
    }, [view, hasCharacter]);

    useEffect(() => { setViewport(defaultRelationshipGraphViewport()); }, [query, groupFilter]);

    useEffect(() => {
        if (revealTick === 0 || view !== 'graph') return;
        editorRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }, [revealTick, view]);

    useEffect(() => {
        if (view !== 'graph' || !hasVisibleGraph) return;
        const svg = svgRef.current;
        if (!svg) return;
        const handleWheel = (event: WheelEvent) => {
            if (!event.deltaY) return;
            event.preventDefault();
            const rect = svg.getBoundingClientRect();
            const scaleX = rect.width > 0 ? graphSize.width / rect.width : 1;
            const scaleY = rect.height > 0 ? graphSize.height / rect.height : 1;
            const anchor = { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
            const factor = event.deltaY < 0 ? RELATIONSHIP_GRAPH_ZOOM_STEP : 1 / RELATIONSHIP_GRAPH_ZOOM_STEP;
            setViewport(current => zoomRelationshipGraph(current, factor, anchor));
        };
        svg.addEventListener('wheel', handleWheel, { passive: false });
        return () => svg.removeEventListener('wheel', handleWheel);
    }, [view, hasVisibleGraph, graphSize.width, graphSize.height]);

    async function save() {
        if (!character || busy) return;
        const value = relationLabel(draft);
        setBusy(true); setSaved(false); setError('');
        try {
            const latest = await DB.getCharacter(character.id);
            if (!latest) throw new Error('角色已被删除，请重新选择');
            await DB.saveCharacter({ ...latest, ...relationshipPatch(latest, targetId, playerView, value) });
            await updateCharacter(character.id, current => relationshipPatch(current, targetId, playerView, value));
            setSaved(true);
            trackEvent('保存人物关系', { 方向: targetId === 'player' ? '玩家角色' : '角色角色' });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '保存失败，请重试');
        } finally { setBusy(false); }
    }

    function selectRelation(next: RelationshipSelection) {
        setCharacterId(next.characterId);
        setTargetId(next.targetId);
        setPlayerView(next.playerView);
        setRevealTick(tick => tick + 1);
    }

    function handleEdgeSelect(edge: RelationshipGraphEdge) {
        selectRelation(edge.selection);
    }

    function handleNodeSelect(nodeId: string) {
        if (!selection) return;
        const next = relationshipSelectionForNode(nodeId, graph, selection);
        if (next) selectRelation(next);
    }

    function graphMetrics(svg: SVGSVGElement) {
        const rect = svg.getBoundingClientRect();
        return {
            rect,
            scaleX: rect.width > 0 ? graphSize.width / rect.width : 1,
            scaleY: rect.height > 0 ? graphSize.height / rect.height : 1,
        };
    }

    function handleGraphPointerDown(event: React.PointerEvent<SVGSVGElement>) {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        const pointerId = event.pointerId ?? 0;
        pointersRef.current.set(pointerId, { x: event.clientX, y: event.clientY });
        try { event.currentTarget.setPointerCapture?.(pointerId); } catch { /* 旧浏览器或测试环境没有指针捕获 */ }
        if (pointersRef.current.size === 1) {
            lastPointerRef.current = { x: event.clientX, y: event.clientY };
            pinchRef.current = null;
            setDragging(true);
        } else if (pointersRef.current.size === 2) {
            const [first, second] = Array.from(pointersRef.current.values());
            pinchRef.current = {
                distance: Math.hypot(second.x - first.x, second.y - first.y),
                mid: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
            };
        }
    }

    function handleGraphPointerMove(event: React.PointerEvent<SVGSVGElement>) {
        const pointerId = event.pointerId ?? 0;
        const pointers = pointersRef.current;
        if (!pointers.has(pointerId)) return;
        pointers.set(pointerId, { x: event.clientX, y: event.clientY });
        const { rect, scaleX, scaleY } = graphMetrics(event.currentTarget);
        if (pointers.size >= 2) {
            const [first, second] = Array.from(pointers.values());
            const distance = Math.hypot(second.x - first.x, second.y - first.y);
            const mid = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
            const previous = pinchRef.current;
            if (previous && previous.distance > 0 && distance > 0) {
                const anchor = { x: (mid.x - rect.left) * scaleX, y: (mid.y - rect.top) * scaleY };
                setViewport(current => {
                    const zoomed = zoomRelationshipGraph(current, distance / previous.distance, anchor);
                    return panRelationshipGraph(zoomed, (mid.x - previous.mid.x) * scaleX, (mid.y - previous.mid.y) * scaleY);
                });
            }
            pinchRef.current = { distance, mid };
            return;
        }
        const previous = lastPointerRef.current;
        if (!previous) {
            lastPointerRef.current = { x: event.clientX, y: event.clientY };
            return;
        }
        const dx = event.clientX - previous.x;
        const dy = event.clientY - previous.y;
        lastPointerRef.current = { x: event.clientX, y: event.clientY };
        if (!dx && !dy) return;
        const moveX = dx * scaleX;
        const moveY = dy * scaleY;
        setViewport(current => panRelationshipGraph(current, moveX, moveY));
    }

    function handleGraphPointerEnd(event: React.PointerEvent<SVGSVGElement>) {
        const pointerId = event.pointerId ?? 0;
        const pointers = pointersRef.current;
        pointers.delete(pointerId);
        try { event.currentTarget.releasePointerCapture?.(pointerId); } catch { /* 同上 */ }
        pinchRef.current = null;
        if (pointers.size === 0) {
            lastPointerRef.current = null;
            setDragging(false);
        } else {
            const remaining = Array.from(pointers.values())[0];
            lastPointerRef.current = { x: remaining.x, y: remaining.y };
        }
    }

    const sourceSelect = character ? <label className="block text-sm font-medium">从谁的视角
        <select aria-label="从谁的视角" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3" value={character.id} onChange={e => { setCharacterId(e.target.value); if (targetId === e.target.value) setTargetId('player'); }}>
            {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
    </label> : null;

    const targetSelect = character ? <label className="block text-sm font-medium">关系对象
        <select aria-label="关系对象" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3" value={targetId} onChange={e => { setTargetId(e.target.value); setPlayerView(false); }}>
            <option value="player">{userProfile.name || '我'}</option>
            {characters.filter(c => c.id !== character.id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
    </label> : null;

    const directionControls = character ? (targetId === 'player' ? <div className="flex gap-2">
        <button type="button" aria-pressed={!playerView} className={`min-h-11 flex-1 rounded-lg text-sm ${!playerView ? 'bg-primary text-white' : 'bg-white'}`} onClick={() => setPlayerView(false)}>角色看玩家</button>
        <button type="button" aria-pressed={playerView} className={`min-h-11 flex-1 rounded-lg text-sm ${playerView ? 'bg-primary text-white' : 'bg-white'}`} onClick={() => setPlayerView(true)}>玩家看角色</button>
    </div> : <button type="button" className="min-h-11 w-full rounded-lg bg-white text-sm" onClick={() => { setCharacterId(targetId); setTargetId(character.id); }}>切换视角：查看对方眼中的关系</button>) : null;

    const identityControls = character ? <>
        {sourceSelect}
        {targetSelect}
        {directionControls}
    </> : null;

    const relationCard = character ? <section ref={editorRef} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        {view === 'graph' && <div className="space-y-3">{identityControls}</div>}
        <label className="block text-sm font-medium">{sourceName} → {targetName}
            <input className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3" maxLength={100} value={draft} onChange={e => { setDraft(e.target.value); setSaved(false); }} placeholder="例如：朋友、恋人、同事、竞争对手" />
        </label>
        <p className="text-xs text-slate-600">清空后保存可删除这条手动设定。关系名称只作为资料提供给角色。</p>
        <button type="button" disabled={busy || relationLabel(draft) === relationLabel(label)} className="min-h-12 w-full rounded-lg bg-primary font-medium text-white disabled:opacity-50" onClick={() => void save()}>{busy ? '保存中…' : '保存关系'}</button>
        {saved && <p role="status" className="text-sm text-green-700">已保存</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section> : null;

    const nodeNameById = new Map(graphLayout.nodes.map(node => [node.id, node.name]));

    const graphCanvas = <div
        ref={graphHostRef}
        className="relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-white"
        style={{
            height: 'clamp(300px, 46vh, 460px)',
            backgroundImage: 'radial-gradient(circle, #e2e8f0 1px, transparent 1px)',
            backgroundSize: '18px 18px',
        }}
    >
        {graphLayout.nodes.length === 0 ? <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-sm text-slate-500">没有匹配的角色或关系</p>
            <button type="button" className="min-h-11 rounded-lg bg-slate-100 px-4 text-sm text-slate-600" onClick={() => { setQuery(''); setGroupFilter(RELATIONSHIP_GROUP_ALL); }}>清除筛选</button>
        </div> : <svg
            ref={svgRef}
            role="group"
            aria-label="人物关系图"
            viewBox={`0 0 ${graphLayout.width} ${graphLayout.height}`}
            className="h-full w-full select-none"
            style={{ touchAction: 'none', cursor: dragging ? 'grabbing' : 'grab' }}
            onPointerDown={handleGraphPointerDown}
            onPointerMove={handleGraphPointerMove}
            onPointerUp={handleGraphPointerEnd}
            onPointerCancel={handleGraphPointerEnd}
        >
            <defs>
                <marker id={arrowMarkerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto">
                    <path d="M 0 0 L 10 5 L 0 10 Z" fill="#94a3b8" />
                </marker>
                <marker id={activeArrowMarkerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto">
                    <path d="M 0 0 L 10 5 L 0 10 Z" fill={primaryColor} />
                </marker>
            </defs>
            <g data-relationship-viewport="true" transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
                {orderedEdges.map(edge => {
                    const selected = !!selection && sameRelationshipSelection(edge.selection, selection);
                    const fromName = nodeNameById.get(edge.sourceId) ?? '';
                    const toName = nodeNameById.get(edge.targetId) ?? '';
                    return <g
                        key={edge.id}
                        data-relationship-edge={edge.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${fromName} 对 ${toName} 的关系：${edge.label}`}
                        aria-pressed={selected}
                        className="cursor-pointer outline-none"
                        onClick={event => { event.stopPropagation(); handleEdgeSelect(edge); }}
                        onKeyDown={event => { if (isActivationKey(event)) { event.preventDefault(); handleEdgeSelect(edge); } }}
                        onPointerDown={event => event.stopPropagation()}
                    >
                        <title>{`${fromName} → ${toName}：${edge.label}`}</title>
                        <path
                            d={edge.path}
                            fill="none"
                            stroke={selected ? primaryColor : '#94a3b8'}
                            strokeWidth={selected ? 2.2 : 1.4}
                            strokeLinecap="round"
                            markerEnd={`url(#${selected ? activeArrowMarkerId : arrowMarkerId})`}
                            pointerEvents="none"
                        />
                        <path d={edge.path} fill="none" stroke="transparent" strokeWidth={16} pointerEvents="stroke" />
                        <text
                            x={edge.labelX}
                            y={edge.labelY}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fontSize={11}
                            fontWeight={selected ? 600 : 500}
                            fill={selected ? '#0f172a' : '#475569'}
                            stroke="#ffffff"
                            strokeWidth={4}
                            strokeLinejoin="round"
                            paintOrder="stroke"
                        >
                            {edge.displayLabel}
                        </text>
                    </g>;
                })}
                {graphLayout.nodes.map(node => {
                    const isPlayer = node.kind === 'player';
                    const selected = node.id === ownerNodeId || node.id === targetNodeId;
                    const initial = Array.from(node.name.trim())[0] ?? '?';
                    return <g
                        key={node.id}
                        data-relationship-node={node.id}
                        role="button"
                        tabIndex={0}
                        aria-label={isPlayer ? `玩家 ${node.name}，编辑关系` : `角色 ${node.name}，编辑关系`}
                        aria-pressed={selected}
                        className="cursor-pointer outline-none"
                        onClick={event => { event.stopPropagation(); handleNodeSelect(node.id); }}
                        onKeyDown={event => { if (isActivationKey(event)) { event.preventDefault(); handleNodeSelect(node.id); } }}
                        onPointerDown={event => event.stopPropagation()}
                    >
                        <title>{isPlayer ? `玩家：${node.name}` : node.name}</title>
                        <circle cx={node.x} cy={node.y} r={node.radius + 6} fill={selected ? primaryColor : 'transparent'} fillOpacity={selected ? 0.16 : 0} />
                        <circle
                            cx={node.x}
                            cy={node.y}
                            r={node.radius}
                            fill={isPlayer ? primaryColor : '#ffffff'}
                            stroke={selected || isPlayer ? primaryColor : '#94a3b8'}
                            strokeWidth={selected ? 2.6 : 1.5}
                        />
                        <text x={node.x} y={node.y} textAnchor="middle" dominantBaseline="central" fontSize={Math.max(11, node.radius * 0.84)} fontWeight={600} fill={isPlayer ? '#ffffff' : '#334155'} pointerEvents="none">
                            {initial}
                        </text>
                        <text x={node.x} y={node.y + node.radius + 15} textAnchor="middle" fontSize={11} fontWeight={selected ? 600 : 500} fill="#475569" stroke="#ffffff" strokeWidth={4} strokeLinejoin="round" paintOrder="stroke">
                            {node.displayName}
                        </text>
                        {isPlayer && <text x={node.x} y={node.y + node.radius + 27} textAnchor="middle" fontSize={9} fill="#64748b" stroke="#ffffff" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">玩家</text>}
                    </g>;
                })}
            </g>
        </svg>}
        {graphLayout.edges.length === 0 && graphLayout.nodes.length > 0 && visibleCharacterCount > 0 && <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-xs text-slate-500">还没有设定关系，点角色开始填写</p>}
    </div>;

    const toolbar = <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
            <input
                type="search"
                aria-label="搜索角色或关系"
                placeholder="搜索角色或关系"
                maxLength={60}
                value={query}
                onChange={e => setQuery(e.target.value)}
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm"
            />
            <label className="flex shrink-0 items-center gap-2 text-xs text-slate-600">分组
                <select aria-label="按角色分组筛选" className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900" value={groupFilter} onChange={e => setGroupFilter(e.target.value)}>
                    <option value={RELATIONSHIP_GROUP_ALL}>全部</option>
                    {characterGroups.map(group => <option key={group.id} value={relationshipGroupFilterValue(group.id)}>{group.name}</option>)}
                    <option value={RELATIONSHIP_GROUP_UNGROUPED}>未分组</option>
                </select>
            </label>
        </div>
        <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">{visibleCharacterCount} 个角色 · {graphLayout.edges.length} 条关系</span>
            <div className="flex items-center gap-1">
                <button type="button" aria-label="缩小关系图" className="min-h-11 min-w-11 rounded-lg bg-slate-100 text-lg leading-none text-slate-600" onClick={() => setViewport(current => zoomRelationshipGraph(current, 1 / RELATIONSHIP_GRAPH_ZOOM_STEP, { x: graphSize.width / 2, y: graphSize.height / 2 }))}>−</button>
                <button type="button" aria-label="复位关系图" className="min-h-11 min-w-16 rounded-lg bg-slate-100 px-2 text-xs text-slate-600" onClick={() => setViewport(defaultRelationshipGraphViewport())}>{Math.round(viewport.scale * 100)}%</button>
                <button type="button" aria-label="放大关系图" className="min-h-11 min-w-11 rounded-lg bg-slate-100 text-lg leading-none text-slate-600" onClick={() => setViewport(current => zoomRelationshipGraph(current, RELATIONSHIP_GRAPH_ZOOM_STEP, { x: graphSize.width / 2, y: graphSize.height / 2 }))}>+</button>
            </div>
        </div>
    </div>;

    return <main className="flex h-full min-h-0 flex-col bg-slate-50 text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-4"><BackButton onClick={closeApp} className="min-h-12 min-w-12" /><h1 className="text-lg font-semibold">人物关系</h1></header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            <p className="text-sm text-slate-600">关系有方向。你保存的设定会用于后续对话，并优先于 AI 推断的关系。</p>
            <div role="tablist" aria-label="人物关系视图" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1">
                <button type="button" role="tab" aria-selected={view === 'list'} className={`min-h-11 rounded-lg text-sm font-medium ${view === 'list' ? 'bg-white text-primary shadow-sm' : 'text-slate-600'}`} onClick={() => setView('list')}>列表</button>
                <button type="button" role="tab" aria-selected={view === 'graph'} className={`min-h-11 rounded-lg text-sm font-medium ${view === 'graph' ? 'bg-white text-primary shadow-sm' : 'text-slate-600'}`} onClick={() => setView('graph')}>关系图</button>
            </div>
            {!character ? <p>先在神经链接创建角色。</p> : view === 'list' ? <div className="space-y-4">
                {identityControls}
                {relationCard}
            </div> : <div className="space-y-3">
                {toolbar}
                {graphCanvas}
                {relationCard}
            </div>}
        </div>
    </main>;
}
