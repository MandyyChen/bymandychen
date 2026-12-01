// A black-and-white paper collage: a white dancer between two black profiles.
// At rest it is exactly the photographed collage. Three things to find:
//
//  1. move    — she follows your hand. Each change of direction is a beat, your
//               pace is her tempo, and every beat leaves an echo of her pose that
//               flips figure and ground beneath it.
//  2. grab    — any part of her lifts off the paper; pose a limb, or pull her
//               and feel the paper joints spring back.
//  3. click   — click empty space and figure and ground trade places.
//
// (space is not ours: it belongs to the wall and moves to the next piece)

import type { PieceContext } from '../../types';
import { createSurface, loop, type Surface } from '../../lib/surface';
import { type M, mul, translate, rotateAbout, apply, invert, setTransform } from '../../lib/affine';
import { loadManifest, loadSprite, hits, SHADOW_PAD, type Sprite, type Manifest } from './assets';
import { Rhythm } from './rhythm';

const STEP = 1 / 120;
const WALL = '#e8e6e1';
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

interface Spec {
	k: number;
	c: number;
	lim: [number, number];
}
const SPECS: Record<string, Spec> = {
	torso: { k: 0, c: 0, lim: [0, 0] },
	head: { k: 95, c: 8.5, lim: [-0.7, 0.7] },
	'arm-upper': { k: 70, c: 7, lim: [-1.5, 0.95] },
	'arm-fore': { k: 60, c: 6, lim: [-1.8, 1.6] },
	'arm-out': { k: 70, c: 7, lim: [-1.2, 1.2] },
	'leg-left': { k: 110, c: 10, lim: [-0.75, 0.75] },
	'leg-right': { k: 110, c: 10, lim: [-0.75, 0.75] },
};
const DRAW_ORDER = ['leg-left', 'leg-right', 'arm-out', 'torso', 'head', 'arm-upper', 'arm-fore'];
// grabbing the hand moves the whole arm
const CHAINS: Record<string, string[]> = { 'arm-fore': ['arm-fore', 'arm-upper'] };

interface Joint {
	id: string;
	sprite: Sprite;
	pivot: [number, number];
	com: [number, number];
	parent: Joint | null;
	spec: Spec;
	theta: number;
	omega: number;
	dragTarget: number | null;
	lift: number; // 0 flat on the paper .. 1 held up
	world: M;
	p1: [number, number] | null;
	p2: [number, number] | null;
}

interface Echo {
	canvas: HTMLCanvasElement;
	x: number;
	y: number;
	w: number; // device px used
	h: number;
}

type Drag =
	| { kind: 'joint'; joint: Joint; chain: Joint[]; local: [number, number] }
	| { kind: 'body'; start: [number, number] };

