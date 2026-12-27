import React from 'react';
import BackButton from '../../components/os/BackButton';

export const GameModeShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0b0a14] text-white" data-statusbar-tone="light">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_0%,rgba(99,102,241,0.22),transparent_58%),radial-gradient(90%_65%_at_100%_100%,rgba(236,72,153,0.14),transparent_60%)]" />
        <div className="relative z-10 flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
);

export const ModeHeader: React.FC<{
    title: string;
    subtitle?: string;
    onBack: () => void;
    right?: React.ReactNode;
}> = ({ title, subtitle, onBack, right }) => (
    <header className="shrink-0" style={{ paddingTop: 'var(--chrome-top)' }}>
        <div className="flex items-center gap-2 px-4 pb-3 pt-2">
            <BackButton onClick={onBack} className="text-white/70" aria-label="返回游戏大厅" />
            <div className="min-w-0 flex-1">
                <h1 className="truncate text-[18px] font-bold tracking-wide text-white">{title}</h1>
                {subtitle && <p className="mt-0.5 truncate text-[10px] text-white/40">{subtitle}</p>}
            </div>
            {right}
        </div>
    </header>
);

export const ModeButton: React.FC<{
    children: React.ReactNode;
    onClick: () => void;
    disabled?: boolean;
    variant?: 'primary' | 'ghost' | 'danger';
    className?: string;
}> = ({ children, onClick, disabled, variant = 'primary', className = '' }) => {
    const styles = variant === 'primary'
        ? 'bg-gradient-to-r from-indigo-500 to-fuchsia-500 text-white shadow-[0_8px_24px_rgba(99,102,241,0.3)]'
        : variant === 'danger'
            ? 'border border-rose-400/30 bg-rose-500/10 text-rose-200'
            : 'border border-white/10 bg-white/[0.06] text-white/75';
    return (
        <button
            type="button"
            disabled={disabled}
            onClick={onClick}
            className={`inline-flex min-h-11 items-center justify-center rounded-2xl px-4 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-35 ${styles} ${className}`}
        >
            {children}
        </button>
    );
};

export const BusyHint: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="flex items-center gap-2 text-[11px] text-white/40">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/20 border-t-white/70" />
        {children}
    </div>
);
