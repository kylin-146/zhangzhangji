import React from 'react';
import { createRoot } from 'react-dom/client';
import { OSPreviewProvider } from '../../context/OSContext';
import RoleChatApp from '../../apps/RoleChatApp';
import { DB } from '../../utils/db';
import type { CharacterProfile } from '../../types';

if (!import.meta.env.DEV || !['127.0.0.1', 'localhost'].includes(location.hostname)
    || sessionStorage.getItem('sully-role-chat-qa') !== 'isolated-test-context') {
    throw new Error('Local development fixture only');
}

// The browser test opens a fresh isolated context. Only these fixture IDs are written.
const characters: CharacterProfile[] = ['阿青', '小雨'].map((name, index) => ({
    id: `test-role-chat-${index}`, name, description: '', systemPrompt: `你叫${name}。`, avatar: '', memories: [],
}));

async function mount() {
    await Promise.all(characters.map(char => DB.saveCharacter(char)));
    const value = {
        characters, userProfile: { name: '旁观者' },
        apiConfig: { baseUrl: 'https://role-chat-fixture.invalid', apiKey: 'fixture-only', model: 'fixture' },
        closeApp: () => { document.body.dataset.closed = 'true'; },
    } as unknown as React.ComponentProps<typeof OSPreviewProvider>['value'];
    createRoot(document.getElementById('root')!).render(<React.StrictMode><OSPreviewProvider value={value}>
        <style>{'html,body,#root{margin:0;width:100%;height:100%} :root{--chrome-top:0px;--safe-bottom:0px}'}</style>
        <RoleChatApp />
    </OSPreviewProvider></React.StrictMode>);
}
void mount();