export async function mount({ root, reducedMotion, assetBase }: PieceContext) {
	const man: Manifest = await loadManifest(assetBase);
	const [ground, ...rest] = await Promise.all([
		loadSprite(assetBase, man.ground_src, man.ground),
		...man.pieces.map((p) => loadSprite(assetBase, p.src, p.box)),
		...man.faces.map((f) => loadSprite(assetBase, f.src, f.box, false)),
		...man.tape.map((t) => loadSprite(assetBase, t.src, t.box, false)),
	]);
	const pieceSprites = rest.slice(0, man.pieces.length);
	// the faces and tape stay exactly where the collage has them
	const still = rest.slice(man.pieces.length);

	// ------------------------------------------------------------------ rig
	const joints = new Map<string, Joint>();
	man.pieces.forEach((p, i) => {
		const [x, y, w, h] = p.box;
		joints.set(p.id, {
			id: p.id,
			sprite: pieceSprites[i],
			pivot: p.pivot,
			com: [x + w / 2, y + h / 2],
			parent: null,
			spec: SPECS[p.id] ?? { k: 80, c: 8, lim: [-1, 1] },
			theta: 0,
			omega: 0,
			dragTarget: null,
			lift: 0,
			world: [1, 0, 0, 1, 0, 0],
			p1: null,
			p2: null,
		});
	});
	man.pieces.forEach((p) => {
		if (p.parent) joints.get(p.id)!.parent = joints.get(p.parent)!;
	});
	const torso = joints.get('torso')!;
	const limbs = [...joints.values()].filter((j) => j !== torso);
	const ordered = [torso, ...limbs.filter((j) => j.parent === torso), ...limbs.filter((j) => j.parent && j.parent !== torso)];
	const drawn = DRAW_ORDER.map((id) => joints.get(id)!).filter(Boolean);
	const H = torso.pivot;

	// her body is pinned to the sheet by its centre; it can be pulled and springs home
	const body = { x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0, lift: 0 };

	// ------------------------------------------------------------------ surface + view
	const [px0, py0, px1, py1] = man.paper;
	let S = 1;
	let O: [number, number] = [0, 0];
	let V: M = [1, 0, 0, 1, 0, 0];
	let Vinv: M = V;
	let wallTex: CanvasPattern | null = null;

	const surf: Surface = createSurface(root, (s) => {
		S = Math.min((s.width * 0.86) / (px1 - px0), (s.height * 0.8) / (py1 - py0));
		O = [s.width / 2 - (S * (px0 + px1)) / 2, s.height / 2 - (S * (py0 + py1)) / 2];
		V = [S, 0, 0, S, O[0], O[1]];
		Vinv = invert(V);
		wallTex = makeWallTexture(s.ctx);
	});
	const { canvas, ctx } = surf;
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', 'a paper collage of a dancer between two faces. move, grab, click.');

	// figure-ground flip: a warm-white layer in difference mode, opened as a circle
	const flip = document.createElement('div');
	flip.className = 'vt-flip';
	root.appendChild(flip);
	let inverted = false;
	const toggleFlip = (x: number, y: number) => {
		const r = Math.hypot(Math.max(x, surf.width - x), Math.max(y, surf.height - y)) + 20;
		flip.style.transition = 'none';
		flip.style.clipPath = `circle(${inverted ? r : 0}px at ${x}px ${y}px)`;
		void flip.offsetWidth;
		flip.style.transition = '';
		inverted = !inverted;
		flip.style.clipPath = `circle(${inverted ? r : 0}px at ${x}px ${y}px)`;
	};

	// ------------------------------------------------------------------ geometry
	const updateWorld = () => {
		torso.world = mul(translate(body.x, body.y), rotateAbout(H[0], H[1], body.a));
		for (const j of ordered) {
			if (j !== torso) j.world = mul(j.parent!.world, rotateAbout(j.pivot[0], j.pivot[1], j.theta));
		}
	};
	const extents = (): [number, number, number, number] => {
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const j of drawn) {
			const [bx, by, bw, bh] = j.sprite.box;
			for (const [cx, cy] of [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]]) {
				const [x, y] = apply(j.world, cx, cy);
				x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
			}
		}
		return [x0, y0, x1, y1];
	};

	// ------------------------------------------------------------------ echoes
	const MAX_ECHOES = reducedMotion ? 3 : 7;
	const echoes: Echo[] = [];
	const pool: HTMLCanvasElement[] = [];
	let echoDrain = 0;
	const stamp = () => {
		const ext = extents();
		if (!ext.every(Number.isFinite)) return;
		const pad = 4;
		// never larger than the screen: an echo is only ever seen on screen
		const x = Math.floor(clamp(O[0] + ext[0] * S - pad, -surf.width, surf.width * 2));
		const y = Math.floor(clamp(O[1] + ext[1] * S - pad, -surf.height, surf.height * 2));
		const w = Math.ceil(clamp((ext[2] - ext[0]) * S + pad * 2, 1, surf.width * 1.5));
		const h = Math.ceil(clamp((ext[3] - ext[1]) * S + pad * 2, 1, surf.height * 1.5));
		const dw = Math.ceil(w * surf.dpr);
		const dh = Math.ceil(h * surf.dpr);
		const c = (echoes.length >= MAX_ECHOES ? echoes.shift()!.canvas : pool.pop()) ?? document.createElement('canvas');
		if (c.width < dw || c.height < dh) {
			c.width = Math.max(c.width, dw);
			c.height = Math.max(c.height, dh);
		}
		const e = c.getContext('2d')!;
		e.setTransform(1, 0, 0, 1, 0, 0);
		e.clearRect(0, 0, c.width, c.height);
		const shift = translate(-x, -y);
		for (const j of drawn) {
			setTransform(e, mul(shift, mul(V, j.world)), surf.dpr);
			const [bx, by, bw, bh] = j.sprite.box;
			e.drawImage(j.sprite.white, bx, by, bw, bh);
		}
		echoes.push({ canvas: c, x, y, w: dw, h: dh });
		echoDrain = 0;
	};

	// ------------------------------------------------------------------ rhythm
	let side = 1;
	// same clock as event timestamps (seconds since page load)
	let clock = performance.now() / 1000;
	const rhythm = new Rhythm((strength) => {
		side = -side;
		body.vy -= 520 * strength;
		if (rhythm.energy > 0.28 && strength > 0.3) stamp();
	});

	// ------------------------------------------------------------------ physics
	let drag: Drag | null = null;
	let hover: Joint | null = null;
	let hand: [number, number] = [0, 0]; // art space
	let idle = 0;

	const step = (dt: number) => {
		clock += dt;
		idle += dt;
		rhythm.update(dt);
		const e = clamp(rhythm.energy, 0, 1.1);
		const kScale = clamp(0.45 / rhythm.tempo, 0.75, 2.2);

		// where is the hand relative to her? even a slow hand gets a glance
		const [hx, hy] = apply(torso.world, H[0], H[1]);
		const sx = O[0] + hx * S;
		const sy = O[1] + hy * S;
		const h = rhythm.seen ? clamp((sy - rhythm.y) / (surf.height * 0.35), -1, 1) : 0;
		const lx = rhythm.seen ? clamp((rhythm.x - sx) / (surf.width * 0.35), -1, 1) : 0;
		const notice = rhythm.seen && idle < 3 ? 1 : 0; // she watches while you're around
		const calm = (1 - clamp(e * 6, 0, 1)) * (reducedMotion ? 0 : 1);
		const pose: Record<string, number> = {
			head: (-side * 0.3 + lx * 0.12) * e + lx * 0.14 * notice + Math.sin(clock * 1.1 + 1) * 0.012 * calm,
			'arm-upper': (side * 0.4 - h * 0.35) * e - h * 0.08 * notice + Math.sin(clock * 0.9) * 0.012 * calm,
			'arm-fore': (side * 0.5 - h * 0.25) * e - h * 0.1 * notice,
			'arm-out': (-side * 0.45 - h * 0.4) * e - h * 0.1 * notice + Math.sin(clock * 1.3 + 2) * 0.012 * calm,
			'leg-left': side * 0.18 * e,
			'leg-right': side * 0.22 * e,
		};
		const lean = (side * 0.09 + lx * 0.07) * e + lx * 0.035 * notice;

		// ---- body: elastic pull while held, otherwise springs home
		let tx = 0, ty = 0, la = 0;
		if (drag?.kind === 'body') {
			const dx = hand[0] - drag.start[0];
			const dy = hand[1] - drag.start[1];
			const d = Math.hypot(dx, dy);
			const f = 190 / (190 + d); // the further you pull, the harder it pulls back
			tx = dx * f;
			ty = dy * f;
			la = clamp(dx / 700, -0.35, 0.35);
		}
		const held = drag?.kind === 'body';
		const k = held ? 520 : 260;
		const c = held ? 34 : 15;
		body.vx += ((tx - body.x) * k - body.vx * c) * dt;
		body.vy += ((ty - body.y) * k - body.vy * c) * dt;
		body.va += ((lean + la - body.a) * 150 - body.va * 13) * dt;
		body.x += body.vx * dt;
		body.y += body.vy * dt;
		body.a += body.va * dt;
		body.lift += ((held || hover === torso ? 1 : 0) - body.lift) * Math.min(1, dt * 12);

		// ---- joints
		updateWorld();
		for (const j of limbs) {
			const t = j.dragTarget ?? pose[j.id] ?? 0;
			const dragging = j.dragTarget !== null;
			const kk = dragging ? 650 : j.spec.k * kScale;
			const cc = dragging ? 42 : j.spec.c * Math.sqrt(kScale);
			// when the joint is shoved, the limb lags behind it
			const pw = apply(j.world, j.pivot[0], j.pivot[1]);
			let inert = 0;
			if (j.p1 && j.p2) {
				const ax = clamp((pw[0] - 2 * j.p1[0] + j.p2[0]) / (dt * dt), -40000, 40000);
				const ay = clamp((pw[1] - 2 * j.p1[1] + j.p2[1]) / (dt * dt), -40000, 40000);
				const cw = apply(j.world, j.com[0], j.com[1]);
				const rx = cw[0] - pw[0];
				const ry = cw[1] - pw[1];
				inert = (-(rx * ay - ry * ax) / (rx * rx + ry * ry + 1)) * 0.85;
			}
			j.p2 = j.p1;
			j.p1 = pw;
			j.omega += (kk * (t - j.theta) - cc * j.omega + inert) * dt;
			const [lo, hi] = j.spec.lim;
			if (j.theta < lo) j.omega += (lo - j.theta) * 500 * dt;
			if (j.theta > hi) j.omega += (hi - j.theta) * 500 * dt;
			j.omega = clamp(j.omega, -40, 40);
			j.theta = clamp(j.theta + j.omega * dt, lo * 1.3, hi * 1.3);
			const up = dragging || (drag?.kind === 'joint' && drag.chain.includes(j)) || (!drag && hover === j);
			j.lift += ((up ? 1 : 0) - j.lift) * Math.min(1, dt * 12);
		}
		updateWorld();

		// ---- echoes drain one by one once the dancing stops
		if (clock - rhythm.lastBeat > 0.9 && echoes.length) {
			echoDrain += dt;
			if (echoDrain > 0.17) {
				echoDrain = 0;
				pool.push(echoes.shift()!.canvas);
			}
		}
	};

	// if anything ever blows up numerically, quietly put her back together
	const sane = () => {
		const vals = [body.x, body.y, body.a, body.vx, body.vy, body.va];
		for (const j of limbs) vals.push(j.theta, j.omega);
		if (vals.every(Number.isFinite)) return;
		Object.assign(body, { x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0 });
		for (const j of limbs) Object.assign(j, { theta: 0, omega: 0, dragTarget: null, p1: null, p2: null });
		drag = null;
	};

	// ------------------------------------------------------------------ drawing
	const drawSprite = (s: Sprite, m: M) => {
		setTransform(ctx, mul(V, m), surf.dpr);
		const [bx, by, bw, bh] = s.box;
		ctx.drawImage(s.img, bx, by, bw, bh);
	};
	const drawShadow = (s: Sprite, m: M, lift: number) => {
		if (lift <= 0.01) return;
		setTransform(ctx, mul(translate(3 + 9 * lift, 5 + 13 * lift), mul(V, m)), surf.dpr);
		ctx.globalAlpha = 0.32 * lift;
		const [bx, by, bw, bh] = s.box;
		ctx.drawImage(s.shadow, bx - SHADOW_PAD, by - SHADOW_PAD, bw + SHADOW_PAD * 2, bh + SHADOW_PAD * 2);
		ctx.globalAlpha = 1;
	};

	const render = () => {
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.fillStyle = WALL;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		if (wallTex) {
			ctx.fillStyle = wallTex;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
		}
		const I: M = [1, 0, 0, 1, 0, 0];
		drawShadow(ground, I, 0.7);
		drawSprite(ground, I);
		const [faceL, faceR, ...tape] = still;
		drawSprite(faceL, I);
		drawSprite(faceR, I);

		// echoes flip whatever lies under them: black to white, white to black
		if (echoes.length) {
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.globalCompositeOperation = 'difference';
			const d = surf.dpr;
			for (const e of echoes) ctx.drawImage(e.canvas, 0, 0, e.w, e.h, e.x * d, e.y * d, e.w, e.h);
			ctx.globalCompositeOperation = 'source-over';
		}

		// a piece that's picked up casts a shadow; the body lifts everything with it
		const off = Math.hypot(body.x, body.y);
		const bodyLift = Math.max(body.lift * 0.8, clamp(off / 140, 0, 1) * 0.7);
		for (const j of drawn) drawShadow(j.sprite, j.world, Math.max(bodyLift, j.lift * 0.8));
		for (const j of drawn) drawSprite(j.sprite, j.world);
		for (const t of tape) drawSprite(t, I);
	};

	// ------------------------------------------------------------------ input
	const pick = (cx: number, cy: number): Joint | null => {
		const [ax, ay] = apply(Vinv, cx, cy);
		for (let i = drawn.length - 1; i >= 0; i--) {
			const j = drawn[i];
			const [lx, ly] = apply(invert(j.world), ax, ay);
			if (hits(j.sprite, lx, ly)) return j;
		}
		return null;
	};

	let downAt: [number, number, number] | null = null; // x, y, time of a press on empty space

	const onDown = (ev: PointerEvent) => {
		ev.preventDefault();
		idle = 0;
		hand = apply(Vinv, ev.clientX, ev.clientY);
		const j = pick(ev.clientX, ev.clientY);
		if (!j) {
			downAt = [ev.clientX, ev.clientY, ev.timeStamp];
			return;
		}
		try {
			canvas.setPointerCapture(ev.pointerId);
		} catch {
			/* pointer already gone */
		}
		if (j === torso) {
			drag = { kind: 'body', start: [hand[0] - body.x, hand[1] - body.y] };
		} else {
			const chain = (CHAINS[j.id] ?? [j.id]).map((id) => joints.get(id)!);
			drag = { kind: 'joint', joint: j, chain, local: apply(invert(j.world), hand[0], hand[1]) };
		}
		canvas.style.cursor = 'grabbing';
		moveDrag();
	};

	const moveDrag = () => {
		if (drag?.kind !== 'joint') return;
		// cyclic coordinate descent: turn each joint so the grabbed point meets the hand
		const saved = drag.chain.map((j) => j.theta);
		for (let it = 0; it < 3; it++) {
			for (const j of drag.chain) {
				const [px, py] = apply(j.world, j.pivot[0], j.pivot[1]);
				const [gx, gy] = apply(drag.joint.world, drag.local[0], drag.local[1]);
				let d = Math.atan2(hand[1] - py, hand[0] - px) - Math.atan2(gy - py, gx - px);
				d = Math.atan2(Math.sin(d), Math.cos(d));
				const [lo, hi] = j.spec.lim;
				j.theta = clamp(j.theta + d, lo * 1.25, hi * 1.25);
				updateWorld();
			}
		}
		drag.chain.forEach((j, i) => {
			j.dragTarget = j.theta;
			j.theta = saved[i];
		});
		updateWorld();
	};

	const onMove = (ev: PointerEvent) => {
		idle = 0;
		rhythm.move(ev.clientX, ev.clientY, ev.timeStamp / 1000);
		hand = apply(Vinv, ev.clientX, ev.clientY);
		if (drag) moveDrag();
		else if (ev.pointerType === 'mouse') {
			hover = pick(ev.clientX, ev.clientY);
			canvas.style.cursor = hover ? 'grab' : '';
		}
	};

	const onUp = (ev: PointerEvent) => {
		if (downAt && !drag) {
			// a click on empty space: figure and ground trade places
			const [x, y, t] = downAt;
			if (Math.hypot(ev.clientX - x, ev.clientY - y) < 8 && ev.timeStamp - t < 450) toggleFlip(x, y);
		}
		downAt = null;
		if (!drag) return;
		try {
			if (canvas.hasPointerCapture(ev.pointerId)) canvas.releasePointerCapture(ev.pointerId);
		} catch {
			/* fine */
		}
		if (drag.kind === 'joint') for (const j of drag.chain) j.dragTarget = null;
		drag = null;
		canvas.style.cursor = hover ? 'grab' : '';
	};

	const onLeave = () => {
		hover = null;
	};

	canvas.addEventListener('pointerdown', onDown);
	canvas.addEventListener('pointerleave', onLeave);
	addEventListener('pointermove', onMove);
	addEventListener('pointerup', onUp);
	addEventListener('pointercancel', onUp);

	// ------------------------------------------------------------------ run
	if (import.meta.env.DEV) (window as any).__vt = { echoes, rhythm, body, joints, toScreen: (x: number, y: number) => apply(V, x, y) };

	// a small stir soon after she appears, so it's clear she isn't a picture
	const stir = reducedMotion
		? 0
		: window.setTimeout(() => {
				if (rhythm.seen && idle < 1) return;
				side = -side;
				body.vy -= 260;
				joints.get('arm-out')!.omega -= 2.2;
				joints.get('head')!.omega += 1.6;
			}, 1600);

	let acc = 0;
	updateWorld();
	const stop = loop((dt, t) => {
		clock = t - acc;
		acc += dt;
		while (acc >= STEP) {
			step(STEP);
			acc -= STEP;
		}
		sane();
		render();
	});

	return () => {
		stop();
		clearTimeout(stir);
		canvas.removeEventListener('pointerdown', onDown);
		canvas.removeEventListener('pointerleave', onLeave);
		removeEventListener('pointermove', onMove);
		removeEventListener('pointerup', onUp);
		removeEventListener('pointercancel', onUp);
		flip.remove();
		surf.destroy();
	};
}

// faint plaster grain so the wall isn't a flat swatch
function makeWallTexture(ctx: CanvasRenderingContext2D) {
	const c = document.createElement('canvas');
	c.width = c.height = 160;
	const g = c.getContext('2d')!;
	const img = g.createImageData(160, 160);
	for (let i = 0; i < img.data.length; i += 4) {
		const n = Math.random();
		const dark = n < 0.012;
		img.data[i] = img.data[i + 1] = img.data[i + 2] = dark ? 90 : n < 0.5 ? 0 : 255;
		img.data[i + 3] = dark ? 40 : Math.floor(Math.random() * 9);
	}
	g.putImageData(img, 0, 0);
	return ctx.createPattern(c, 'repeat');
}
