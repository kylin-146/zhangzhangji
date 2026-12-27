import { describe, expect, it } from 'vitest';
import {
    PLAYER_NODE_ID,
    RELATIONSHIP_GRAPH_MAX_SCALE,
    RELATIONSHIP_GRAPH_MIN_SCALE,
    buildRelationshipGraph,
    clampRelationshipGraphScale,
    defaultRelationshipGraphViewport,
    filterRelationshipGraph,
    layoutRelationshipGraph,
    panRelationshipGraph,
    relationshipCharacterIdFromNodeId,
    relationshipCharacterNodeId,
    relationshipGroupFilterValue,
    relationshipSelectionForNode,
    sameRelationshipSelection,
    truncateGraphText,
    zoomRelationshipGraph,
    type RelationshipGraphCharacter,
} from './relationshipGraph';

function sampleCharacters(): RelationshipGraphCharacter[] {
    return [
        { id: 'a', name: '甲', groupId: 'g1', definedRelationships: { toPlayer: '  恋人  ', fromPlayer: '朋友', characters: { b: '同事', ghost: '幽灵', a: '自己' } } },
        { id: 'b', name: '乙', groupId: 'g2', definedRelationships: { toPlayer: '对手', characters: { a: '搭档' } } },
        { id: 'c', name: '丙', groupId: 'g1', definedRelationships: { fromPlayer: '粉丝' } },
        { id: 'd', name: '丁', definedRelationships: { characters: { b: '老师' } } },
    ];
}

const groups = [{ id: 'g1' }, { id: 'g2' }];

describe('buildRelationshipGraph', () => {
    it('包含玩家与所有角色，按方向读取 definedRelationships 并跳过空标签、自环和失效角色', () => {
        const characters = sampleCharacters();
        const snapshot = JSON.stringify(characters);
        const graph = buildRelationshipGraph(characters, '我');

        expect(graph.nodes.map(node => node.id)).toEqual([
            PLAYER_NODE_ID,
            relationshipCharacterNodeId('a'),
            relationshipCharacterNodeId('b'),
            relationshipCharacterNodeId('c'),
            relationshipCharacterNodeId('d'),
        ]);
        expect(graph.nodes[0]).toMatchObject({ kind: 'player', name: '我' });
        expect(graph.nodes[1]).toMatchObject({ kind: 'character', characterId: 'a', name: '甲', groupId: 'g1' });
        expect(graph.nodes[4]).toMatchObject({ kind: 'character', characterId: 'd', groupId: undefined });

        expect(graph.edges.map(edge => [edge.id, edge.label])).toEqual([
            ['character:a->player', '恋人'],
            ['player->character:a', '朋友'],
            ['character:a->character:b', '同事'],
            ['character:b->player', '对手'],
            ['character:b->character:a', '搭档'],
            ['player->character:c', '粉丝'],
            ['character:d->character:b', '老师'],
        ]);
        expect(graph.edges.find(edge => edge.id === 'character:a->player')).toMatchObject({
            direction: 'character-to-player',
            selection: { characterId: 'a', targetId: 'player', playerView: false },
        });
        expect(graph.edges.find(edge => edge.id === 'player->character:a')).toMatchObject({
            direction: 'player-to-character',
            selection: { characterId: 'a', targetId: 'player', playerView: true },
        });
        expect(graph.edges.find(edge => edge.id === 'character:a->character:b')).toMatchObject({
            direction: 'character-to-character',
            selection: { characterId: 'a', targetId: 'b', playerView: false },
        });
        // 只读：不修改角色对象或原始关系文字。
        expect(JSON.stringify(characters)).toBe(snapshot);
        expect(characters[0].definedRelationships?.toPlayer).toBe('  恋人  ');
    });

    it('角色编号为 player 时也不会和玩家节点冲突；重复角色只取第一份', () => {
        const graph = buildRelationshipGraph([
            { id: 'player', name: '同名', definedRelationships: { toPlayer: '自己人' } },
            { id: 'player', name: '重复', definedRelationships: { toPlayer: '不该出现' } },
        ], '   ');
        expect(graph.nodes.map(node => node.id)).toEqual([PLAYER_NODE_ID, relationshipCharacterNodeId('player')]);
        expect(graph.nodes[0].name).toBe('我');
        expect(graph.edges).toHaveLength(1);
        expect(graph.edges[0]).toMatchObject({ sourceId: 'character:player', targetId: 'player', label: '自己人' });
        expect(relationshipCharacterIdFromNodeId(graph.edges[0].sourceId)).toBe('player');
        expect(relationshipCharacterIdFromNodeId(PLAYER_NODE_ID)).toBeNull();
    });

    it('没有角色时仍有玩家节点；空名字使用中文兜底', () => {
        const graph = buildRelationshipGraph([{ id: 'x', name: '   ' }], '玩家');
        expect(graph.nodes[1]).toMatchObject({ name: '未命名角色' });
        expect(buildRelationshipGraph([], '我').nodes).toEqual([{ id: PLAYER_NODE_ID, kind: 'player', name: '我' }]);
    });
});

