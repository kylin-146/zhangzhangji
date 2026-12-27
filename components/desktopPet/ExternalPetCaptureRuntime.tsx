import {useEffect, useRef} from 'react';
import {useOS} from '../../context/OSContext';
import {AppID} from '../../types';
import {blocked, comment} from '../../utils/desktopPet/commentary';
import {isSelfPet} from '../../utils/desktopPet/self';
import {record, type PetState} from '../../utils/desktopPet/state';
import {changePets} from '../../utils/desktopPet/store';
import {createLocalId} from '../../utils/localId';
import {
    externalPetAvailable,
    getPetScreenCaptureImage,
    getPetScreenCaptureStatus,
} from '../../utils/desktopPet/externalPet';
import {screenCaptureFrames} from '../../utils/desktopPet/externalPetObservation';

/** The Android service queues a few frames while JavaScript is paused; drain a small batch on resume. */
const MAX_FRAMES_PER_TICK = 2;

/** Consume frames held by the Android MediaProjection service. Frames are sent directly
 * to the existing pet dialogue/vision pipeline and never written to media storage.
 * Locked/sensitive or currently blocked views are drained without being sent to a model. */
export function ExternalPetCaptureRuntime({state}: {state: PetState}) {
    const os = useOS();
    const busy = useRef(false);
    const lastError = useRef('');

    useEffect(() => {
        if (!externalPetAvailable() || !state.active.length) return;
        let cancelled = false;
        const activeId = state.primaryId && state.active.includes(state.primaryId) ? state.primaryId : state.active[0];
        const lead = os.characters.find(character => character.id === activeId && !isSelfPet(character.id));
        if (!lead) return;
        const discardPending = async () => {
            const status = await getPetScreenCaptureStatus();
            const pending = status.pendingFrameCount ?? (status.imagePending ? 1 : 0);
            if (pending > 0) await getPetScreenCaptureImage(MAX_FRAMES_PER_TICK);
        };
        const tick = async () => {
            if (cancelled || busy.current || document.hidden) return;
            busy.current = true;
            try {
                // A locked simulated phone or a password/private surface is never sent
                // to the model. Pending frames are consumed and discarded instead of
                // being left behind for a later unlock to pick up.
                if (os.isLocked || blocked(AppID.DesktopPet, state)) {
                    await discardPending();
                    return;
                }
                const status = await getPetScreenCaptureStatus();
                const pending = status.pendingFrameCount ?? (status.imagePending ? 1 : 0);
                if (!status.projectionActive || pending <= 0) return;
                const shot = await getPetScreenCaptureImage(MAX_FRAMES_PER_TICK);
                for (const frame of screenCaptureFrames(shot)) {
                    if (cancelled) return;
                    const controller = new AbortController();
                    const valid = () => !cancelled && !controller.signal.aborted
                        && state.active.includes(lead.id) && !os.isLocked && !document.hidden;
                    try {
                        const lines = await comment(
                            lead, os.userProfile, os.apiConfig, os.apiPresets,
                            {text: '外部应用当前屏幕', image: `data:image/jpeg;base64,${frame.imageBase64}`},
                            valid, controller.signal, os.realtimeConfig, frame.trigger === 'auto',
                        );
                        if (!valid() || !lines.length) continue;
                        await changePets(saved => {
                            if (saved.active.includes(lead.id)) {
                                record(saved, {
                                    id: createLocalId(), appId: AppID.DesktopPet, appLabel: '外部应用',
                                    timestamp: Date.now(), trigger: frame.trigger === 'auto' ? 'auto' : 'manual', lines,
                                });
                            }
                        });
                        os.addToast(lines[0].text, 'info');
                        lastError.current = '';
                    } catch (error) {
                        const message = error instanceof Error ? error.message : '外部屏幕观察失败';
                        if (!cancelled && message !== lastError.current) {
                            lastError.current = message;
                            os.addToast(message, 'error');
                        }
                    }
                }
            } catch (error) {
                const message = error instanceof Error ? error.message : '外部屏幕观察失败';
                if (!cancelled && message !== lastError.current) {
                    lastError.current = message;
                    os.addToast(message, 'error');
                }
            } finally {
                busy.current = false;
            }
        };
        const timer = window.setInterval(() => void tick(), 1800);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, [state.active.join('|'), state.primaryId, state.muted.join('|'), os.characters, os.apiConfig, os.apiPresets,
        os.userProfile, os.realtimeConfig, os.isLocked]);

    return null;
}
