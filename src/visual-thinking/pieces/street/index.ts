// A charcoal street in one-point perspective, every line running to the far end of
// the alley. You drive down it, forever.
//
//  click / tap   push forward; hold to keep accelerating. Let go and you coast.
//                The faster you go, the more the charcoal smears.
//  move          steer: the far end of the street leans toward your hand.
//
// How it never ends: a smaller copy of the whole drawing sits at the vanishing
// point, blended in with soft edges, and that copy has its own copy, and so on.
// Zooming in by exactly that factor lands you back where you started, so the zoom
// wraps around; the last bit of each lap cross-fades into the next so the soft
// edges don't pop.

import type { PieceContext } from '../../types';
import { createSurface, loop, type Surface } from '../../lib/surface';

const VP: [number, number] = [1800, 1800]; // the vanishing point, in street.webp px
const N = 4; // each lap zooms this far; the nested copy is this much smaller
const LN = Math.log(N);
const FEATHER = 0.24; // how soft the nested copy's edges are, as a share of its size
const OVERSCAN = 1.2; // cover the sheet with room to spare for steering and the cross-fade
const FADE_FROM = 0.9; // where in each lap the cross-fade to the next lap starts
const WALL = '#e8e6e1';
const PAPER = '#eeeae2';
const SHEET_W = 0.84; // the sheet's share of the screen, at most (it keeps the drawing's proportions)
const SHEET_H = 0.8;

// speed is in laps of log-zoom per second
const CREEP = 0.05; // rolling forward on its own
const PUSH = 0.38; // one click
const HOLD = 1.5; // per second while held
const MAX = 3.2;
const COAST = 0.7; // how quickly it slows back down to a creep

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth01 = (t: number) => {
	const k = clamp(t, 0, 1);
	return k * k * (3 - 2 * k);
};

const loadImage = (src: string) =>
	new Promise<HTMLImageElement>((res, rej) => {
		const i = new Image();
		i.decoding = 'async';
		i.onload = () => res(i);
		i.onerror = rej;
		i.src = src;
	});

/** the drawing with its edges faded out, to nest inside itself */
function feathered(img: HTMLImageElement) {
	const w = img.naturalWidth;
	const h = img.naturalHeight;
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	const g = c.getContext('2d')!;
	g.drawImage(img, 0, 0);
	g.globalCompositeOperation = 'destination-out';
	const edge = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
		const gr = g.createLinearGradient(x0, y0, x1, y1);
		gr.addColorStop(0, 'rgba(0,0,0,1)');
		gr.addColorStop(0.45, 'rgba(0,0,0,0.4)');
		gr.addColorStop(1, 'rgba(0,0,0,0)');
		g.fillStyle = gr;
		g.fillRect(rx, ry, rw, rh);
	};
	const fx = w * FEATHER;
	const fy = h * FEATHER;
	edge(0, 0, fx, 0, 0, 0, fx, h);
	edge(w, 0, w - fx, 0, w - fx, 0, fx, h);
	edge(0, 0, 0, fy, 0, 0, w, fy);
	edge(0, h, 0, h - fy, 0, h - fy, w, fy);
	return c;
}

