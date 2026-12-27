import type {CharacterProfile} from '../../types';
import {getBlobForRef, isBlobRef} from '../blobRef';
import {petImage} from './state';

/**
 * The overlay is a native ImageView, so every local source (blobref, data URL,
 * same-origin asset or an SVG document) is decoded and rasterized to a small PNG
 * inside the WebView first. This keeps the bridge offline-capable and avoids
 * adding an SVG rendering library to the APK. The native service only displays
 * a Bitmap and falls back to its built-in glyph when no valid image is supplied.
 */
export const EXTERNAL_PET_IMAGE_MAX_EDGE = 256;
export const EXTERNAL_PET_IMAGE_MAX_CHARS = 900_000;
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;

export type ExternalPetImageSourceKind = 'data' | 'blobref' | 'url' | 'none';

export interface ExternalPetImageSource {
    kind: ExternalPetImageSourceKind;
    value: string;
}

const IMAGE_DATA_URL = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml)(?:;[^,]*)?,/i;
const IMAGE_URL = /^(?:https?:\/\/|blob:|\/)/i;
const SUPPORTED_DATA_URL = /^data:image\/(png|jpeg|jpg|webp);base64,/i;

/** Same priority as the in-app PetFigure: animated look thumbnail, then the shared pet image. */
export function externalPetImageValue(char: CharacterProfile): string {
    return char.chibiStudio?.vectorPet?.img || petImage(char) || '';
}

/** Pure classification so emoji/text avatars become the native basic glyph instead of a broken image. */
export function classifyExternalPetImage(value: string): ExternalPetImageSource {
    const source = typeof value === 'string' ? value.trim() : '';
    if (!source) return {kind: 'none', value: ''};
    if (isBlobRef(source)) return {kind: 'blobref', value: source};
    if (IMAGE_DATA_URL.test(source)) return {kind: 'data', value: source};
    if (IMAGE_URL.test(source)) return {kind: 'url', value: source};
    return {kind: 'none', value: ''};
}

/** Validates the bridge payload before it crosses into the Android plugin. */
export function isExternalPetImageDataUrl(value: string): boolean {
    return typeof value === 'string'
        && value.length <= EXTERNAL_PET_IMAGE_MAX_CHARS
        && SUPPORTED_DATA_URL.test(value);
}

function dataUrlToBlob(value: string): Blob | null {
    const comma = value.indexOf(',');
    if (comma < 0) return null;
    const meta = value.slice(5, comma);
    const mime = meta.split(';')[0] || 'image/png';
    try {
        if (!/;base64/i.test(meta)) {
            // Inline SVG is often URL-encoded rather than base64. It is decoded and
            // rasterized locally just like a base64 raster image.
            return new Blob([decodeURIComponent(value.slice(comma + 1))], {type: mime});
        }
        const binary = atob(value.slice(comma + 1));
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return new Blob([bytes], {type: mime});
    } catch { return null; }
}

async function sourceBlob(source: ExternalPetImageSource): Promise<Blob | null> {
    try {
        if (source.kind === 'blobref') {
            const blob = await getBlobForRef(source.value);
            return blob && blob.size > 0 ? blob : null;
        }
        if (source.kind === 'data') return dataUrlToBlob(source.value);
        if (source.kind === 'url') {
            // Relative bundle assets work offline; a remote URL can only be used
            // when it is already reachable and is never allowed to block startup.
            const response = await fetch(source.value, {cache: 'force-cache', credentials: 'same-origin'});
            if (!response.ok) return null;
            const blob = await response.blob();
            return blob.size > 0 ? blob : null;
        }
    } catch { return null; }
    return null;
}

async function decodeImage(blob: Blob): Promise<{image: HTMLImageElement; release: () => void} | null> {
    const url = URL.createObjectURL(blob);
    const release = () => URL.revokeObjectURL(url);
    try {
        const image = new Image();
        image.decoding = 'async';
        image.src = url;
        try { await image.decode(); }
        catch {
            await new Promise<void>((resolve, reject) => {
                image.onload = () => resolve();
                image.onerror = () => reject(new Error('图片无法读取'));
            });
        }
        if (!image.naturalWidth || !image.naturalHeight) { release(); return null; }
        return {image, release};
    } catch { release(); return null; }
}

function rasterize(image: HTMLImageElement): string | null {
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) return null;
    const scale = Math.min(1, EXTERNAL_PET_IMAGE_MAX_EDGE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    return isExternalPetImageDataUrl(dataUrl) ? dataUrl : null;
}

/**
 * Resolves the selected character's avatar/portrait into a compact PNG data URL.
 * Returns null for emoji avatars, unreadable media or oversized results; the
 * native overlay then keeps/restores its basic glyph.
 */
export async function resolveExternalPetImage(char: CharacterProfile): Promise<string | null> {
    const source = classifyExternalPetImage(externalPetImageValue(char));
    if (source.kind === 'none') return null;
    const blob = await sourceBlob(source);
    if (!blob || blob.size > MAX_SOURCE_BYTES) return null;
    const decoded = await decodeImage(blob);
    if (!decoded) return null;
    try { return rasterize(decoded.image); }
    finally { decoded.release(); }
}
