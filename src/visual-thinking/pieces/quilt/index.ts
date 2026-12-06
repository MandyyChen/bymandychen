// A pencil drawing of an iced drink and two candy wrappers, every surface drawn as a
// patchwork of stitched patches.
//
//  hover   the patches under your hand turn into real quilt fabric (public-domain
//          photographs of 19th-century quilts at the Met), laid under the pencil so the
//          stitches and outlines still show; they stay a moment, then fade back to pencil.
//          On touch: tap or drag.

import type { PieceContext } from '../../types';
import { createSurface, loop, type Surface } from '../../lib/surface';

interface Manifest {
	width: number;
	height: number;
	drawing: string;
	labels: string;
	patches: { id: number; box: [number, number, number, number]; center: [number, number] }[];
	fabrics: { src: string; met: number }[];
}

interface Patch {
	id: number;
	box: [number, number, number, number];
	cloth: HTMLCanvasElement; // its fabric, cut to its shape
	glow: number; // 0 pencil .. 1 fabric
	touched: number; // when the hand last passed over it
}

const WALL = '#e8e6e1';
const PAPER = '#f0ece4';
const SHEET_W = 0.84;
const SHEET_H = 0.82;
const STAY = 2.6; // seconds a patch stays fabric after the hand leaves it
const IN = 7; // how fast it turns to fabric
const OUT = 0.45; // how fast it fades back

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const rand = (seed: number) => {
	const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
	return s - Math.floor(s);
};

const loadImage = (src: string) =>
	new Promise<HTMLImageElement>((res, rej) => {
		const i = new Image();
		i.decoding = 'async';
		i.onload = () => res(i);
		i.onerror = rej;
		i.src = src;
	});

