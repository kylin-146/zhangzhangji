import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (relative: string) => readFileSync(path.resolve(__dirname, relative), 'utf8');

describe('微信独立零钱界面接线', () => {
    it('微信「我 → 服务」打开专用零钱，不再跳去支付宝', () => {
        const me = read('../apps/WeChatMe.tsx');
        expect(me).toContain('onOpenWallet');
        expect(me).toContain('<MenuRow label="服务"');
        expect(me).toContain('onClick={onOpenWallet}');
        expect(me).not.toContain('openDestination(AppID.Wallet)');
        const app = read('../apps/WeChatApp.tsx');
        expect(app).toContain("import WeChatWallet from './WeChatWallet'");
        expect(app).toContain('const [walletOpen, setWalletOpen] = useState(false);');
        expect(app).toContain('if (walletOpen) return <WeChatWallet onBack={() => setWalletOpen(false)} />;');
        expect(app).toContain('onOpenWallet={() => setWalletOpen(true)}');
    });

    it('零钱页只读取玩家微信账户，并包含参考图的零钱明细、零钱通、充值、提现与常见问题', () => {
        const wallet = read('../apps/WeChatWallet.tsx');
        expect(wallet).toContain("economy.getBalance({ owner: player, channel: 'wechat' })");
        expect(wallet).toContain('listWeChatWalletMovements(events)');
        expect(wallet).toContain('data-wechat-wallet="overview"');
        expect(wallet).toContain('我的零钱');
        expect(wallet).toContain('零钱明细');
        expect(wallet).toContain('转入零钱通，能赚又能花');
        expect(wallet).toContain('零钱通七日年化1.10%');
        expect(wallet).toContain('>充值</button>');
        expect(wallet).toContain('>提现</button>');
        expect(wallet).toContain('>常见问题</button>');
        expect(wallet).toContain("fromChannel: recharge ? 'bank' : 'wechat'");
        expect(wallet).toContain("to: { owner: player, channel: recharge ? 'wechat' : 'bank' }");
    });

    it('支付宝账户互转后会通知正在显示的零钱视图刷新', () => {
        const walletApp = read('../apps/WalletApp.tsx');
        expect(walletApp).toContain('ECONOMY_CHANGED_EVENT');
        expect(walletApp).toContain('notifyEconomyChanged();');
        const wallet = read('../apps/WeChatWallet.tsx');
        expect(wallet).toContain("window.addEventListener(ECONOMY_CHANGED_EVENT, onRefresh)");
        expect(wallet).toContain("window.dispatchEvent(new Event(ECONOMY_CHANGED_EVENT))");
    });
});