describe('filterRelationshipGraph', () => {
    it('按角色分组筛选，玩家始终保留，已删分组归入未分组', () => {
        const graph = buildRelationshipGraph(sampleCharacters(), '我');

        const g1 = filterRelationshipGraph(graph, { groupFilter: relationshipGroupFilterValue('g1'), groups });
        expect(g1.nodes.map(node => node.id)).toEqual(['player', 'character:a', 'character:c']);
        expect(g1.edges.map(edge => edge.id)).toEqual(['character:a->player', 'player->character:a', 'player->character:c']);

        const ungrouped = filterRelationshipGraph(graph, { groupFilter: 'ungrouped', groups });
        expect(ungrouped.nodes.map(node => node.id)).toEqual(['player', 'character:d']);
        expect(ungrouped.edges).toEqual([]);

        const withDeletedGroup = buildRelationshipGraph([
            { id: 'a', name: '甲', groupId: 'deleted' },
            { id: 'b', name: '乙', groupId: 'g1' },
        ], '我');
        const dangling = filterRelationshipGraph(withDeletedGroup, { groupFilter: 'ungrouped', groups });
        expect(dangling.nodes.map(node => node.id)).toEqual(['player', 'character:a']);

        const missingGroup = filterRelationshipGraph(graph, { groupFilter: relationshipGroupFilterValue('gone'), groups });
        expect(missingGroup.nodes.map(node => node.id)).toEqual(['player']);
        expect(missingGroup.edges).toEqual([]);
    });

    it('搜索角色名会带出该角色的相邻关系；搜索关系文字会带出两端角色', () => {
        const graph = buildRelationshipGraph(sampleCharacters(), '我');

        const byName = filterRelationshipGraph(graph, { query: ' 乙 ' });
        expect(byName.nodes.map(node => node.id)).toEqual(['player', 'character:a', 'character:b', 'character:d']);
        expect(byName.edges.map(edge => edge.id)).toEqual([
            'character:a->character:b',
            'character:b->player',
            'character:b->character:a',
            'character:d->character:b',
        ]);

        const byLabel = filterRelationshipGraph(graph, { query: '老师' });
        expect(byLabel.nodes.map(node => node.id)).toEqual(['character:b', 'character:d']);
        expect(byLabel.edges.map(edge => edge.id)).toEqual(['character:d->character:b']);

        expect(filterRelationshipGraph(graph, { query: '不存在' })).toEqual({ nodes: [], edges: [] });
        expect(filterRelationshipGraph(graph, { query: '   ' }).edges).toHaveLength(7);
    });

    it('搜索不区分大小写，并与分组筛选同时生效', () => {
        const graph = buildRelationshipGraph([
            { id: 'a', name: 'Alex', groupId: 'g1', definedRelationships: { toPlayer: 'Best Friend' } },
            { id: 'b', name: 'Bella', groupId: 'g2', definedRelationships: { toPlayer: 'Rival' } },
        ], 'Me');
        const labelMatch = filterRelationshipGraph(graph, { query: 'best friend' });
        expect(labelMatch.edges.map(edge => edge.id)).toEqual(['character:a->player']);
        const nameMatch = filterRelationshipGraph(graph, { query: 'ALEX' });
        expect(nameMatch.edges.map(edge => edge.id)).toEqual(['character:a->player']);

        expect(filterRelationshipGraph(graph, { query: 'Bella', groupFilter: relationshipGroupFilterValue('g1'), groups: [{ id: 'g1' }] })).toEqual({ nodes: [], edges: [] });
        const combined = filterRelationshipGraph(graph, { query: 'best', groupFilter: relationshipGroupFilterValue('g1'), groups: [{ id: 'g1' }] });
        expect(combined.edges.map(edge => edge.id)).toEqual(['character:a->player']);
    });
});