export async function mount({ root, reducedMotion, assetBase }: PieceContext) {
	const img = await loadImage(`${assetBase}/street.webp`);
	const W = img.naturalWidth;
	const H = img.naturalHeight;
	const inner = feathered(img);

	// the frame is drawn here first, then smeared onto the screen at speed
	const frame = document.createElement('canvas');
	const surf: Surface = createSurface(root, (s) => {
		frame.width = s.canvas.width;
		frame.height = s.canvas.height;
	});
	const { canvas, ctx } = surf;
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', 'a charcoal drawing of a street; click or hold to drive down it, move to steer');
	const f = frame.getContext('2d')!;

	let lap = 0; // 0..LN: how far into the current lap of zoom
	let speed = 0;
	let held = false;
	let aimX = 0;
	let aimY = 0;
	let steerX = 0;
	let steerY = 0;
	let started = false;
	const maxSpeed = reducedMotion ? 1.2 : MAX;

	const step = (dt: number) => {
		if (held) speed += HOLD * dt;
		speed += ((started ? CREEP : 0) - speed) * (1 - Math.exp(-dt * COAST));
		speed = clamp(speed, 0, maxSpeed);
		lap += speed * dt;
		lap %= LN;
		steerX += (aimX - steerX) * Math.min(1, dt * 2.5);
		steerY += (aimY - steerY) * Math.min(1, dt * 2.5);
	};

	/** the drawing's sheet on the wall, css px: [x, y, w, h] */
	const sheet = (): [number, number, number, number] => {
		const k = Math.min((surf.width * SHEET_W) / W, (surf.height * SHEET_H) / H);
		const w = W * k;
		const h = H * k;
		return [(surf.width - w) / 2, (surf.height - h) / 2, w, h];
	};

	/** draw the street zoomed by `z` around the vanishing point, with its nested copies */
	const street = (z: number, alpha: number) => {
		const dpr = surf.dpr;
		const [sx, sy, sw, sh] = sheet();
		const B = Math.max(sw / W, sh / H) * OVERSCAN;
		const P: [number, number] = [sx + sw * (0.5 + steerX * 0.04), sy + sh * (0.6 + steerY * 0.03)];
		const rot = steerX * 0.035;
		const c = Math.cos(rot);
		const s = Math.sin(rot);
		f.globalAlpha = alpha;
		for (let k = 0; k < 7; k++) {
			const sc = (B * z) / Math.pow(N, k);
			if (sc * W < 3) break;
			// screen = P + R(rot) * (img - VP) * sc
			f.setTransform(
				dpr * sc * c,
				dpr * sc * s,
				-dpr * sc * s,
				dpr * sc * c,
				dpr * (P[0] - sc * (c * VP[0] - s * VP[1])),
				dpr * (P[1] - sc * (s * VP[0] + c * VP[1])),
			);
			f.drawImage(k === 0 ? img : inner, 0, 0);
		}
		f.globalAlpha = 1;
		return P;
	};

	const render = () => {
		const dpr = surf.dpr;
		const [sx, sy, sw, sh] = sheet();
		// the wall, and the sheet resting on it
		f.setTransform(1, 0, 0, 1, 0, 0);
		f.fillStyle = WALL;
		f.fillRect(0, 0, frame.width, frame.height);
		f.setTransform(dpr, 0, 0, dpr, 0, 0);
		f.save();
		f.shadowColor = 'rgba(40,36,30,0.22)';
		f.shadowBlur = 22;
		f.shadowOffsetY = 6;
		f.fillStyle = PAPER;
		f.fillRect(sx, sy, sw, sh);
		f.restore();
		// the endless street happens inside the sheet
		f.save();
		f.beginPath();
		f.rect(sx, sy, sw, sh);
		f.clip();
		const z = Math.exp(lap);
		const P = street(z, 1);
		// the end of each lap fades into the start of the next, so the wrap can't be seen
		const w = smooth01((lap / LN - FADE_FROM) / (1 - FADE_FROM));
		if (w > 0) street(z / N, w);
		f.restore();

		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalCompositeOperation = 'source-over';
		ctx.globalAlpha = 1;
		ctx.drawImage(frame, 0, 0);

		// at speed, the charcoal smears out from the far end of the street
		const smear = reducedMotion ? 0 : clamp((speed - 0.45) / 2.2, 0, 0.7);
		if (smear > 0.01) {
			const px = P[0] * dpr;
			const py = P[1] * dpr;
			// 'darken' drags the charcoal out without greying the paper; it stays on the sheet
			ctx.save();
			ctx.beginPath();
			ctx.rect(sx * dpr, sy * dpr, sw * dpr, sh * dpr);
			ctx.clip();
			ctx.globalCompositeOperation = 'darken';
			const passes = 9;
			for (let i = 1; i <= passes; i++) {
				const k = 1 - i * 0.0055 * speed;
				ctx.globalAlpha = smear * (1 - i / (passes + 1));
				ctx.setTransform(k, 0, 0, k, px * (1 - k), py * (1 - k));
				ctx.drawImage(frame, 0, 0);
			}
			ctx.restore();
			ctx.globalCompositeOperation = 'source-over';
			ctx.globalAlpha = 1;
			ctx.setTransform(1, 0, 0, 1, 0, 0);
		}
	};

	// ------------------------------------------------------------------ input
	const aim = (cx: number, cy: number) => {
		aimX = clamp((cx - surf.width / 2) / (surf.width / 2), -1, 1);
		aimY = clamp((cy - surf.height / 2) / (surf.height / 2), -1, 1);
	};
	const onDown = (ev: PointerEvent) => {
		ev.preventDefault();
		started = true;
		held = true;
		speed = Math.min(maxSpeed, speed + PUSH);
		aim(ev.clientX, ev.clientY);
		try {
			canvas.setPointerCapture(ev.pointerId);
		} catch {
			/* fine */
		}
	};
	const onMove = (ev: PointerEvent) => aim(ev.clientX, ev.clientY);
	const onUp = () => {
		held = false;
	};
	const onKey = (ev: KeyboardEvent) => {
		if (ev.key !== 'ArrowUp' && ev.key !== 'Enter') return;
		ev.preventDefault();
		started = true;
		if (!ev.repeat) speed = Math.min(maxSpeed, speed + PUSH);
		held = true;
	};
	const onKeyUp = (ev: KeyboardEvent) => {
		if (ev.key === 'ArrowUp' || ev.key === 'Enter') held = false;
	};

	canvas.addEventListener('pointerdown', onDown);
	addEventListener('pointermove', onMove);
	addEventListener('pointerup', onUp);
	addEventListener('pointercancel', onUp);
	addEventListener('keydown', onKey);
	addEventListener('keyup', onKeyUp);
	canvas.style.cursor = 'pointer';

	// it starts rolling on its own after a moment, so it's clear this street goes somewhere
	const roll = window.setTimeout(() => (started = true), reducedMotion ? 0 : 900);

	if (import.meta.env.DEV)
		(window as any).__street = {
			get speed() { return speed; },
			set speed(v: number) { speed = v; },
			get lap() { return lap; },
			set lap(v: number) { lap = v; },
		};

	const stop = loop((dt) => {
		step(dt);
		render();
	});

	return () => {
		stop();
		clearTimeout(roll);
		canvas.removeEventListener('pointerdown', onDown);
		removeEventListener('pointermove', onMove);
		removeEventListener('pointerup', onUp);
		removeEventListener('pointercancel', onUp);
		removeEventListener('keydown', onKey);
		removeEventListener('keyup', onKeyUp);
		surf.destroy();
	};
}
