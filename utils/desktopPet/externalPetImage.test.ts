import {describe, expect, it} from 'vitest';
import type {CharacterProfile} from '../../types';
import {
    EXTERNAL_PET_IMAGE_MAX_CHARS,
    classifyExternalPetImage,
    externalPetImageValue,
    isExternalPetImageDataUrl,
} from './externalPetImage';

const character = (extra: Partial<CharacterProfile> = {}) => ({
    id: 'pet-a', name: '小桃', avatar: 'data:image/png;base64,AAAA', ...extra,
} as unknown as CharacterProfile);

describe('external pet image source', () => {
    it('prefers the animated portrait thumbnail, then the shared pet image chain', () => {
        const vector = 'data:image/png;base64,VECTOR';
        expect(externalPetImageValue(character({
            chibiStudio: {vectorPet: {project: {}, img: vector, updatedAt: 1}},
        }))).toBe(vector);
        expect(externalPetImageValue(character({sprites: {chibi: 'blobref:b_chibi'}}))).toBe('blobref:b_chibi');
        expect(externalPetImageValue(character({avatar: '🐱'}))).toBe('🐱');
    });

    it('classifies blobs, embedded images and URLs while rejecting plain emoji text', () => {
        expect(classifyExternalPetImage('blobref:b_pet')).toEqual({kind: 'blobref', value: 'blobref:b_pet'});
        expect(classifyExternalPetImage('data:image/svg+xml;base64,PHN2Zy8+').kind).toBe('data');
        expect(classifyExternalPetImage('data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E').kind).toBe('data');
        expect(classifyExternalPetImage('https://example.invalid/a.png').kind).toBe('url');
        expect(classifyExternalPetImage('/assets/a.png').kind).toBe('url');
        expect(classifyExternalPetImage('🐱')).toEqual({kind: 'none', value: ''});
        expect(classifyExternalPetImage('')).toEqual({kind: 'none', value: ''});
    });

    it('accepts only bounded raster/base64 payloads that the native plugin can decode', () => {
        expect(isExternalPetImageDataUrl('data:image/png;base64,AAAA')).toBe(true);
        expect(isExternalPetImageDataUrl('data:image/jpeg;base64,AAAA')).toBe(true);
        expect(isExternalPetImageDataUrl('data:image/webp;base64,AAAA')).toBe(true);
        // The resolver rasterizes SVG before transmission; raw SVG is not sent to BitmapFactory.
        expect(isExternalPetImageDataUrl('data:image/svg+xml;base64,PHN2Zy8+')).toBe(false);
        expect(isExternalPetImageDataUrl('data:text/html;base64,AAAA')).toBe(false);
        expect(isExternalPetImageDataUrl('data:image/png;base64,' + 'A'.repeat(EXTERNAL_PET_IMAGE_MAX_CHARS))).toBe(false);
    });
});
