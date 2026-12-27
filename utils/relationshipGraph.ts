import type { CharacterGroup, CharacterProfile } from '../types';
import { relationLabel } from './definedRelationships';

/** 人物关系图的纯数据/布局/视口工具。关系本身始终读写 CharacterProfile.definedRelationships。 */

export const PLAYER_NODE_ID = 'player';
const CHARACTER_NODE_PREFIX = 'character:';

export const RELATIONSHIP_GROUP_ALL = 'all';
export const RELATIONSHIP_GROUP_UNGROUPED = 'ungrouped';
const RELATIONSHIP_GROUP_PREFIX = 'group:';

export const RELATIONSHIP_GRAPH_MIN_SCALE = 0.5;
export const RELATIONSHIP_GRAPH_MAX_SCALE = 2.5;
export const RELATIONSHIP_GRAPH_ZOOM_STEP = 1.25;
export const DEFAULT_RELATIONSHIP_GRAPH_SIZE = { width: 360, height: 420 };

export type RelationshipDirection = 'character-to-player' | 'player-to-character' | 'character-to-character';
export type RelationshipViewMode = 'list' | 'graph';

export interface RelationshipSelection {
    /** 视角所属角色（与现有列表编辑器的 characterId 一致）。 */
    characterId: string;
    /** 关系对象：player 或另一个角色 id。 */
    targetId: string;
    /** true = 玩家看角色（fromPlayer）；false = 角色看玩家（toPlayer）或角色之间。 */
    playerView: boolean;
}

export interface RelationshipGraphCharacter {
    id: string;
    name: string;
    groupId?: string;
    definedRelationships?: CharacterProfile['definedRelationships'];
}

export interface RelationshipGraphNode {
    id: string;
    kind: 'player' | 'character';
    characterId?: string;
    name: string;
    groupId?: string;
}

export interface RelationshipGraphEdge {
    id: string;
    sourceId: string;
    targetId: string;
    label: string;
    direction: RelationshipDirection;
    selection: RelationshipSelection;
}

export interface RelationshipGraphData {
    nodes: RelationshipGraphNode[];
    edges: RelationshipGraphEdge[];
}

export interface RelationshipGraphPoint {
    x: number;
    y: number;
}

export interface RelationshipGraphViewport {
    x: number;
    y: number;
    scale: number;
}

export interface RelationshipGraphLayoutNode extends RelationshipGraphNode {
    x: number;
    y: number;
    radius: number;
    displayName: string;
}

export interface RelationshipGraphLayoutEdge extends RelationshipGraphEdge {
    path: string;
    curve: number;
    bidirectional: boolean;
    sourcePoint: RelationshipGraphPoint;
    targetPoint: RelationshipGraphPoint;
    controlPoint: RelationshipGraphPoint;
    labelX: number;
    labelY: number;
    displayLabel: string;
}

export interface RelationshipGraphLayout {
    width: number;
    height: number;
    nodes: RelationshipGraphLayoutNode[];
    edges: RelationshipGraphLayoutEdge[];
}

export interface RelationshipGraphFilterOptions {
    query?: string;
    /** all / ungrouped / group:<id>；默认 all。 */
    groupFilter?: string;
    groups?: readonly Pick<CharacterGroup, 'id'>[];
}

export function relationshipCharacterNodeId(characterId: string): string {
    return `${CHARACTER_NODE_PREFIX}${characterId}`;
}

export function relationshipCharacterIdFromNodeId(nodeId: string): string | null {
    return nodeId.startsWith(CHARACTER_NODE_PREFIX) ? nodeId.slice(CHARACTER_NODE_PREFIX.length) : null;
}

export function relationshipGroupFilterValue(groupId: string): string {
    return `${RELATIONSHIP_GROUP_PREFIX}${groupId}`;
}

export function sameRelationshipSelection(a: RelationshipSelection | null | undefined, b: RelationshipSelection | null | undefined): boolean {
    return !!a && !!b && a.characterId === b.characterId && a.targetId === b.targetId && a.playerView === b.playerView;
}

export function truncateGraphText(value: string, maxLength: number): string {
    const chars = Array.from(value.trim());
    if (maxLength <= 0) return '';
    return chars.length <= maxLength ? chars.join('') : `${chars.slice(0, maxLength - 1).join('')}…`;
}

/**
 * 从 definedRelationships 读取有向关系，不写入、不新建存储。
 * toPlayer = 角色→玩家；fromPlayer = 玩家→角色；characters[target] = 角色→角色。
 * 空标签、自环和指向已不存在角色的旧设定不会成为边。
 */
