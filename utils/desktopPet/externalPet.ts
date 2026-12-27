import { Capacitor, registerPlugin } from '@capacitor/core';

export interface ExternalPetStatus {
    permissionGranted: boolean;
    running: boolean;
    /** True while the native overlay displays a character image instead of the basic glyph. */
    hasImage?: boolean;
}

export interface PetNotificationStatus {
    permissionGranted: boolean;
    enabled: boolean;
    connected: boolean;
    allowedPackages: string[];
}

export interface PetNotificationEntry {
    packageName: string;
    title: string;
    text: string;
    timestamp: number;
    /** Monotonic native sequence; absent on older APKs. */
    seq?: number;
}

export interface PetNotificationSnapshot extends PetNotificationStatus {
    entries: PetNotificationEntry[];
}

export interface PetScreenCaptureStatus {
    enabled: boolean;
    frequency: 'low' | 'medium' | 'high';
    allowedPackages: string[];
    usagePermissionGranted: boolean;
    projectionActive: boolean;
    imagePending: boolean;
    trigger?: 'manual' | 'auto';
    /** Number of frames waiting in the bounded native queue. */
    pendingFrameCount?: number;
    /** Frames discarded because the bounded queue was full or they were too old. */
    droppedFrames?: number;
    /** Frames refused as locked, non-interactive, blacked out or outside the allowlist. */
    skippedSensitive?: number;
}

export interface PetScreenCaptureFrame {
    /** One-shot JPEG base64, erased from native memory when read. */
    imageBase64: string;
    capturedAt?: number;
    trigger?: 'manual' | 'auto';
    seq?: number;
}

export interface PetScreenCaptureImage extends PetScreenCaptureStatus {
    /** Oldest frame returned by the latest read; kept for older native bridges. */
    imageBase64?: string;
    capturedAt?: number;
    trigger?: 'manual' | 'auto';
    /** Frames drained in order, at most the requested limit. */
    frames?: PetScreenCaptureFrame[];
}

interface ExternalPetNative {
    getStatus(): Promise<ExternalPetStatus>;
    requestPermission(): Promise<ExternalPetStatus>;
    start(): Promise<ExternalPetStatus>;
    stop(): Promise<ExternalPetStatus>;
    setPetImage(options: { image: string }): Promise<ExternalPetStatus>;
    clearPetImage(): Promise<ExternalPetStatus>;
    getNotificationStatus(): Promise<PetNotificationStatus>;
    requestNotificationPermission(): Promise<PetNotificationStatus>;
    setNotificationObservation(options: { enabled: boolean; allowedPackages?: string[] }): Promise<PetNotificationStatus>;
    getNotificationSnapshot(): Promise<PetNotificationSnapshot>;
    getScreenCaptureStatus(): Promise<PetScreenCaptureStatus>;
    requestScreenCapture(): Promise<PetScreenCaptureStatus>;
    requestUsagePermission(): Promise<PetScreenCaptureStatus>;
    setScreenCaptureObservation(options: { enabled: boolean; allowedPackages?: string[]; frequency?: 'low' | 'medium' | 'high' }): Promise<PetScreenCaptureStatus>;
    getScreenCaptureImage(options?: { max?: number }): Promise<PetScreenCaptureImage>;
    stopScreenCapture(): Promise<PetScreenCaptureStatus>;
}

const nativePet = registerPlugin<ExternalPetNative>('ExternalPet');

export function externalPetAvailable(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('ExternalPet');
}

function requireNative(): void {
    if (!externalPetAvailable()) throw new Error('外置桌宠需要安装包含此功能的安卓 APK。');
}

export async function getExternalPetStatus(): Promise<ExternalPetStatus> {
    requireNative();
    return nativePet.getStatus();
}

/** Returns after Android settings close. A granted result must be checked before start. */
export async function requestExternalPetPermission(): Promise<ExternalPetStatus> {
    requireNative();
    return nativePet.requestPermission();
}

export async function startExternalPet(): Promise<ExternalPetStatus> {
    requireNative();
    return nativePet.start();
}

export async function stopExternalPet(): Promise<ExternalPetStatus> {
    requireNative();
    return nativePet.stop();
}

/**
 * Sends one character image to the native overlay. The bridge accepts the small
 * PNG data URLs produced by the local image resolver; the bytes never leave the device.
 */
export async function setExternalPetImage(image: string): Promise<ExternalPetStatus> {
    requireNative();
    return nativePet.setPetImage({ image });
}

/** Restores the overlay's basic glyph when no usable character image exists. */
export async function clearExternalPetImage(): Promise<ExternalPetStatus> {
    requireNative();
    return nativePet.clearPetImage();
}

export async function getPetNotificationStatus(): Promise<PetNotificationStatus> {
    requireNative();
    return nativePet.getNotificationStatus();
}

/** Opens Android's notification access settings; does not enable observation. */
export async function requestPetNotificationPermission(): Promise<PetNotificationStatus> {
    requireNative();
    return nativePet.requestNotificationPermission();
}

/** Opt in with an explicit package whitelist, or opt out and erase buffered text immediately. */
export async function setPetNotificationObservation(enabled: boolean, allowedPackages: string[] = []): Promise<PetNotificationStatus> {
    requireNative();
    return nativePet.setNotificationObservation({ enabled, allowedPackages });
}

/** At most 24 text entries held in process memory, each up to 160 characters, expired after five minutes. */
export async function getPetNotificationSnapshot(): Promise<PetNotificationSnapshot> {
    requireNative();
    return nativePet.getNotificationSnapshot();
}

/** Double tap the floating pet to open the Android screen capture consent dialog. */
export async function getPetScreenCaptureStatus(): Promise<PetScreenCaptureStatus> {
    requireNative();
    return nativePet.getScreenCaptureStatus();
}

/** Opens the Android MediaProjection consent screen; it captures one frame on return. */
export async function requestPetScreenCapture(): Promise<PetScreenCaptureStatus> {
    requireNative();
    return nativePet.requestScreenCapture();
}

export async function requestPetUsagePermission(): Promise<PetScreenCaptureStatus> {
    requireNative();
    return nativePet.requestUsagePermission();
}

/** Auto capture only runs in the currently consented projection session, once per selected app entry. */
export async function setPetScreenCaptureObservation(
    enabled: boolean,
    allowedPackages: string[] = [],
    frequency: 'low' | 'medium' | 'high' = 'low',
): Promise<PetScreenCaptureStatus> {
    requireNative();
    return nativePet.setScreenCaptureObservation({ enabled, allowedPackages, frequency });
}

/**
 * Drains up to `max` in-memory JPEG frames, oldest first. The native side keeps a
 * bounded pending queue while JavaScript is paused, so a resumed page can process
 * the backlog in a small batch instead of only seeing the newest frame.
 */
export async function getPetScreenCaptureImage(max = 2): Promise<PetScreenCaptureImage> {
    requireNative();
    return nativePet.getScreenCaptureImage({ max });
}

export async function stopPetScreenCapture(): Promise<PetScreenCaptureStatus> {
    requireNative();
    return nativePet.stopScreenCapture();
}
