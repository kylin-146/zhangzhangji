export interface HousingProperty {
    id: string;
    city: string;
    name: string;
    area: string;
    description: string;
    priceCents: number;
    custom?: boolean;
    createdAt?: number;
}

export const PROPERTY_CATALOG: readonly HousingProperty[] = [
    { id: 'city-riverside-studio', city: '本市', name: '河畔单身公寓', area: '河畔路', description: '靠窗的小客厅适合摆一张书桌，傍晚能看到河面。', priceCents: 80_000 },
    { id: 'city-garden-flat', city: '本市', name: '花园两居室', area: '花园街', description: '两间卧室面向小花园，厨房旁边留着一块餐桌的位置。', priceCents: 150_000 },
    { id: 'city-old-town-house', city: '本市', name: '旧城小院', area: '旧城巷', description: '院里有棵树，房间不大，但可以慢慢收拾成自己的家。', priceCents: 230_000 },
];