export function buildRelationshipGraph(characters: readonly RelationshipGraphCharacter[], playerName: string): RelationshipGraphData {
    const nodes: RelationshipGraphNode[] = [{ id: PLAYER_NODE_ID, kind: 'player', name: playerName.trim() || '我' }];
    const characterNodes: RelationshipGraphNode[] = [];
    const seen = new Set<string>();

    for (const character of characters) {
        if (!character || !character.id || seen.has(character.id)) continue;
        seen.add(character.id);
        const node: RelationshipGraphNode = {
            id: relationshipCharacterNodeId(character.id),
            kind: 'character',
            characterId: character.id,
            name: character.name?.trim() || '未命名角色',
            groupId: character.groupId || undefined,
        };
        characterNodes.push(node);
        nodes.push(node);
    }

    const characterIds = new Set(characterNodes.map(node => node.characterId!));
    const edges: RelationshipGraphEdge[] = [];
    const edgeIds = new Set<string>();
    const processed = new Set<string>();
    const pushEdge = (edge: Omit<RelationshipGraphEdge, 'id'>) => {
        const id = `${edge.sourceId}->${edge.targetId}`;
        if (edgeIds.has(id)) return;
        edgeIds.add(id);
        edges.push({ ...edge, id });
    };

    for (const character of characters) {
        if (!character || !seen.has(character.id) || processed.has(character.id)) continue;
        processed.add(character.id);
        const relationships = character.definedRelationships;
        const characterNodeId = relationshipCharacterNodeId(character.id);
        const toPlayer = relationLabel(relationships?.toPlayer);
        if (toPlayer) {
            pushEdge({
                sourceId: characterNodeId,
                targetId: PLAYER_NODE_ID,
                label: toPlayer,
                direction: 'character-to-player',
                selection: { characterId: character.id, targetId: PLAYER_NODE_ID, playerView: false },
            });
        }
        const fromPlayer = relationLabel(relationships?.fromPlayer);
        if (fromPlayer) {
            pushEdge({
                sourceId: PLAYER_NODE_ID,
                targetId: characterNodeId,
                label: fromPlayer,
                direction: 'player-to-character',
                selection: { characterId: character.id, targetId: PLAYER_NODE_ID, playerView: true },
            });
        }
        for (const [targetId, rawLabel] of Object.entries(relationships?.characters ?? {})) {
            const label = relationLabel(rawLabel);
            if (!label || targetId === character.id || !characterIds.has(targetId)) continue;
            pushEdge({
                sourceId: characterNodeId,
                targetId: relationshipCharacterNodeId(targetId),
                label,
                direction: 'character-to-character',
                selection: { characterId: character.id, targetId, playerView: false },
            });
        }
    }

    return { nodes, edges };
}

/** 先按角色分组筛选，再按名字/关系文字搜索；搜索名字会带出其相邻关系，搜索关系文字会带出两端角色。 */
export function filterRelationshipGraph(graph: RelationshipGraphData, options: RelationshipGraphFilterOptions = {}): RelationshipGraphData {
    const { query = '', groupFilter = RELATIONSHIP_GROUP_ALL, groups = [] } = options;
    const knownGroupIds = new Set(groups.map(group => group.id));
    const selectedGroupId = groupFilter.startsWith(RELATIONSHIP_GROUP_PREFIX) ? groupFilter.slice(RELATIONSHIP_GROUP_PREFIX.length) : null;

    const nodes = graph.nodes.filter(node => {
        if (node.kind === 'player') return true;
        if (groupFilter === RELATIONSHIP_GROUP_ALL) return true;
        if (groupFilter === RELATIONSHIP_GROUP_UNGROUPED) return !node.groupId || !knownGroupIds.has(node.groupId);
        return selectedGroupId !== null && node.groupId === selectedGroupId;
    });
    const poolIds = new Set(nodes.map(node => node.id));
    const poolEdges = graph.edges.filter(edge => poolIds.has(edge.sourceId) && poolIds.has(edge.targetId));
    const needle = query.trim().toLowerCase();
    if (!needle) return { nodes, edges: poolEdges };

    const nameMatches = new Set(nodes.filter(node => node.name.toLowerCase().includes(needle)).map(node => node.id));
    const labelMatches = new Set(poolEdges.filter(edge => edge.label.toLowerCase().includes(needle)).map(edge => edge.id));
    if (nameMatches.size === 0 && labelMatches.size === 0) return { nodes: [], edges: [] };

    const keptNodes = new Set(nameMatches);
    const keptEdges = new Set<string>();
    for (const edge of poolEdges) {
        const touchesNameMatch = nameMatches.has(edge.sourceId) || nameMatches.has(edge.targetId);
        if (labelMatches.has(edge.id) || touchesNameMatch) {
            keptEdges.add(edge.id);
            keptNodes.add(edge.sourceId);
            keptNodes.add(edge.targetId);
        }
    }
    return {
        nodes: nodes.filter(node => keptNodes.has(node.id)),
        edges: poolEdges.filter(edge => keptEdges.has(edge.id)),
    };
}

