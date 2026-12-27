import {useEffect, useMemo, useRef} from 'react';
import {useOS} from '../../context/OSContext';
import type {CharacterProfile} from '../../types';
import {isSelfPet, selfPetCharacter} from '../../utils/desktopPet/self';
import {stagePet, type PetState} from '../../utils/desktopPet/state';
import {usePetLooks} from '../../utils/desktopPet/usePetLooks';
import {externalPetImageValue, resolveExternalPetImage} from '../../utils/desktopPet/externalPetImage';
import {
    clearExternalPetImage,
    externalPetAvailable,
    setExternalPetImage,
} from '../../utils/desktopPet/externalPet';

/**
 * Mirrors the currently on-duty character's portrait into the Android overlay.
 * The selected image is resolved locally to a compact PNG and sent over the
 * Capacitor bridge. Missing media, emoji avatars and bridge failures clear the
 * native image so the service falls back to its basic glyph. The effect watches
 * the roster, primary character, still-image setting and character media so a
 * costume/avatar/config change refreshes the overlay while the app is visible.
 */
export function ExternalPetPortraitRuntime({state}: {state: PetState | null}) {
    const os = useOS();
    const activeKey = state?.active.join('|') ?? '';
    const stillKey = state?.stillIds?.join('|') ?? '';
    const primaryId = state
        ? (state.primaryId && state.active.includes(state.primaryId) ? state.primaryId : state.active[0])
        : undefined;
    const cast = useMemo(() => (state?.active ?? []).map(id =>
        isSelfPet(id) ? selfPetCharacter(os.userProfile) : os.characters.find(character => character.id === id)
    ).filter((character): character is CharacterProfile => !!character), [activeKey, os.characters, os.userProfile]);
    const {characters, loading} = usePetLooks(cast, {stillIds: state?.stillIds});
    const selected = characters.find(character => character.id === primaryId);
    const source = selected && state ? externalPetImageValue(stagePet(selected, state)) : '';
    // '' means nothing pushed yet, 'none' means the native glyph is already active.
    const lastApplied = useRef('');
    const generation = useRef(0);

    useEffect(() => {
        if (!externalPetAvailable()) return;
        const current = ++generation.current;
        let cancelled = false;
        const clear = async () => {
            try { await clearExternalPetImage(); lastApplied.current = 'none'; }
            catch { /* Native keeps its fallback glyph. */ }
        };
        if (loading) return;
        if (!state || !selected || !source) {
            if (lastApplied.current !== 'none') void clear();
            return;
        }
        const sync = async () => {
            if (cancelled || generation.current !== current || document.hidden) return;
            try {
                const image = await resolveExternalPetImage(stagePet(selected, state));
                if (cancelled || generation.current !== current) return;
                if (!image) { if (lastApplied.current !== 'none') await clear(); return; }
                if (image === lastApplied.current) return;
                await setExternalPetImage(image);
                if (!cancelled && generation.current === current) lastApplied.current = image;
            } catch {
                // The native overlay restores its basic glyph instead of showing stale art.
                if (!cancelled && generation.current === current) await clear();
            }
        };
        void sync();
        const refresh = () => { if (!document.hidden) void sync(); };
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            cancelled = true;
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [loading, source, primaryId, stillKey, activeKey, os.userProfile]);

    return null;
}
