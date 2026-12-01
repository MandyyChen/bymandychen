// Loads the cut-paper layers produced by tools/visual-thinking/dance/seg.py.
// All coordinates are pixels of the flattened collage photo ("art space").

export type Box = [number, number, number, number]; // x, y, w, h

export interface Manifest {
	width: number;
	height: number;
	paper: [number, number, number, number]; // x0, y0, x1, y1
	ground: Box;
	ground_src: string;
	pieces: { id: string; parent: string | null; pivot: [number, number]; box: Box; src: string }[];
	faces: { id: string; pivot: [number, number]; box: Box; src: string }[];
	tape: { id: string; box: Box; src: string }[];
}

export interface Sprite {
	img: HTMLImageElement;
	box: Box;
	/** low-res alpha for hit testing */
	alpha: Uint8ClampedArray;
	aw: number;
	ah: number;
	/** same shape, flat white — used for echoes */
	white: HTMLCanvasElement;
	/** soft black shadow, padded by SHADOW_PAD art px on every side */
	shadow: HTMLCanvasElement;
}

export const SHADOW_PAD = 40;
const HIT_SCALE = 0.25;

const loadImage = (src: string) =>
	new Promise<HTMLImageElement>((res, rej) => {
		const img = new Image();
		img.decoding = 'async';
		img.onload = () => res(img);
		img.onerror = rej;
		img.src = src;
	});

const canvas = (w: number, h: number) => {
	const c = document.createElement('canvas');
	c.width = Math.max(1, Math.ceil(w));
	c.height = Math.max(1, Math.ceil(h));
	return c;
};

export async function loadSprite(base: string, src: string, box: Box, withExtras = true): Promise<Sprite> {
	const img = await loadImage(`${base}/${src}`);
	const [, , w, h] = box;

	const aw = Math.max(1, Math.round(w * HIT_SCALE));
	const ah = Math.max(1, Math.round(h * HIT_SCALE));
	const hc = canvas(aw, ah);
	const hctx = hc.getContext('2d', { willReadFrequently: true })!;
	hctx.drawImage(img, 0, 0, aw, ah);
	const data = hctx.getImageData(0, 0, aw, ah).data;
	const alpha = new Uint8ClampedArray(aw * ah);
	for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];

	let white = hc;
	let shadow = hc;
	if (withExtras) {
		white = canvas(w, h);
		const wctx = white.getContext('2d')!;
		wctx.drawImage(img, 0, 0, w, h);
		wctx.globalCompositeOperation = 'source-in';
		wctx.fillStyle = '#fff';
		wctx.fillRect(0, 0, w, h);

		// shadowBlur works everywhere (ctx.filter does not), so draw the shape
		// far off-canvas and let only its shadow land inside
		const half = 0.5; // shadows are soft; half resolution is plenty
		shadow = canvas((w + SHADOW_PAD * 2) * half, (h + SHADOW_PAD * 2) * half);
		const sctx = shadow.getContext('2d')!;
		const off = 10000;
		sctx.shadowColor = 'rgba(0,0,0,1)';
		sctx.shadowBlur = 14;
		sctx.shadowOffsetX = off;
		sctx.drawImage(img, SHADOW_PAD * half - off, SHADOW_PAD * half, w * half, h * half);
	}
	return { img, box, alpha, aw, ah, white, shadow };
}

/** is local art point (x, y) on opaque paper of this sprite? */
export function hits(s: Sprite, x: number, y: number) {
	const [bx, by, bw, bh] = s.box;
	const u = (x - bx) / bw;
	const v = (y - by) / bh;
	if (u < 0 || v < 0 || u >= 1 || v >= 1) return false;
	return s.alpha[Math.floor(v * s.ah) * s.aw + Math.floor(u * s.aw)] > 110;
}

export async function loadManifest(base: string): Promise<Manifest> {
	const r = await fetch(`${base}/manifest.json`);
	return r.json();
}