function clampNumber(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function formatCoordinate(value: number): number {
    return Number(value.toFixed(2));
}

function pairKey(firstId: string, secondId: string): string {
    return firstId < secondId ? `${firstId}\u0000${secondId}` : `${secondId}\u0000${firstId}`;
}

/** 玩家居中、角色围成一圈；两个方向都存在的一对关系画成两条相反的弧线。 */
export function layoutRelationshipGraph(graph: RelationshipGraphData, width: number, height: number): RelationshipGraphLayout {
    const safeWidth = Math.max(240, Number.isFinite(width) && width > 0 ? width : DEFAULT_RELATIONSHIP_GRAPH_SIZE.width);
    const safeHeight = Math.max(260, Number.isFinite(height) && height > 0 ? height : DEFAULT_RELATIONSHIP_GRAPH_SIZE.height);
    const center = { x: safeWidth / 2, y: safeHeight / 2 };
    const characterNodes = graph.nodes.filter(node => node.kind === 'character');
    const count = characterNodes.length;
    const maxRing = Math.max(40, Math.min(safeWidth / 2 - 44, safeHeight / 2 - 24));
    const spacing = count > 1 ? (2 * Math.PI * maxRing) / count : maxRing;
    const characterRadius = clampNumber(Math.min(24, safeWidth / 14, spacing * 0.34), 10, 24);
    const playerRadius = count > 0 ? Math.min(28, characterRadius + 2) : 26;
    const ringRadius = Math.max(0, Math.min(safeWidth / 2 - 44, safeHeight / 2 - characterRadius - 24));

    const characterIndex = new Map(characterNodes.map((node, index) => [node.id, index]));
    const nodes: RelationshipGraphLayoutNode[] = graph.nodes.map(node => {
        if (node.kind === 'player') {
            return { ...node, x: center.x, y: center.y, radius: playerRadius, displayName: truncateGraphText(node.name, 7) };
        }
        const index = characterIndex.get(node.id) ?? 0;
        const angle = -Math.PI / 2 + (index * 2 * Math.PI) / Math.max(count, 1);
        return {
            ...node,
            x: center.x + Math.cos(angle) * ringRadius,
            y: center.y + Math.sin(angle) * ringRadius,
            radius: characterRadius,
            displayName: truncateGraphText(node.name, 7),
        };
    });
    const nodeById = new Map(nodes.map(node => [node.id, node]));

    const pairCounts = new Map<string, number>();
    for (const edge of graph.edges) {
        if (!nodeById.has(edge.sourceId) || !nodeById.has(edge.targetId) || edge.sourceId === edge.targetId) continue;
        const key = pairKey(edge.sourceId, edge.targetId);
        pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
    }

    const edges: RelationshipGraphLayoutEdge[] = [];
    for (const edge of graph.edges) {
        const source = nodeById.get(edge.sourceId);
        const target = nodeById.get(edge.targetId);
        if (!source || !target || source.id === target.id) continue;
        const dx = target.x - source.x;
        const dy = target.y - source.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 0.001) continue;
        const bidirectional = (pairCounts.get(pairKey(source.id, target.id)) ?? 0) > 1;
        const curve = bidirectional ? clampNumber(distance * 0.22, 18, 40) : 0;
        const middle = { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 };
        const normal = { x: -dy / distance, y: dx / distance };
        const controlPoint = { x: middle.x + normal.x * curve, y: middle.y + normal.y * curve };

        const leaveVector = { x: controlPoint.x - source.x, y: controlPoint.y - source.y };
        const leaveLength = Math.hypot(leaveVector.x, leaveVector.y) || 1;
        const sourcePoint = {
            x: source.x + (leaveVector.x / leaveLength) * (source.radius + 2),
            y: source.y + (leaveVector.y / leaveLength) * (source.radius + 2),
        };
        const arriveVector = { x: target.x - controlPoint.x, y: target.y - controlPoint.y };
        const arriveLength = Math.hypot(arriveVector.x, arriveVector.y) || 1;
        const targetPoint = {
            x: target.x - (arriveVector.x / arriveLength) * (target.radius + 2),
            y: target.y - (arriveVector.y / arriveLength) * (target.radius + 2),
        };
        const labelX = 0.25 * sourcePoint.x + 0.5 * controlPoint.x + 0.25 * targetPoint.x;
        const labelY = 0.25 * sourcePoint.y + 0.5 * controlPoint.y + 0.25 * targetPoint.y;

        edges.push({
            ...edge,
            path: `M ${formatCoordinate(sourcePoint.x)} ${formatCoordinate(sourcePoint.y)} Q ${formatCoordinate(controlPoint.x)} ${formatCoordinate(controlPoint.y)} ${formatCoordinate(targetPoint.x)} ${formatCoordinate(targetPoint.y)}`,
            curve,
            bidirectional,
            sourcePoint,
            targetPoint,
            controlPoint,
            labelX,
            labelY,
            displayLabel: truncateGraphText(edge.label, 10),
        });
    }

    return { width: safeWidth, height: safeHeight, nodes, edges };
}