describe('layoutRelationshipGraph', () => {
    it('玩家居中、角色围绕，坐标有限且落在画布内；重复布局结果一致', () => {
        const graph = buildRelationshipGraph(sampleCharacters(), '我');
        const layout = layoutRelationshipGraph(graph, 360, 420);
        expect(layout.width).toBe(360);
        expect(layout.height).toBe(420);
        const player = layout.nodes.find(node => node.id === PLAYER_NODE_ID)!;
        expect(player.x).toBeCloseTo(180);
        expect(player.y).toBeCloseTo(210);
        expect(player.radius).toBeGreaterThan(0);
        for (const node of layout.nodes) {
            expect(Number.isFinite(node.x)).toBe(true);
            expect(Number.isFinite(node.y)).toBe(true);
            expect(node.x - node.radius).toBeGreaterThanOrEqual(0);
            expect(node.x + node.radius).toBeLessThanOrEqual(360);
            expect(node.y - node.radius).toBeGreaterThanOrEqual(0);
            expect(node.y + node.radius).toBeLessThanOrEqual(420);
        }
        const characterPositions = layout.nodes.filter(node => node.kind === 'character').map(node => `${node.x.toFixed(2)},${node.y.toFixed(2)}`);
        expect(new Set(characterPositions).size).toBe(4);
        expect(layoutRelationshipGraph(graph, 360, 420)).toEqual(layout);
        expect(layoutRelationshipGraph(graph, 0, 0)).toMatchObject({ width: 360, height: 420 });
    });

    it('端点落在节点边缘，双向关系画成两条相反弧线，单向关系是直线', () => {
        const graph = buildRelationshipGraph(sampleCharacters(), '我');
        const layout = layoutRelationshipGraph(graph, 360, 420);
        const nodeById = new Map(layout.nodes.map(node => [node.id, node]));
        for (const edge of layout.edges) {
            const source = nodeById.get(edge.sourceId)!;
            const target = nodeById.get(edge.targetId)!;
            expect(Math.hypot(edge.sourcePoint.x - source.x, edge.sourcePoint.y - source.y)).toBeCloseTo(source.radius + 2, 5);
            expect(Math.hypot(edge.targetPoint.x - target.x, edge.targetPoint.y - target.y)).toBeCloseTo(target.radius + 2, 5);
            expect(edge.path).toMatch(/^M [-\d.]+ [-\d.]+ Q [-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+$/);
            expect(Number.isFinite(edge.labelX)).toBe(true);
            expect(Number.isFinite(edge.labelY)).toBe(true);
        }

        const pair = layout.edges.filter(edge => (edge.sourceId === 'character:a' && edge.targetId === PLAYER_NODE_ID) || (edge.sourceId === PLAYER_NODE_ID && edge.targetId === 'character:a'));
        expect(pair).toHaveLength(2);
        expect(pair.every(edge => edge.bidirectional && edge.curve > 0)).toBe(true);
        const a = nodeById.get('character:a')!;
        const player = nodeById.get(PLAYER_NODE_ID)!;
        const lineDx = player.x - a.x;
        const lineDy = player.y - a.y;
        const side = (point: { x: number; y: number }) => lineDx * (point.y - a.y) - lineDy * (point.x - a.x);
        expect(side(pair[0].controlPoint) * side(pair[1].controlPoint)).toBeLessThan(0);
        expect(pair[0].path).not.toBe(pair[1].path);

        const single = layout.edges.find(edge => edge.id === 'character:d->character:b')!;
        expect(single.bidirectional).toBe(false);
        expect(single.curve).toBe(0);
        const d = nodeById.get('character:d')!;
        const b = nodeById.get('character:b')!;
        expect(single.controlPoint.x).toBeCloseTo((d.x + b.x) / 2);
        expect(single.controlPoint.y).toBeCloseTo((d.y + b.y) / 2);
    });

    it('长关系文字在图上截断但保留完整标签', () => {
        const labe = '非常非常非常非常长的关系标签';
        const graph = buildRelationshipGraph([{ id: 'a', name: '名字很长很长的角色', definedRelationships: { toPlayer: labe } }], '我');
        const layout = layoutRelationshipGraph(graph, 360, 420);
        expect(layout.edges[0].label).toBe(labe);
        expect(layout.edges[0].displayLabel).toBe(truncateGraphText(labe, 10));
        expect(layout.edges[0].displayLabel.endsWith('…')).toBe(true);
        expect(Array.from(layout.edges[0].displayLabel)).toHaveLength(10);
        expect(layout.nodes[1].displayName.endsWith('…')).toBe(true);
        expect(Array.from(layout.nodes[1].displayName)).toHaveLength(7);
        expect(truncateGraphText('短名', 7)).toBe('短名');
        expect(truncateGraphText('abc', 0)).toBe('');
    });
});

describe('relationshipSelectionForNode', () => {
    const graph = buildRelationshipGraph(sampleCharacters(), '我');
    const selection = (characterId: string, targetId = 'player', playerView = false) => ({ characterId, targetId, playerView });

    it('点角色节点优先打开已有玩家关系，其次角色间关系，最后默认角色看玩家', () => {
        expect(relationshipSelectionForNode('character:a', graph, selection('c', 'b'))).toEqual({ characterId: 'a', targetId: 'player', playerView: false });
        expect(relationshipSelectionForNode('character:c', graph, selection('a'))).toEqual({ characterId: 'c', targetId: 'player', playerView: true });
        expect(relationshipSelectionForNode('character:d', graph, selection('a'))).toEqual({ characterId: 'd', targetId: 'b', playerView: false });

        const fresh = buildRelationshipGraph([
            { id: 'e', name: '戊' },
            { id: 'f', name: '己', definedRelationships: { characters: { e: '上级' } } },
            { id: 'g', name: '庚' },
        ], '我');
        expect(relationshipSelectionForNode('character:g', fresh, selection('f'))).toEqual({ characterId: 'g', targetId: 'player', playerView: false });
        expect(relationshipSelectionForNode('character:e', fresh, selection('f'))).toEqual({ characterId: 'f', targetId: 'e', playerView: false });
        expect(relationshipSelectionForNode('character:f', fresh, selection('e'))).toEqual({ characterId: 'f', targetId: 'e', playerView: false });
        expect(relationshipSelectionForNode('unknown', graph, selection('a'))).toBeNull();
    });

    it('点玩家节点优先当前角色的玩家关系，其次任意玩家关系，没有角色时为空', () => {
        expect(relationshipSelectionForNode(PLAYER_NODE_ID, graph, selection('a', 'player', true))).toEqual({ characterId: 'a', targetId: 'player', playerView: true });
        expect(relationshipSelectionForNode(PLAYER_NODE_ID, graph, selection('a', 'b'))).toEqual({ characterId: 'a', targetId: 'player', playerView: false });
        expect(relationshipSelectionForNode(PLAYER_NODE_ID, graph, selection('d'))).toEqual({ characterId: 'a', targetId: 'player', playerView: false });

        const noPlayerEdges = buildRelationshipGraph([{ id: 'a', name: '甲' }, { id: 'b', name: '乙' }], '我');
        expect(relationshipSelectionForNode(PLAYER_NODE_ID, noPlayerEdges, selection('b'))).toEqual({ characterId: 'b', targetId: 'player', playerView: false });
        expect(relationshipSelectionForNode(PLAYER_NODE_ID, buildRelationshipGraph([], '我'), selection('a'))).toBeNull();
        expect(sameRelationshipSelection(selection('a'), selection('a'))).toBe(true);
        expect(sameRelationshipSelection(selection('a'), selection('a', 'player', true))).toBe(false);
        expect(sameRelationshipSelection(null, selection('a'))).toBe(false);
    });
});

describe('relationship graph viewport', () => {
    it('缩放围绕锚点，比例会钳制，平移只改变偏移', () => {
        const initial = defaultRelationshipGraphViewport();
        expect(initial).toEqual({ x: 0, y: 0, scale: 1 });
        expect(clampRelationshipGraphScale(99)).toBe(RELATIONSHIP_GRAPH_MAX_SCALE);
        expect(clampRelationshipGraphScale(0.01)).toBe(RELATIONSHIP_GRAPH_MIN_SCALE);
        expect(clampRelationshipGraphScale(Number.NaN)).toBe(1);

        const anchor = { x: 100, y: 100 };
        const zoomed = zoomRelationshipGraph({ x: 10, y: 20, scale: 1 }, 2, anchor);
        expect(zoomed).toEqual({ x: -80, y: -60, scale: 2 });
        const worldX = (anchor.x - 10) / 1;
        const worldY = (anchor.y - 20) / 1;
        expect(worldX * zoomed.scale + zoomed.x).toBeCloseTo(anchor.x);
        expect(worldY * zoomed.scale + zoomed.y).toBeCloseTo(anchor.y);

        const clamped = zoomRelationshipGraph({ x: 5, y: 6, scale: RELATIONSHIP_GRAPH_MAX_SCALE }, 2, anchor);
        expect(clamped).toEqual({ x: 5, y: 6, scale: RELATIONSHIP_GRAPH_MAX_SCALE });
        expect(zoomRelationshipGraph(initial, Number.NaN, anchor)).toEqual(initial);
        expect(panRelationshipGraph(zoomed, 30, -12)).toEqual({ x: -50, y: -72, scale: 2 });
        expect(panRelationshipGraph(initial, Number.NaN, 5)).toEqual({ x: 0, y: 5, scale: 1 });
    });
});
