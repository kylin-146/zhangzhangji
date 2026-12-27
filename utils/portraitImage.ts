import { putImageBlob, resolveRefToDataUrl } from './blobRef';

type LoadedImage = { image: HTMLImageElement; width: number; height: number; release: () => void };

async function loadImageElement(value: string): Promise<LoadedImage> {
    const resolved = await resolveRefToDataUrl(value);
    if (!resolved) throw new Error('图片已丢失');
    let objectUrl: string | undefined;
    let src = resolved;
    if (!/^(data:|blob:|https?:|\/)/i.test(src)) throw new Error('图片地址无效');
    if (/^https?:/i.test(src)) {
        const response = await fetch(src);
        if (!response.ok) throw new Error(`读取生成图片失败（${response.status}）`);
        objectUrl = URL.createObjectURL(await response.blob());
        src = objectUrl;
    }
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('生成图片无法读取'));
        image.src = src;
    });
    return {
        image,
        width: image.naturalWidth || image.width,
        height: image.naturalHeight || image.height,
        release: () => { if (objectUrl) URL.revokeObjectURL(objectUrl); },
    };
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法导出 PNG')), 'image/png');
    });
}

/**
 * 把不透明背景的立绘转成透明 PNG。
 * 先识别生成模型直接返回的 alpha；如果不是透明图，则从四条边对接近纯白/纯色背景做
 * 洪水填充，保留主体内部同色区域，最后把 alpha 结果存成 blobref。
 */
export async function makeTransparentPortrait(value: string): Promise<{ url: string; transparent: boolean; width: number; height: number }> {
    const loaded = await loadImageElement(value);
    try {
        const width = loaded.width;
        const height = loaded.height;
        if (!width || !height) throw new Error('生成图片尺寸无效');
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw new Error('当前环境不支持图片处理');
        context.drawImage(loaded.image, 0, 0, width, height);
        const pixels = context.getImageData(0, 0, width, height);
        const data = pixels.data;
        const at = (x: number, y: number) => (y * width + x) * 4;
        const cornerAlpha = [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)].map(index => data[index + 3]);
        if (cornerAlpha.every(alpha => alpha < 16)) {
            const blob = await canvasToPng(canvas);
            return { url: await putImageBlob(blob), transparent: true, width, height };
        }
        const corners = [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]];
        const cornerPixels = corners.map(([x, y]) => at(x, y));
        const colors = cornerPixels.map(index => [data[index], data[index + 1], data[index + 2]]);
        const average = colors.reduce((sum, color) => [sum[0] + color[0], sum[1] + color[1], sum[2] + color[2]], [0, 0, 0]).map(value => value / colors.length);
        const matchesBackground = (x: number, y: number) => {
            const index = at(x, y);
            if (data[index + 3] < 16) return true;
            const r = data[index], g = data[index + 1], b = data[index + 2];
            return Math.abs(r - average[0]) < 18 && Math.abs(g - average[1]) < 18 && Math.abs(b - average[2]) < 18 && Math.max(r, g, b) - Math.min(r, g, b) < 26;
        };
        if (!corners.some(([x, y]) => matchesBackground(x, y))) {
            throw new Error('生成图的背景不是可识别的纯色，无法转成透明 PNG；请重试或更换生图模型');
        }
        const visited = new Uint8Array(width * height);
        const queue: number[] = [];
        const enqueue = (x: number, y: number) => {
            if (x < 0 || y < 0 || x >= width || y >= height) return;
            const packed = y * width + x;
            if (visited[packed] || !matchesBackground(x, y)) return;
            visited[packed] = 1;
            queue.push(packed);
        };
        for (let x = 0; x < width; x++) {
            enqueue(x, 0);
            enqueue(x, height - 1);
        }
        for (let y = 0; y < height; y++) {
            enqueue(0, y);
            enqueue(width - 1, y);
        }
        for (let head = 0; head < queue.length; head++) {
            const packed = queue[head];
            const x = packed % width;
            const y = Math.floor(packed / width);
            enqueue(x - 1, y);
            enqueue(x + 1, y);
            enqueue(x, y - 1);
            enqueue(x, y + 1);
        }
        let removed = 0;
        for (let index = 0; index < visited.length; index++) {
            if (!visited[index]) continue;
            data[index * 4 + 3] = 0;
            removed++;
        }
        if (removed < width * height * 0.005) {
            throw new Error('没有识别到足够大的背景，未生成透明 PNG');
        }
        context.putImageData(pixels, 0, 0);
        const blob = await canvasToPng(canvas);
        return { url: await putImageBlob(blob), transparent: true, width, height };
    } finally {
        loaded.release();
    }
}

/** 用中心对齐的 cover 构图 + zoom 生成方头像；保留透明通道，不覆盖原始立绘。 */
export async function cropPortraitToAvatar(value: string, zoom: number): Promise<string> {
    const loaded = await loadImageElement(value);
    try {
        const size = 512;
        const safeZoom = Math.min(3, Math.max(0.5, Number.isFinite(zoom) ? zoom : 1));
        const baseScale = Math.max(size / loaded.width, size / loaded.height);
        const scale = baseScale * safeZoom;
        const drawWidth = loaded.width * scale;
        const drawHeight = loaded.height * scale;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('当前环境不支持头像裁剪');
        context.clearRect(0, 0, size, size);
        context.drawImage(loaded.image, (size - drawWidth) / 2, (size - drawHeight) / 2, drawWidth, drawHeight);
        const blob = await canvasToPng(canvas);
        return await putImageBlob(blob);
    } finally {
        loaded.release();
    }
}