/**
 * 点节点时给出要放进编辑器的关系：
 * 角色节点优先该角色看玩家 / 玩家看角色，其次已有角色间关系，最后默认角色→玩家；
 * 玩家节点优先当前角色的玩家关系，其次任意已有玩家关系，最后默认第一个角色→玩家。
 */
export function relationshipSelectionForNode(
    nodeId: string,
    graph: RelationshipGraphData,
    current: RelationshipSelection,
): RelationshipSelection | null {
    if (nodeId === PLAYER_NODE_ID) {
        const characterNodes = graph.nodes.filter(node => node.kind === 'character' && node.characterId);
        if (characterNodes.length === 0) return null;
        const currentId = characterNodes.some(node => node.characterId === current.characterId) ? current.characterId : characterNodes[0].characterId!;
        const currentPlayerEdges = graph.edges.filter(edge => edge.selection.characterId === currentId && edge.selection.targetId === PLAYER_NODE_ID);
        const preferred = currentPlayerEdges.find(edge => edge.selection.playerView === current.playerView) ?? currentPlayerEdges[0];
        if (preferred) return preferred.selection;
        const anyPlayerEdge = graph.edges.find(edge => edge.selection.targetId === PLAYER_NODE_ID);
        if (anyPlayerEdge) return anyPlayerEdge.selection;
        return { characterId: currentId, targetId: PLAYER_NODE_ID, playerView: false };
    }

    const characterId = relationshipCharacterIdFromNodeId(nodeId);
    if (!characterId || !graph.nodes.some(node => node.kind === 'character' && node.characterId === characterId)) return null;
    const toPlayer = graph.edges.find(edge => edge.direction === 'character-to-player' && edge.selection.characterId === characterId);
    if (toPlayer) return toPlayer.selection;
    const fromPlayer = graph.edges.find(edge => edge.direction === 'player-to-character' && edge.selection.characterId === characterId);
    if (fromPlayer) return fromPlayer.selection;
    const outgoing = graph.edges.find(edge => edge.direction === 'character-to-character' && edge.selection.characterId === characterId);
    if (outgoing) return outgoing.selection;
    const incoming = graph.edges.find(edge => edge.direction === 'character-to-character' && edge.selection.targetId === characterId);
    if (incoming) return incoming.selection;
    return { characterId, targetId: PLAYER_NODE_ID, playerView: false };
}

export function defaultRelationshipGraphViewport(): RelationshipGraphViewport {
    return { x: 0, y: 0, scale: 1 };
}

export function clampRelationshipGraphScale(scale: number): number {
    return clampNumber(Number.isFinite(scale) ? scale : 1, RELATIONSHIP_GRAPH_MIN_SCALE, RELATIONSHIP_GRAPH_MAX_SCALE);
}

/** 围绕 anchor（SVG 坐标）缩放，anchor 下的图形点保持不动。 */
export function zoomRelationshipGraph(viewport: RelationshipGraphViewport, factor: number, anchor: RelationshipGraphPoint = { x: 0, y: 0 }): RelationshipGraphViewport {
    const multiplier = Number.isFinite(factor) && factor > 0 ? factor : 1;
    const scale = clampRelationshipGraphScale(viewport.scale * multiplier);
    if (scale === viewport.scale) return { ...viewport };
    const ratio = scale / viewport.scale;
    return {
        scale,
        x: anchor.x - (anchor.x - viewport.x) * ratio,
        y: anchor.y - (anchor.y - viewport.y) * ratio,
    };
}

export function panRelationshipGraph(viewport: RelationshipGraphViewport, dx: number, dy: number): RelationshipGraphViewport {
    const moveX = Number.isFinite(dx) ? dx : 0;
    const moveY = Number.isFinite(dy) ? dy : 0;
    return { ...viewport, x: viewport.x + moveX, y: viewport.y + moveY };
}
