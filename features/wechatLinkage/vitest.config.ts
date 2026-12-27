import { defineConfig } from 'vitest/config';

// Focused suite until this new feature directory joins the repository-wide include list.
export default defineConfig({
    define: { __BUILD_BRANCH__: JSON.stringify('test'), __BUILD_COMMIT__: JSON.stringify('test'), __BUILD_TIME__: JSON.stringify('test') },
    test: { environment: 'node', include: ['features/wechatLinkage/**/*.test.ts'] },
});
