import React, { useState } from 'react';
import type { CharacterProfile } from '../../types';
import TokenImg from '../../components/os/TokenImg';
import { dateSpritesForSkin, pickDateFallbackSprite } from '../../utils/dateSprites';

/** Both scenes read the same current character profile; no portrait copy is stored per scene. */
export function scenePortrait(character: CharacterProfile): string | undefined {
    const sprites = dateSpritesForSkin(character);
    return pickDateFallbackSprite(sprites, ['happy', 'shy', 'sad', 'angry'], character.avatar) || undefined;
}

export function CharacterScene({ character, speaking = false }: { character: CharacterProfile; speaking?: boolean }) {
    const portrait = scenePortrait(character);
    return <div className={`a02-character ${speaking ? 'a02-character-speaking' : ''}`} data-testid="a02-character-stage">
        {portrait && <SceneImage key={portrait} value={portrait} name={character.name} />}
        {!portrait && <div className="a02-portrait-fallback" role="img" aria-label={`${character.name}尚未设置立绘`}>{character.name.slice(0, 1)}</div>}
    </div>;
}

function SceneImage({ value, name }: { value: string; name: string }) {
    const [failed, setFailed] = useState(false);
    return failed
        ? <div className="a02-portrait-fallback" role="img" aria-label={`${name}的立绘暂时无法显示`}>{name.slice(0, 1)}</div>
        : <TokenImg value={value} alt={`${name}的立绘`} onError={() => setFailed(true)} />;
}
