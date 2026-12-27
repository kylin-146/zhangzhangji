import { DB } from './db';

export type GameHallMode = 'turtle' | 'undercover' | 'murder' | 'text';

export interface TurtleQuickQuestion { question: string; answer: string }
export interface TurtleAnswer { id: string; question: string; answer: string; hint?: string }
export interface TurtleSession {
    id: string;
    title: string;
    surface: string;
    truth: string;
    quickQuestions: TurtleQuickQuestion[];
    answers: TurtleAnswer[];
    revealed: boolean;
    usedFallback?: boolean;
    createdAt: number;
}

export interface UndercoverWordPair {
    civilian: string;
    undercover: string;
    civilianClues: string[];
    undercoverClues: string[];
}

export interface UndercoverPlayer {
    id: string;
    name: string;
    isUser: boolean;
    characterId?: string;
    alive: boolean;
}

export interface UndercoverRound {
    round: number;
    descriptions: Record<string, string>;
    votes: Record<string, string>;
    eliminatedId?: string;
    eliminatedName?: string;
    eliminatedRole?: 'civilian' | 'undercover';
    result?: 'civilians' | 'undercover' | 'user-out';
}

export interface UndercoverSession {
    id: string;
    phase: 'describe' | 'vote' | 'ended';
    round: number;
    wordPair: UndercoverWordPair;
    undercoverId: string;
    players: UndercoverPlayer[];
    roundDescriptions: Record<string, string>;
    history: UndercoverRound[];
    result?: 'civilians' | 'undercover' | 'user-out';
    usedFallback?: boolean;
    createdAt: number;
}

export interface MurderSuspect {
    id: string;
    name: string;
    identity: string;
    bio: string;
    alibi: string;
    lastSeen: string;
    suspicion: string;
    secret: string;
}

export interface MurderClue { id: string; title: string; text: string }
export interface MurderQuestionRecord { id: string; question: string; answer: string }
export interface MurderSession {
    id: string;
    theme: string;
    title: string;
    background: string;
    victim: string;
    suspects: MurderSuspect[];
    clues: MurderClue[];
    murdererId: string;
    truth: string;
    revealedClues: number;
    phase: 'investigate' | 'ended';
    questionLog: Record<string, MurderQuestionRecord[]>;
    accusedId?: string;
    correct?: boolean;
    usedFallback?: boolean;
    createdAt: number;
}

export interface TextAdventureTurn { role: 'narrator' | 'player'; content: string }
export interface TextAdventureSession {
    id: string;
    title: string;
    theme: string;
    turns: TextAdventureTurn[];
    choices: string[];
    status: 'playing' | 'ended';
    fallback?: boolean;
    nodeId?: string;
    usedFallback?: boolean;
    createdAt: number;
}

export interface GameHallSessions {
    turtle?: TurtleSession;
    undercover?: UndercoverSession;
    murder?: MurderSession;
    text?: TextAdventureSession;
}

export interface GameHallState {
    version: 1;
    sessions: GameHallSessions;
    updatedAt: number;
}

export const GAME_HALL_STATE_KEY = 'game_hall_state_v1';

