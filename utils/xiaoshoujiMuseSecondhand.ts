import type { SecondhandCategory } from './xiaoshoujiSecondhandCategories';

export type MuseSecondhandSeedItem = {
    slug: string;
    title: string;
    description: string;
    priceYuan: string;
    category: SecondhandCategory;
    imageFile: string;
};

export const MUSE_SECONDHAND_SEED_KEY = 'xiaoshouji_secondhand_muse_seed_v1';

export const museSecondhandImageUrl = (imageFile: string) => `${import.meta.env.BASE_URL || '/'}secondhand-muse/${imageFile}`;

/**
 * Muse 生成后预置的一批二手闲置。只初始化一次；商品图片随包放在 public/secondhand-muse。
 * 图片和商品一一对应，标题/成色/售价按各自图片编写。
 */
export const MUSE_SECONDHAND_CATALOG: readonly MuseSecondhandSeedItem[] = [
    { slug: 'rangefinder-camera', title: '复古旁轴相机', category: 'camera', priceYuan: '1880', imageFile: '01-rangefinder-camera.webp',
        description: '自用九成新，快门和测光正常，镜片无霉无划痕。带皮套、背带和镜头盖，换全画幅故出，可小刀。' },
    { slug: 'cream-instant-camera', title: '奶油白拍立得相机', category: 'camera', priceYuan: '520', imageFile: '02-cream-instant-camera.webp',
        description: '只用过几次，功能正常，成色很新。送两盒相纸和一个收纳包，适合旅行记录。' },
    { slug: 'black-compact-camera', title: '黑色卡片数码相机', category: 'camera', priceYuan: '680', imageFile: '03-black-compact-camera.webp',
        description: '九成新，屏幕贴膜，电池健康，带充电器和腕带。旅游随身拍很轻便。' },
    { slug: 'pocket-gimbal-camera', title: '口袋云台相机', category: 'camera', priceYuan: '1450', imageFile: '04-pocket-gimbal-camera.webp',
        description: '买来想拍 Vlog，结果一直吃灰。云台、镜头和屏幕都正常，带收纳盒和充电线。' },
    { slug: 'cream-mushroom-lamp', title: '奶油蘑菇台灯', category: 'lamp', priceYuan: '168', imageFile: '05-cream-mushroom-lamp.webp',
        description: '床头氛围灯，三档暖光可调，灯罩无磕碰。放在卧室或书桌都好看。' },
    { slug: 'pleated-floor-lamp', title: '百褶落地灯', category: 'lamp', priceYuan: '298', imageFile: '06-pleated-floor-lamp.webp',
        description: '奶白色百褶灯罩，细黄铜色灯杆，客厅角落氛围感很好。搬家带不走。' },
    { slug: 'green-banker-lamp', title: '复古绿罩台灯', category: 'lamp', priceYuan: '128', imageFile: '07-green-banker-lamp.webp',
        description: '经典绿玻璃灯罩，金属底座有自然旧痕，照明正常。适合书桌或书房。' },
    { slug: 'ceramic-night-light', title: '陶瓷小夜灯', category: 'lamp', priceYuan: '79', imageFile: '08-ceramic-night-light.webp',
        description: '手工感釉面，暖黄色光，夜里起床不刺眼。成色不错，带原装包装。' },
    { slug: 'canvas-tote', title: '米白帆布托特包', category: 'bag', priceYuan: '88', imageFile: '09-canvas-tote.webp',
        description: '厚帆布材质，能装电脑和 A4 文件，通勤用过一阵，有轻微使用痕迹。' },
    { slug: 'grey-backpack', title: '深灰轻便双肩包', category: 'bag', priceYuan: '158', imageFile: '11-grey-backpack.webp',
        description: '九成新，放得下 14 寸电脑，拉链顺滑，背着不累。上班上学都能用。' },
    { slug: 'cream-baguette-bag', title: '奶油法棍腋下包', category: 'bag', priceYuan: '188', imageFile: '12-cream-baguette-bag.webp',
        description: '今年买的，背过几次，无破损。小巧可爱，配裙子或外套都合适。' },
    { slug: 'literary-novels', title: '外国文学小说四本', category: 'book', priceYuan: '68', imageFile: '13-literary-novels.webp',
        description: '书脊完好，无划线，其中一本夹着书签。适合周末慢慢读。' },
    { slug: 'design-hardcover-book', title: '设计画册硬壳精装', category: 'book', priceYuan: '88', imageFile: '14-design-hardcover-book.webp',
        description: '翻开次数很少，印刷清晰，适合做设计灵感参考。书角没有明显磕碰。' },
    { slug: 'vintage-comic-set', title: '古早漫画一套', category: 'book', priceYuan: '118', imageFile: '15-vintage-comic-set.webp',
        description: '旧书有自然发黄，内容完整，适合收藏和怀旧。介意旧书味道的慎拍。' },
    { slug: 'travel-photography-book', title: '旅行摄影集', category: 'book', priceYuan: '168', imageFile: '16-travel-photography-book.webp',
        description: '大开本，风景照片很多，偶尔翻看。书角有轻微磨损，不影响阅读。' },
    { slug: 'over-ear-headphones', title: '头戴式蓝牙耳机', category: 'digital', priceYuan: '368', imageFile: '17-over-ear-headphones.webp',
        description: '九成新，耳罩没有掉皮，降噪和蓝牙都正常。送收纳袋和音频线。' },
    { slug: 'mechanical-keyboard', title: '客制化机械键盘', category: 'digital', priceYuan: '410', imageFile: '18-mechanical-keyboard.webp',
        description: '茶轴，奶油绿复古键帽，打字手感很好。有拆装痕迹，功能都正常。' },
    { slug: 'desktop-speaker', title: '桌面小音箱', category: 'digital', priceYuan: '128', imageFile: '19-desktop-speaker.webp',
        description: '蓝牙连接，音质比想象中好，体积小不占地方。放书桌听歌很舒服。' },
    { slug: 'tablet', title: '二手平板电脑', category: 'digital', priceYuan: '1650', imageFile: '20-tablet.webp',
        description: '64G，屏幕无划痕，日常追剧和记笔记都够用。送保护壳和充电器。' },
    { slug: 'knit-cardigan', title: '米色针织开衫', category: 'clothing', priceYuan: '139', imageFile: '22-knit-cardigan.webp',
        description: '柔软不扎，均码，初秋穿刚好。没有起球，洗过一次。' },
    { slug: 'plaid-pleated-skirt', title: '格纹百褶裙', category: 'clothing', priceYuan: '98', imageFile: '23-plaid-pleated-skirt.webp',
        description: '春秋款，S 码，腰围有弹力。百褶保持得不错，穿出门两次。' },
    { slug: 'suede-sneakers', title: '复古麂皮运动鞋', category: 'clothing', priceYuan: '255', imageFile: '24-suede-sneakers.webp',
        description: '37 码，穿过三次，鞋底干净。麂皮有一点正常使用感，实物很好看。' },
    { slug: 'side-table', title: '中古风小边几', category: 'furniture', priceYuan: '358', imageFile: '25-side-table.webp',
        description: '原木色圆边几，放沙发旁当茶几或床头柜都行。有轻微使用痕，需自提。' },
    { slug: 'beanbag', title: '奶油色懒人沙发', category: 'furniture', priceYuan: '418', imageFile: '27-beanbag.webp',
        description: '很软，租房时买的，外套拆洗过一次。适合窝着看剧，需自提。' },
];