export async function mount({ root, reducedMotion, assetBase }: PieceContext) {
	const man: Manifest = await (await fetch(`${assetBase}/manifest.json`)).json();
	const [drawing, labelImg, ...fabrics] = await Promise.all([
		loadImage(`${assetBase}/${man.drawing}`),
		loadImage(`${assetBase}/${man.labels}`),
		...man.fabrics.map((f) => loadImage(`${assetBase}/${f.src}`)),
	]);
	const W = man.width;
	const H = man.height;

	// the label map: which patch each pixel of the drawing belongs to
	const lc = document.createElement('canvas');
	lc.width = W;
	lc.height = H;
	const lg = lc.getContext('2d', { willReadFrequently: true })!;
	lg.drawImage(labelImg, 0, 0);
	const px = lg.getImageData(0, 0, W, H).data;
	const label = new Uint8Array(W * H);
	for (let i = 0; i < label.length; i++) label[i] = px[i * 4];

	// each patch's fabric, cut to its exact shape once, up front
	const patches = new Map<number, Patch>();
	man.patches.forEach((p, k) => {
		const [bx, by, bw, bh] = p.box;
		const cloth = document.createElement('canvas');
		cloth.width = bw;
		cloth.height = bh;
		const g = cloth.getContext('2d')!;
		// a different quilt for neighbouring patches, each turned and scaled a little
		const fab = fabrics[(k * 3 + (p.id % 2)) % fabrics.length];
		const side = Math.max(bw, bh) * (1.5 + rand(p.id) * 0.6);
		g.save();
		g.translate(bw / 2, bh / 2);
		g.rotate((rand(p.id + 7) - 0.5) * 0.5);
		g.drawImage(fab, -side / 2, -side / 2, side, side);
		g.restore();
		// keep only this patch's pixels
		const shape = g.getImageData(0, 0, bw, bh);
		const d = shape.data;
		for (let y = 0; y < bh; y++) {
			for (let x = 0; x < bw; x++) {
				if (label[(by + y) * W + bx + x] !== p.id) d[(y * bw + x) * 4 + 3] = 0;
			}
		}
		g.putImageData(shape, 0, 0);
		patches.set(p.id, { id: p.id, box: p.box, cloth, glow: 0, touched: -99 });
	});

	const surf: Surface = createSurface(root, () => {});
	const { canvas, ctx } = surf;
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', 'a pencil drawing of a drink and candy drawn as patchwork; hover to turn the patches into quilt fabric');

	/** the drawing's sheet on the wall, css px */
	const sheet = (): [number, number, number, number] => {
		const k = Math.min((surf.width * SHEET_W) / W, (surf.height * SHEET_H) / H);
		return [(surf.width - W * k) / 2, (surf.height - H * k) / 2, W * k, H * k];
	};

	let clock = 0;
	const touch = (cx: number, cy: number) => {
		const [sx, sy, sw, sh] = sheet();
		const x = Math.floor(((cx - sx) / sw) * W);
		const y = Math.floor(((cy - sy) / sh) * H);
		if (x < 0 || y < 0 || x >= W || y >= H) return;
		// the patch under the hand, and a touch of the ones just around it
		const r = 6;
		for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
			const id = label[clamp(y + dy, 0, H - 1) * W + clamp(x + dx, 0, W - 1)];
			const p = id ? patches.get(id) : null;
			if (p) p.touched = clock;
		}
	};

	const step = (dt: number) => {
		clock += dt;
		for (const p of patches.values()) {
			const on = clock - p.touched < STAY;
			const rate = on ? IN : OUT * (reducedMotion ? 2 : 1);
			p.glow += ((on ? 1 : 0) - p.glow) * Math.min(1, dt * rate);
		}
	};

	const render = () => {
		const dpr = surf.dpr;
		const [sx, sy, sw, sh] = sheet();
		const k = sw / W;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalCompositeOperation = 'source-over';
		ctx.globalAlpha = 1;
		ctx.fillStyle = WALL;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		// the sheet on the wall
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.save();
		ctx.shadowColor = 'rgba(40,36,30,0.22)';
		ctx.shadowBlur = 22;
		ctx.shadowOffsetY = 6;
		ctx.fillStyle = PAPER;
		ctx.fillRect(sx, sy, sw, sh);
		ctx.restore();
		ctx.drawImage(drawing, sx, sy, sw, sh);
		// fabric under the pencil: multiplied, so the graphite still shows through
		ctx.globalCompositeOperation = 'multiply';
		for (const p of patches.values()) {
			if (p.glow < 0.01) continue;
			const [bx, by, bw, bh] = p.box;
			ctx.globalAlpha = p.glow;
			ctx.drawImage(p.cloth, sx + bx * k, sy + by * k, bw * k, bh * k);
		}
		ctx.globalAlpha = 1;
		ctx.globalCompositeOperation = 'source-over';
	};

	// ------------------------------------------------------------------ input
	const onMove = (ev: PointerEvent) => {
		if (ev.pointerType === 'mouse' || ev.buttons) touch(ev.clientX, ev.clientY);
	};
	const onDown = (ev: PointerEvent) => {
		ev.preventDefault();
		touch(ev.clientX, ev.clientY);
		try {
			canvas.setPointerCapture(ev.pointerId);
		} catch {
			/* fine */
		}
	};
	canvas.addEventListener('pointerdown', onDown);
	addEventListener('pointermove', onMove);

	// a hint, once: a few patches flicker into fabric and back, so it's clear something lives here
	const hint = reducedMotion
		? 0
		: window.setTimeout(() => {
				const ids = [...patches.keys()];
				for (let i = 0; i < 3; i++) {
					const p = patches.get(ids[Math.floor(rand(i + 3) * ids.length)]);
					if (p) p.touched = clock - STAY + 0.6 + i * 0.25;
				}
			}, 1400);

	if (import.meta.env.DEV)
		(window as any).__quilt = {
			touch,
			sheet,
			get lit() {
				return [...patches.values()].filter((p) => p.glow > 0.05).length;
			},
		};

	const stop = loop((dt) => {
		step(dt);
		render();
	});

	return () => {
		stop();
		clearTimeout(hint);
		canvas.removeEventListener('pointerdown', onDown);
		removeEventListener('pointermove', onMove);
		surf.destroy();
	};
}
