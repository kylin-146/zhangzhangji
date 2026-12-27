let clickingVisibleBack = false;

/**
 * 系统返回（Android 返回键 / 浏览器 popstate）在没有任何显式局部处理器时的兜底：
 * 执行当前页面可见的左上角返回按钮。它让各 App 自己已有的“返回上一级”按钮同时成为
 * 系统返回的上一级入口，而不用每个二级页再维护一套重复的状态机。
 */
export function clickVisibleBackButton(root: ParentNode = document): boolean {
    if (clickingVisibleBack || typeof document === 'undefined') return false;
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-back-button]')).filter(button => {
        if (button.disabled || button.closest('[hidden], [aria-hidden="true"]')) return false;
        const style = window.getComputedStyle(button);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const rect = button.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    });
    const target = buttons[buttons.length - 1];
    if (!target) return false;
    clickingVisibleBack = true;
    try {
        target.click();
    } finally {
        clickingVisibleBack = false;
    }
    return true;
}
