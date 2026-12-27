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
    getPetNotificationSnapshot,
    getPetNotificationStatus,
} from '../../utils/desktopPet/externalPet';
import {NotificationCommentGate, notificationMaterial} from '../../utils/desktopPet/externalPetObservation';

/**
 * Feeds explicitly whitelisted notification text into the existing character
 * commentary path. Notification bodies stay in native/process memory and are
 * passed to the model as read-only observation material; only the character's
 * short answer is recorded in the pet journal. No source-app action is invoked.
 */
export function ExternalPetNotificationRuntime({state}: {state: PetState}) {
    const os = useOS();
    const busy = useRef(false);
    const lastError = useRef('');
    const gate = useRef<NotificationCommentGate | null>(null);
    const allowedSignature = useRef('');
    if (!gate.current) gate.current = new NotificationCommentGate();

    useEffect(() => {
        if (!externalPetAvailable() || !state.active.length) return;
        let cancelled = false;
        let observationEnabled = false;
        const activeId = state.primaryId && state.active.includes(state.primaryId) ? state.primaryId : state.active[0];
        const lead = os.characters.find(character => character.id === activeId && !isSelfPet(character.id));
        if (!lead) return;
        const tick = async () => {
            if (cancelled || busy.current || document.hidden || os.isLocked) return;
            if (blocked(AppID.DesktopPet, state)) return;
            busy.current = true;
            try {
                const status = await getPetNotificationStatus();
                if (cancelled) return;
                observationEnabled = status.enabled && status.permissionGranted;
                if (!observationEnabled) {
                    allowedSignature.current = '';
                    return;
                }
                const signature = status.allowedPackages.join('|');
                if (signature !== allowedSignature.current) {
                    allowedSignature.current = signature;
                    gate.current?.reset();
                }
                const snapshot = await getPetNotificationSnapshot();
                if (cancelled) return;
                const entry = gate.current!.take(snapshot.entries);
                if (!entry) return;
                const controller = new AbortController();
                const valid = () => !cancelled && !controller.signal.aborted && observationEnabled
                    && !os.isLocked && !document.hidden && state.active.includes(lead.id);
                try {
                    const lines = await comment(
                        lead, os.userProfile, os.apiConfig, os.apiPresets,
                        {text: notificationMaterial(entry), source: 'notification'},
                        valid, controller.signal, os.realtimeConfig, true,
                    );
                    if (!valid() || !lines.length) return;
                    await changePets(saved => {
                        if (saved.active.includes(lead.id)) {
                            record(saved, {
                                id: createLocalId(), appId: AppID.DesktopPet, appLabel: '应用通知',
                                timestamp: Date.now(), trigger: 'auto', lines,
                            });
                        }
                    });
                    os.addToast(lines[0].text, 'info');
                    lastError.current = '';
                } catch (error) {
                    const message = error instanceof Error ? error.message : '通知短评失败';
                    if (!cancelled && message !== lastError.current) {
                        lastError.current = message;
                        os.addToast(message, 'error');
                    }
                }
            } catch (error) {
                const message = error instanceof Error ? error.message : '通知短评失败';
                if (!cancelled && message !== lastError.current) {
                    lastError.current = message;
                    os.addToast(message, 'error');
                }
            } finally {
                busy.current = false;
            }
        };
        const timer = window.setInterval(() => void tick(), 2000);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, [state.active.join('|'), state.primaryId, state.muted.join('|'), os.characters, os.apiConfig, os.apiPresets,
        os.userProfile, os.realtimeConfig, os.isLocked]);

    return null;
}
