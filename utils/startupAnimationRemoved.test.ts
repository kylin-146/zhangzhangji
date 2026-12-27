import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('开屏动画移除', () => {
    it('应用内不再渲染 BootSequence，进入 App 也不播放加载动画', () => {
        const shell = readFileSync('components/PhoneShell.tsx', 'utf8');
        expect(shell).not.toContain('BootSequence');
        expect(shell).not.toContain('bootAnimationEnabled');
        expect(shell).toContain('animationEnabled={false}');
    });
    it('数据读取期间不再用深色纯色挡住锁屏', () => {
        const shell = readFileSync('components/PhoneShell.tsx', 'utf8');
        expect(shell).not.toContain('数据还没读完时只显示静态深色底');
        expect(shell).not.toContain('lockReveal');
    });
    it('外观里不再提供开机/加载动画开关和开机样式选择', () => {
        const appearance = readFileSync('apps/Appearance.tsx', 'utf8');
        expect(appearance).not.toContain('bootAnimationEnabled');
        expect(appearance).not.toContain('BootAnimationSettings');
        expect(appearance).not.toContain('开机动画');
    });
    it('Android 启动主题透明，不显示纯色等待、启动图和应用图标', () => {
        const styles = readFileSync('android/app/src/main/res/values/styles.xml', 'utf8');
        const v31 = readFileSync('android/app/src/main/res/values-v31/styles.xml', 'utf8');
        expect(styles).not.toContain('@drawable/splash');
        expect(styles).not.toContain('@color/splash_background');
        expect(styles).toContain('@android:color/transparent');
        expect(styles).toContain('windowDisablePreview');
        expect(styles).toContain('windowIsTranslucent');
        expect(v31).toContain('transparent_splash_icon');
        expect(v31).toContain('@android:color/transparent');
        expect(v31).not.toContain('@color/splash_background');
        expect(v31).toContain('windowSplashScreenAnimatedIcon');
    });
    it('WebView 和 HTML 初始背景都透明，不会再闪一屏白色', () => {
        const config = readFileSync('capacitor.config.json', 'utf8');
        const html = readFileSync('index.html', 'utf8');
        expect(config).toContain('"backgroundColor": "#00000000"');
        expect(html).toContain('background-color: transparent;');
    });
});