export const createGameHallId = (prefix: string) =>
    `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const emptyGameHallState = (): GameHallState => ({ version: 1, sessions: {}, updatedAt: Date.now() });

export const TURTLE_FALLBACKS: Omit<TurtleSession, 'id' | 'answers' | 'revealed' | 'createdAt' | 'usedFallback'>[] = [
    {
        title: '酒吧里的那杯水',
        surface: '一个男人走进酒吧，向酒保要了一杯水。酒保却突然掏出一把枪指着他。男人愣了一下，说了声“谢谢”，然后离开了。为什么？',
        truth: '男人一直在打嗝，想喝水把嗝压下去。酒保看出他在打嗝，就故意拿枪吓了他一跳。打嗝被吓停后，男人道谢离开。',
        quickQuestions: [
            { question: '男人是来喝酒的吗？', answer: '否' },
            { question: '酒保真的想伤害他吗？', answer: '否' },
            { question: '男人身体不舒服吗？', answer: '是' },
            { question: '这件事和打嗝有关吗？', answer: '是' },
        ],
    },
    {
        title: '二十楼的按钮',
        surface: '一个男人住在二十楼。每天下班回家，他只坐电梯到十楼，然后走楼梯上楼；只有下雨天，他会直接坐电梯到二十楼。为什么？',
        truth: '男人个子很矮，站在电梯里只够得到十楼的按钮。下雨天他手里拿着伞，可以用伞尖按到二十楼的按钮。',
        quickQuestions: [
            { question: '他是在锻炼身体吗？', answer: '否' },
            { question: '电梯坏了吗？', answer: '否' },
            { question: '他够不到二十楼的按钮吗？', answer: '是' },
            { question: '这件事和下雨有关吗？', answer: '是' },
        ],
    },
];

export function createFallbackTurtleSession(pick = Math.floor(Math.random() * TURTLE_FALLBACKS.length)): TurtleSession {
    const puzzle = TURTLE_FALLBACKS[pick % TURTLE_FALLBACKS.length];
    return {
        id: createGameHallId('turtle'),
        title: puzzle.title,
        surface: puzzle.surface,
        truth: puzzle.truth,
        quickQuestions: puzzle.quickQuestions,
        answers: [],
        revealed: false,
        usedFallback: true,
        createdAt: Date.now(),
    };
}

export const UNDERCOVER_FALLBACK_PAIRS: UndercoverWordPair[] = [
    {
        civilian: '豆浆', undercover: '牛奶',
        civilianClues: ['早餐摊上很常见', '热着喝时表面会结一层薄皮', '常和油条一起出现'],
        undercoverClues: ['早餐时也会出现', '可以加热后喝', '常装在小盒子里卖'],
    },
    {
        civilian: '可乐', undercover: '雪碧',
        civilianClues: ['深色的汽水', '冰镇后很受欢迎', '常和炸鸡一起出现'],
        undercoverClues: ['透明的汽水', '冰镇后也很受欢迎', '配烧烤时常有人点'],
    },
    {
        civilian: '雨伞', undercover: '雨衣',
        civilianClues: ['雨天出门常带', '可以撑开', '地铁口常有卖'],
        undercoverClues: ['雨天会穿在身上', '颜色很多', '骑车的人常用'],
    },
    {
        civilian: '面条', undercover: '米粉',
        civilianClues: ['热汤里常见的主食', '可以加很多浇头', '北方人常吃'],
        undercoverClues: ['热汤里也常见', '口感更滑', '南方人常吃'],
    },
    {
        civilian: '沙发', undercover: '床',
        civilianClues: ['客厅里常见', '可以坐也可以躺', '有软软的靠背'],
        undercoverClues: ['卧室里常见', '晚上会用到', '有被子和枕头'],
    },
];

export const MURDER_FALLBACK_CASE: Omit<MurderSession, 'id' | 'createdAt' | 'phase' | 'revealedClues' | 'questionLog' | 'usedFallback'> = {
    theme: '民国',
    title: '雨夜书房',
    background: '民国十七年，梅雨连绵。景行书局老板周景行被发现死在自家书房，房门从里面锁着，铜钥匙还挂在他腰间。窗外是湿漉漉的天井，书桌上留着一盏凉透的参茶。',
    victim: '周景行，四十五岁，景行书局老板。三天前刚签下一份足以让对手破产的印书合同，也刚刚换掉了自己的书房门锁。',
    suspects: [
        {
            id: 'shen-lan', name: '沈岚', identity: '周景行的续弦妻子',
            bio: '出身书香门第，嫁进周家后一直掌管账本，平时话不多。',
            alibi: '她说自己在偏厅抄经，直到听见书房传来杯子碎裂声。',
            lastSeen: '晚上九点，她给丈夫送过一盏参茶。',
            suspicion: '夫妻近来因为一笔匿名汇款争吵。',
            secret: '她悄悄变卖嫁妆替弟弟还了赌债，和一个叫阿成的同乡有过几次秘密见面。',
        },
        {
            id: 'chen-bo', name: '陈伯', identity: '周家老管家',
            bio: '在周家做了二十年，熟悉每一把钥匙和每一扇门。',
            alibi: '他说自己在后院检查门闩，雨声太大，没听见书房里的动静。',
            lastSeen: '八点半，他给书房添过一次灯油。',
            suspicion: '有人看见他下午在当铺门口徘徊。',
            secret: '他三年前确实欠过当铺一笔钱，但上个月已经还清，当票一直留着做纪念。',
        },
        {
            id: 'lin-wan', name: '林晚', identity: '景行书局的新编辑',
            bio: '半年前入职，负责新合同的书稿校对，平时很少和人来往。',
            alibi: '她说自己九点就回了住处，房东太太可以作证。',
            lastSeen: '约九点时，她把校样送到书房门口。',
            suspicion: '新合同里有一条对她极不利的条款。',
            secret: '她发现周景行把她写了三年的书稿署上自己的名字准备出版，已经准备了另一家书局的聘书。',
        },
    ],
    clues: [
        { id: 'clue-1', title: '钥匙串', text: '门锁没有撬痕。周景行腰间的钥匙串上，原本挂着两把书房钥匙，现在只剩一把，齿痕是旧的。' },
        { id: 'clue-2', title: '铜镇纸', text: '书桌角的铜镇纸有擦痕，底部沾着暗红色的血迹。书桌上的参茶已经凉透。' },
        { id: 'clue-3', title: '校样与袖扣', text: '灯油罐旁有一张撕成两半的校样纸，拼起来能看见林晚的笔名；纸边压着一枚刻着“林”字的袖扣。' },
        { id: 'clue-4', title: '新配的钥匙', text: '林晚包里有一把新配的铜钥匙，齿痕和书房锁芯里的旧痕并不完全一样；她手腕上的袖扣少了一枚。' },
    ],
    murdererId: 'lin-wan',
    truth: '林晚发现周景行剽窃了她三年来的书稿，还要在新合同里彻底买断她。当晚她带着校样到书房对质，争执中用铜镇纸击中周景行的后脑。她事先偷配了书房钥匙，离开后从外面锁门，把备用钥匙带走；旧钥匙仍留在死者腰间，所以看起来像一间从里面锁死的房间。沈岚的参茶和匿名汇款只是婚姻里的另一条线，与本案无关。',
};

export function createFallbackMurderSession(): MurderSession {
    const seed = MURDER_FALLBACK_CASE;
    return {
        ...seed,
        id: createGameHallId('murder'),
        phase: 'investigate',
        revealedClues: 0,
        questionLog: {},
        usedFallback: true,
        createdAt: Date.now(),
    };
}

export interface TextAdventureNode {
    text: string;
    choices: { label: string; next: string }[];
    ending?: boolean;
}

export interface LocalTextAdventure {
    title: string;
    theme: string;
    nodes: Record<string, TextAdventureNode>;
}

export const TEXT_ADVENTURE_FALLBACK: LocalTextAdventure = {
    title: '雾港来信',
    theme: '悬疑',
    nodes: {
        start: {
            text: '雨下了一整晚。你在旧书摊的角落里翻到一本没有署名的旧书，书页之间夹着一封泛黄的信，信封上写着“雾港，九号灯塔”。摊主低头找零钱，没有注意你。',
            choices: [
                { label: '打开信封', next: 'letter' },
                { label: '问摊主这本书的来历', next: 'seller' },
                { label: '把书放回原处，离开', next: 'leave' },
            ],
        },
        letter: {
            text: '信里只有一句话：“如果你看到这封信，说明雾已经散了，请替我去九号灯塔看一眼。”纸角有一枚发黑的圆印，像是灯塔的徽记。',
            choices: [
                { label: '去雾港码头', next: 'dock' },
                { label: '拿着信去找摊主', next: 'seller' },
                { label: '把信收好，先回家', next: 'leave' },
            ],
        },
        seller: {
            text: '摊主的脸色变了。他说这本书是一个穿灰雨衣的人寄卖的，寄卖的人只留下一句话：写给下一个在雨夜翻开它的人。',
            choices: [
                { label: '问灰雨衣的人去了哪', next: 'seller' },
                { label: '沿着码头去找灯塔', next: 'dock' },
                { label: '把书带走', next: 'letter' },
            ],
        },
        dock: {
            text: '雾港的码头只剩一艘等潮水的旧船。船夫听见“九号灯塔”，把烟斗在船舷上磕了磕：“那地方十年前就没人守了。你要去，天亮前得上船。”',
            choices: [
                { label: '上船', next: 'lighthouse' },
                { label: '留在码头等天亮', next: 'dawn' },
            ],
        },
        lighthouse: {
            text: '九号灯塔的门虚掩着。楼梯盘旋向上，顶层传来钟表走动的声音。墙上的旧照片里，一个穿灰雨衣的人站在灯塔前，旁边写着日期——正是十年前。',
            choices: [
                { label: '登上顶层', next: 'top' },
                { label: '检查墙上的照片', next: 'photo' },
            ],
        },
        top: {
            text: '顶层没有人，只有一台还在走的老钟。钟后面压着第二封信，收信人一栏写着你的名字。信纸上的墨迹还没有完全干。',
            choices: [
                { label: '拆开第二封信', next: 'ending' },
                { label: '转身下楼', next: 'dawn' },
            ],
            ending: true,
        },
        photo: {
            text: '照片背面写着：“雾散时，我会回来。”落款是一个你熟悉的名字——你却想不起在哪里见过。楼下传来船桨划水的声音。',
            choices: [
                { label: '追到楼下', next: 'dawn' },
                { label: '继续上楼', next: 'top' },
            ],
        },
        leave: {
            text: '你把书放回去，雨声渐渐小了。第二天，旧书摊没有出摊，那本书也不见了。只有你口袋里多了一张写着“雾港，九号灯塔”的纸条。',
            choices: [],
            ending: true,
        },
        dawn: {
            text: '天边泛白时，雾港的钟响了一声。你回到岸上，口袋里的信纸却变成了一张空白纸。远处，九号灯塔的灯亮了一下，又熄灭。故事暂时到这里。',
            choices: [{ label: '重新开始', next: 'start' }],
            ending: true,
        },
        ending: {
            text: '第二封信里只有一行字：“谢谢你替我看了一眼。”你抬头时，灯塔的灯正好亮起。海面上没有船，但码头方向传来一声很轻的汽笛。故事结束。',
            choices: [{ label: '重新开始', next: 'start' }],
            ending: true,
        },
    },
};

export function createLocalTextSession(): TextAdventureSession {
    const node = TEXT_ADVENTURE_FALLBACK.nodes.start;
    return {
        id: createGameHallId('text'),
        title: TEXT_ADVENTURE_FALLBACK.title,
        theme: TEXT_ADVENTURE_FALLBACK.theme,
        turns: [{ role: 'narrator', content: node.text }],
        choices: node.choices.map(choice => choice.label),
        status: 'playing',
        fallback: true,
        nodeId: 'start',
        usedFallback: true,
        createdAt: Date.now(),
    };
}

export const TEXT_ADVENTURE_THEMES = ['悬疑', '奇幻', '科幻', '日常', '校园'];

export function normalizeTextChoices(value: unknown): string[] {
    return Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map(item => item.trim().slice(0, 60)).slice(0, 4)
        : [];
}

export async function loadGameHallState(): Promise<GameHallState> {
    const stored = await DB.getAsset(GAME_HALL_STATE_KEY);
    if (!stored) return emptyGameHallState();
    try {
        const parsed = JSON.parse(stored) as Partial<GameHallState>;
        if (!parsed || typeof parsed !== 'object' || !parsed.sessions || typeof parsed.sessions !== 'object') return emptyGameHallState();
        return { version: 1, sessions: parsed.sessions, updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now() };
    } catch {
        return emptyGameHallState();
    }
}

export async function saveGameHallState(state: GameHallState): Promise<void> {
    await DB.saveAsset(GAME_HALL_STATE_KEY, JSON.stringify(state));
}
