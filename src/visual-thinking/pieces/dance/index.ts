// A black-and-white paper collage: a white dancer between two black profiles.
//
// At rest it is exactly the photographed collage. Everything else is found by play:
//  - move the pointer and she dances to it: each change of direction is a beat,
//    your pace is her tempo, a loop drawn in the air spins her
//  - every beat leaves an echo of her pose that flips figure and ground beneath it
//  - grab an arm, a leg, her head and pose her; let go and the paper joints spring back
//  - the masking tape peels; with her feet un-taped she can be pulled off the sheet,
//    thrown, dropped, and will keep dancing on the floor; bring her home and she sticks
//  - the two faces nod along once the dancing gets going, and can be nudged
//  - double-tap empty space (or press space) and the whole world inverts
//  - any other key is a beat

import type { ExperienceContext } from '../../types';
import { createSurface, loop, type Surface } from '../../lib/surface';
import { type M, mul, translate, rotateAbout, apply, invert, setTransform } from '../../lib/affine';
import { loadManifest, loadSprite, hits, SHADOW_PAD, type Sprite, type Manifest } from './assets';
import { Rhythm } from './rhythm';

const TAU = Math.PI * 2;
const G = 2600; // art px / s²
const STEP = 1 / 120;
const WALL = '#e8e6e1';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrapTau = (a: number) => a - Math.round(a / TAU) * TAU;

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
	target: number;
	dragTarget: number | null;
	world: M;
	p1: [number, number] | null;
	p2: [number, number] | null;
}

interface Body {
	x: number;
	y: number;
	a: number;
	vx: number;
	vy: number;
	va: number;
}

type TapeState = 'stuck' | 'peel' | 'held' | 'fall';
interface Tape extends Body {
	id: string;
	sprite: Sprite;
	c: [number, number];
	state: TapeState;
	seed: number;
	grabLocal: [number, number];
	grabStart: [number, number];
}

interface Face {
	sprite: Sprite;
	pivot: [number, number];
	dir: 1 | -1;
	a: number;
	va: number;
	drag: { start: number; a0: number } | null;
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
	| { kind: 'root'; local: [number, number]; start: [number, number] }
	| { kind: 'tape'; tape: Tape }
	| { kind: 'face'; face: Face };

export async function mount({ root, reducedMotion, assetBase }: ExperienceContext) {
	const man: Manifest = await loadManifest(assetBase);
	const [ground, ...rest] = await Promise.all([
		loadSprite(assetBase, man.ground_src, man.ground),
		...man.pieces.map((p) => loadSprite(assetBase, p.src, p.box)),
		...man.faces.map((f) => loadSprite(assetBase, f.src, f.box, false)),
		...man.tape.map((t) => loadSprite(assetBase, t.src, t.box)),
	]);
	const pieceSprites = rest.slice(0, man.pieces.length);
	const faceSprites = rest.slice(man.pieces.length, man.pieces.length + man.faces.length);
	const tapeSprites = rest.slice(man.pieces.length + man.faces.length);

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
			target: 0,
			dragTarget: null,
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
	// parents before children
	const ordered = [torso, ...limbs.filter((j) => j.parent === torso), ...limbs.filter((j) => j.parent && j.parent !== torso)];
	const drawn = DRAW_ORDER.map((id) => joints.get(id)!).filter(Boolean);
	const H = torso.pivot; // dancer's home anchor

	const dancer: Body & {
		mode: 'pinned' | 'held' | 'free';
		tethered: boolean;
		spin: number;
		onFloor: boolean;
		grab: [number, number];
		hand: [number, number];
		handV: [number, number];
	} = {
		x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0,
		mode: 'pinned', tethered: true, spin: 0, onFloor: false,
		grab: [0, 0], hand: [0, 0], handV: [0, 0],
	};

	// ------------------------------------------------------------------ sheet, faces, tape
	const [px0, py0, px1, py1] = man.paper;
	const sheet = { a: 0, va: 0, tx: 0, ty: 0, pivot: [(px0 + px1) / 2, py0] as [number, number], target: 0 };
	const sheetM = (): M => mul(translate(sheet.tx, sheet.ty), rotateAbout(sheet.pivot[0], sheet.pivot[1], sheet.a));
	const moveSheetPivot = (p: [number, number]) => {
		// keep the sheet exactly where it is while changing what it hangs from
		const c = Math.cos(sheet.a);
		const s = Math.sin(sheet.a);
		const dx = sheet.pivot[0] - p[0];
		const dy = sheet.pivot[1] - p[1];
		sheet.tx += dx - (c * dx - s * dy);
		sheet.ty += dy - (s * dx + c * dy);
		sheet.pivot = p;
	};

	const faces: Face[] = man.faces.map((f, i) => ({
		sprite: faceSprites[i],
		pivot: f.pivot,
		dir: f.pivot[0] < man.width / 2 ? 1 : -1,
		a: 0,
		va: 0,
		drag: null,
	}));
	let groove = 0; // how into it the audience is

	const tapes: Tape[] = man.tape.map((t, i) => ({
		id: t.id,
		sprite: tapeSprites[i],
		c: [t.box[0] + t.box[2] / 2, t.box[1] + t.box[3] / 2],
		state: 'stuck',
		seed: i * 2.7 + 1,
		x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0,
		grabLocal: [0, 0],
		grabStart: [0, 0],
	}));
	const tapeOn = (id: string) => tapes.some((t) => t.id === id && (t.state === 'stuck' || t.state === 'peel'));
	const tapeWorld = (t: Tape): M => {
		const own = mul(translate(t.x, t.y), rotateAbout(t.c[0], t.c[1], t.a));
		return t.state === 'stuck' || t.state === 'peel' ? mul(sheetM(), own) : own;
	};
	const restSheet = () => {
		const top = tapeOn('tape-top');
		const bottom = tapeOn('tape-bottom');
		const tb = tapes.find((t) => t.id === 'tape-bottom')!;
		const tt = tapes.find((t) => t.id === 'tape-top')!;
		if (top && bottom) { moveSheetPivot([tt.c[0], tt.c[1]]); sheet.target = 0; }
		else if (bottom) { moveSheetPivot([tb.c[0], tb.c[1]]); sheet.target = 0.024; }
		else if (top) { moveSheetPivot([tt.c[0], tt.c[1]]); sheet.target = -0.013; }
		else { moveSheetPivot([(px0 + px1) / 2, py0]); sheet.target = 0.03; }
		if (!bottom) dancer.tethered = false;
	};

	// ------------------------------------------------------------------ surface + view
	let S = 1;
	let O: [number, number] = [0, 0];
	let V: M = [1, 0, 0, 1, 0, 0];
	let Vinv: M = V;
	let floorY = 0;
	let wallL = 0;
	let wallR = 0;
	let wallTex: CanvasPattern | null = null;

	const surf: Surface = createSurface(root, (s) => {
		const pw = px1 - px0;
		const ph = py1 - py0;
		S = Math.min((s.width * 0.86) / pw, (s.height * 0.8) / ph);
		O = [s.width / 2 - (S * (px0 + px1)) / 2, s.height * 0.47 - (S * (py0 + py1)) / 2];
		V = [S, 0, 0, S, O[0], O[1]];
		Vinv = invert(V);
		floorY = (s.height - O[1]) / S - 6 / S;
		wallL = -O[0] / S;
		wallR = (s.width - O[0]) / S;
		wallTex = makeWallTexture(s.ctx);
	});
	const { canvas, ctx } = surf;
	canvas.setAttribute('aria-label', 'a paper collage of a dancer between two faces — move, drag, tap');
	canvas.setAttribute('role', 'img');

	// figure-ground flip: a white layer in difference mode, opened as a circle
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

	// ------------------------------------------------------------------ echoes
	const MAX_ECHOES = reducedMotion ? 3 : 7;
	const echoes: Echo[] = [];
	const pool: HTMLCanvasElement[] = [];
	let echoDrain = 0;
	const stamp = () => {
		const ext = extents();
		const pad = 4;
		if (!ext.every(Number.isFinite)) return;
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
	const burst: number[] = []; // times for queued stamps (spins)

	// ------------------------------------------------------------------ rhythm
	let side = 1;
	// same clock as event timestamps (seconds since page load)
	let clock = performance.now() / 1000;
	let handA: [number, number] = [0, 0];
	const rhythm = new Rhythm({
		beat(strength) {
			side = -side;
			if (dancer.mode === 'pinned') dancer.vy -= 520 * strength;
			else if (dancer.onFloor && dancer.mode === 'free') {
				dancer.vy = -(700 + 900 * Math.min(1, strength));
				dancer.va += side * 1.2;
			}
			groove = Math.min(1, groove + 0.09 * strength);
			for (const f of faces) if (!f.drag) f.va -= f.dir * 0.22 * groove * strength;
			if (!tapeOn('tape-top') || !tapeOn('tape-bottom')) sheet.va += 0.012 * side * strength;
			if (rhythm.energy > 0.28 && strength > 0.3) stamp();
		},
		spin(dir) {
			if (dancer.mode === 'pinned') dancer.spin += dir * TAU;
			else dancer.va += dir * 15;
			if (!reducedMotion) for (let i = 1; i <= 6; i++) burst.push(clock + i * 0.055);
		},
	});

	// ------------------------------------------------------------------ geometry helpers
	const updateWorld = () => {
		const base: M = dancer.mode === 'pinned' ? sheetM() : [1, 0, 0, 1, 0, 0];
		torso.world = mul(base, mul(translate(dancer.x, dancer.y), rotateAbout(H[0], H[1], dancer.a)));
		for (const j of ordered) {
			if (j === torso) continue;
			j.world = mul(j.parent!.world, rotateAbout(j.pivot[0], j.pivot[1], j.theta));
		}
	};
	/** dancer bounding box in art-world: [x0, y0, x1, y1] */
	const extents = (): [number, number, number, number] => {
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const j of drawn) {
			const [bx, by, bw, bh] = j.sprite.box;
			for (const [cx, cy] of [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]]) {
				const [x, y] = apply(j.world, cx, cy);
				if (x < x0) x0 = x;
				if (y < y0) y0 = y;
				if (x > x1) x1 = x;
				if (y > y1) y1 = y;
			}
		}
		return [x0, y0, x1, y1];
	};
	const bodyExtents = (m: M, box: [number, number, number, number]) => {
		const [bx, by, bw, bh] = box;
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const [cx, cy] of [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]]) {
			const [x, y] = apply(m, cx, cy);
			x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
		}
		return [x0, y0, x1, y1];
	};
	const toArt = (cx: number, cy: number) => apply(Vinv, cx, cy);

	// rigid body held at a point under gravity: the hand pulls, the rest swings
	const holdBody = (b: Body, c: [number, number], local: [number, number], target: [number, number], handA: [number, number], dt: number, inertia: number) => {
		const cs = Math.cos(b.a);
		const sn = Math.sin(b.a);
		const lx = local[0] - c[0];
		const ly = local[1] - c[1];
		const gx = c[0] + cs * lx - sn * ly + b.x;
		const gy = c[1] + sn * lx + cs * ly + b.y;
		b.vx += ((target[0] - gx) * 900 - b.vx * 55) * dt;
		b.vy += ((target[1] - gy) * 900 - b.vy * 55) * dt;
		const rx = c[0] + b.x - gx;
		const ry = c[1] + b.y - gy;
		const tq = rx * (G - handA[1]) + ry * handA[0];
		b.va += (tq / (rx * rx + ry * ry + inertia) - b.va * 3.5) * dt;
	};

	// ------------------------------------------------------------------ physics
	const step = (dt: number) => {
		clock += dt;
		rhythm.update(dt);
		handA = [handA[0] * Math.exp(-dt * 8), handA[1] * Math.exp(-dt * 8)];
		const e = clamp(rhythm.energy, 0, 1.1);
		const kScale = clamp(0.45 / rhythm.tempo, 0.75, 2.2);

		// where is she on screen, relative to the hand?
		const [hx, hy] = apply(torso.world, H[0], H[1]);
		const sx = O[0] + hx * S;
		const sy = O[1] + hy * S;
		const h = rhythm.seen ? clamp((sy - rhythm.y) / (surf.height * 0.35), -1, 1) : 0;
		const lx = rhythm.seen ? clamp((rhythm.x - sx) / (surf.width * 0.35), -1, 1) : 0;
		const breathe = (1 - clamp(e * 6, 0, 1)) * (reducedMotion ? 0 : 1);
		const pose: Record<string, number> = {
			head: (-side * 0.3 + lx * 0.12) * e + Math.sin(clock * 1.1 + 1) * 0.012 * breathe,
			'arm-upper': (side * 0.4 - h * 0.35) * e + Math.sin(clock * 0.9) * 0.01 * breathe,
			'arm-fore': (side * 0.5 - h * 0.25) * e,
			'arm-out': (-side * 0.45 - h * 0.4) * e + Math.sin(clock * 1.3 + 2) * 0.01 * breathe,
			'leg-left': side * 0.18 * e,
			'leg-right': side * 0.22 * e,
		};
		const lean = (side * 0.09 + lx * 0.07) * e;

		// ---- root
		if (dancer.mode === 'pinned') {
			let tx = 0, ty = 0, la = 0;
			if (drag?.kind === 'root') {
				const sl = apply(invert(sheetM()), dancer.hand[0], dancer.hand[1]);
				const dx = sl[0] - drag.start[0];
				const dy = sl[1] - drag.start[1];
				const d = Math.hypot(dx, dy);
				const L = 170;
				const f = dancer.tethered ? L / (L + d) : 0.75;
				tx = dx * f;
				ty = dy * f;
				la = clamp(dx / 700, -0.35, 0.35);
				if (!dancer.tethered && d > 120) unpin();
			}
			if (dancer.mode === 'pinned') {
				const k = drag?.kind === 'root' ? 520 : 260;
				const c = drag?.kind === 'root' ? 34 : 15;
				dancer.vx += ((tx - dancer.x) * k - dancer.vx * c) * dt;
				dancer.vy += ((ty - dancer.y) * k - dancer.vy * c) * dt;
				dancer.va += ((dancer.spin + lean + la - dancer.a) * 150 - dancer.va * 13) * dt;
			}
		}
		if (dancer.mode === 'held') {
			holdBody(dancer, H, dancer.grab, dancer.hand, handA, dt, 60000);
		} else if (dancer.mode === 'free') {
			dancer.vy += G * dt;
			dancer.vx *= Math.exp(-dt * 0.4);
			dancer.vy *= Math.exp(-dt * 0.4);
			dancer.va *= Math.exp(-dt * (dancer.onFloor ? 4 : 0.6));
			if (dancer.onFloor) {
				// a dancer lands on her feet
				dancer.va += (-wrapTau(dancer.a) * 45 + lean * 30) * dt;
			}
		}
		dancer.x += dancer.vx * dt;
		dancer.y += dancer.vy * dt;
		dancer.a += dancer.va * dt;
		if (dancer.mode === 'pinned' && dancer.spin !== 0 && Math.abs(dancer.a - dancer.spin) < 0.08) {
			dancer.a -= dancer.spin;
			dancer.spin = 0;
		}

		// ---- joints
		updateWorld();
		for (const j of limbs) {
			const t = j.dragTarget ?? pose[j.id] ?? 0;
			const k = j.dragTarget !== null ? 650 : j.spec.k * kScale;
			const c = j.dragTarget !== null ? 42 : j.spec.c * Math.sqrt(kScale);
			// inertia: when the joint is shoved, the limb lags behind it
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
			j.omega += (k * (t - j.theta) - c * j.omega + inert) * dt;
			const [lo, hi] = j.spec.lim;
			if (j.theta < lo) j.omega += (lo - j.theta) * 500 * dt;
			if (j.theta > hi) j.omega += (hi - j.theta) * 500 * dt;
			j.omega = clamp(j.omega, -40, 40);
			j.theta = clamp(j.theta + j.omega * dt, lo * 1.3, hi * 1.3);
		}
		updateWorld();

		// ---- collisions for a loose dancer
		if (dancer.mode !== 'pinned') {
			const [x0, , x1, y1] = extents();
			dancer.onFloor = false;
			if (y1 > floorY) {
				dancer.y -= y1 - floorY;
				if (dancer.vy > 0) dancer.vy *= -0.22;
				dancer.vx *= Math.exp(-dt * 6);
				dancer.onFloor = true;
			}
			if (x0 < wallL) { dancer.x += wallL - x0; dancer.vx = Math.abs(dancer.vx) * 0.5; }
			if (x1 > wallR) { dancer.x -= x1 - wallR; dancer.vx = -Math.abs(dancer.vx) * 0.5; }
			updateWorld();
		}

		// ---- sheet
		sheet.va += ((sheet.target - sheet.a) * 30 - sheet.va * 3.2) * dt;
		sheet.a += sheet.va * dt;

		// ---- faces: they watch her, and nod when it gets good
		groove *= Math.exp(-dt * 0.12);
		const below = clamp((sy - (O[1] + H[1] * S)) / (surf.height * 0.4), -1, 1);
		const watch = below * (dancer.mode === 'pinned' ? 0.012 : 0.05);
		for (const f of faces) {
			const target = f.dir * watch;
			if (!f.drag) {
				f.va += ((target - f.a) * 40 - f.va * 4.5) * dt;
				f.a += f.va * dt;
			}
		}

		// ---- tape
		for (const t of tapes) {
			if (t.state === 'peel') {
				const sl = apply(invert(sheetM()), pointer[0], pointer[1]);
				const dx = sl[0] - t.grabStart[0];
				const dy = sl[1] - t.grabStart[1];
				const d = Math.hypot(dx, dy);
				t.x += (dx * 0.3 - t.x) * Math.min(1, dt * 30);
				t.y += (dy * 0.3 - t.y) * Math.min(1, dt * 30);
				const rx = t.grabStart[0] - t.c[0];
				const ry = t.grabStart[1] - t.c[1];
				const want = clamp((rx * dy - ry * dx) / (rx * rx + ry * ry + 1) * 0.9, -0.3, 0.3);
				t.a += (want - t.a) * Math.min(1, dt * 30);
				if (d > 90) detachTape(t);
			} else if (t.state === 'held') {
				holdBody(t, t.c, t.grabLocal, pointer, handA, dt, 30000);
				t.x += t.vx * dt;
				t.y += t.vy * dt;
				t.a += t.va * dt;
			} else if (t.state === 'fall') {
				t.vy += G * 0.6 * dt;
				t.vx += Math.sin(clock * 4.3 + t.seed) * 650 * dt;
				t.va += Math.sin(clock * 3.1 + t.seed) * 7 * dt;
				t.vx *= Math.exp(-dt * 1.6);
				t.vy *= Math.exp(-dt * 2.2);
				t.va *= Math.exp(-dt * 1.5);
				t.x += t.vx * dt;
				t.y += t.vy * dt;
				t.a += t.va * dt;
				const [bx0, , bx1, by1] = bodyExtents(tapeWorld(t), t.sprite.box);
				if (by1 > floorY) {
					t.y -= by1 - floorY;
					t.vy *= -0.1;
					t.vx *= Math.exp(-dt * 10);
					// settle flat
					const flat = Math.round(t.a / Math.PI) * Math.PI;
					t.va += ((flat - t.a) * 30 - t.va * 6) * dt;
				}
				if (bx0 < wallL) { t.x += wallL - bx0; t.vx = Math.abs(t.vx) * 0.4; }
				if (bx1 > wallR) { t.x -= bx1 - wallR; t.vx = -Math.abs(t.vx) * 0.4; }
			}
		}

		// ---- echoes drain one by one once the dancing stops
		while (burst.length && burst[0] <= clock) {
			burst.shift();
			stamp();
		}
		if (clock - rhythm.lastBeat > 0.9 && !burst.length && echoes.length) {
			echoDrain += dt;
			if (echoDrain > 0.17) {
				echoDrain = 0;
				pool.push(echoes.shift()!.canvas);
			}
		}
	};

	// if anything ever blows up numerically, quietly put her back together
	const sane = () => {
		const vals = [dancer.x, dancer.y, dancer.a, dancer.vx, dancer.vy, dancer.va, sheet.a, sheet.va];
		for (const j of limbs) vals.push(j.theta, j.omega);
		if (vals.every(Number.isFinite) && Math.abs(dancer.x) < 1e5 && Math.abs(dancer.y) < 1e5) return;
		Object.assign(dancer, { x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0, spin: 0, mode: 'pinned' });
		for (const j of limbs) Object.assign(j, { theta: 0, omega: 0, dragTarget: null, p1: null, p2: null });
		Object.assign(sheet, { a: 0, va: 0 });
		drag = null;
	};

	const unpin = () => {
		// bake the sheet's tilt into her, so nothing jumps
		const sm = sheetM();
		const [wx, wy] = apply(sm, H[0] + dancer.x, H[1] + dancer.y);
		dancer.x = wx - H[0];
		dancer.y = wy - H[1];
		dancer.a += sheet.a;
		dancer.spin = 0;
		dancer.mode = 'held';
		const inv = invert(mul(translate(dancer.x, dancer.y), rotateAbout(H[0], H[1], dancer.a)));
		dancer.grab = apply(inv, dancer.hand[0], dancer.hand[1]);
		for (const j of joints.values()) { j.p1 = null; j.p2 = null; }
	};

	const detachTape = (t: Tape) => {
		const W = tapeWorld(t);
		const [wx, wy] = apply(W, t.c[0], t.c[1]);
		t.a += sheet.a;
		t.x = wx - t.c[0];
		t.y = wy - t.c[1];
		t.vx = t.vy = t.va = 0;
		const inv = invert(mul(translate(t.x, t.y), rotateAbout(t.c[0], t.c[1], t.a)));
		t.grabLocal = apply(inv, pointer[0], pointer[1]);
		t.state = 'held';
		restSheet();
		sheet.va += t.id === 'tape-top' ? 0.05 : -0.03;
		canvas.style.cursor = 'grabbing';
	};

	// ------------------------------------------------------------------ drawing
	const wallFill = () => {
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalCompositeOperation = 'source-over';
		ctx.globalAlpha = 1;
		ctx.fillStyle = WALL;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		if (wallTex) {
			ctx.fillStyle = wallTex;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
		}
	};

	const drawSprite = (s: Sprite, m: M) => {
		setTransform(ctx, mul(V, m), surf.dpr);
		const [bx, by, bw, bh] = s.box;
		ctx.drawImage(s.img, bx, by, bw, bh);
	};
	const drawShadow = (s: Sprite, m: M, ox: number, oy: number, alpha: number) => {
		if (alpha <= 0.01) return;
		setTransform(ctx, mul(translate(ox, oy), mul(V, m)), surf.dpr);
		ctx.globalAlpha = alpha;
		const [bx, by, bw, bh] = s.box;
		ctx.drawImage(s.shadow, bx - SHADOW_PAD, by - SHADOW_PAD, bw + SHADOW_PAD * 2, bh + SHADOW_PAD * 2);
		ctx.globalAlpha = 1;
	};

	const drawDancer = () => {
		const off = Math.hypot(dancer.x, dancer.y);
		const lift = dancer.mode === 'pinned' ? clamp(off / 140, 0, 1) * 0.7 + (drag?.kind === 'root' ? 0.25 : 0) : dancer.onFloor ? 0.55 : 1;
		if (lift > 0.01) {
			for (const j of drawn) drawShadow(j.sprite, j.world, 3 + 9 * lift, 5 + 14 * lift, 0.34 * lift);
		}
		for (const j of drawn) drawSprite(j.sprite, j.world);
	};

	const render = () => {
		wallFill();
		const sm = sheetM();
		drawShadow(ground, sm, 2, 4, 0.22);
		drawSprite(ground, sm);

		// the watchers, kept inside their sheet
		ctx.save();
		setTransform(ctx, mul(V, sm), surf.dpr);
		ctx.beginPath();
		ctx.rect(px0, py0, px1 - px0, py1 - py0);
		ctx.clip();
		for (const f of faces) {
			const fm = mul(sm, rotateAbout(f.pivot[0], f.pivot[1], f.a));
			setTransform(ctx, mul(V, fm), surf.dpr);
			const [bx, by, bw, bh] = f.sprite.box;
			ctx.drawImage(f.sprite.img, bx, by, bw, bh);
		}
		ctx.restore();

		// echoes flip whatever lies under them: black to white, white to black
		if (echoes.length) {
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.globalCompositeOperation = 'difference';
			const d = surf.dpr;
			for (const e of echoes) ctx.drawImage(e.canvas, 0, 0, e.w, e.h, e.x * d, e.y * d, e.w, e.h);
			ctx.globalCompositeOperation = 'source-over';
		}

		const stuck = tapes.filter((t) => t.state === 'stuck' || t.state === 'peel');
		const loose = tapes.filter((t) => !(t.state === 'stuck' || t.state === 'peel'));
		const drawTape = (t: Tape) => {
			const m = tapeWorld(t);
			const lifted = t.state === 'stuck' ? 0 : t.state === 'peel' ? 0.5 : 1;
			drawShadow(t.sprite, m, 2 + 6 * lifted, 3 + 9 * lifted, 0.12 + 0.18 * lifted);
			drawSprite(t.sprite, m);
		};
		if (dancer.mode === 'pinned') {
			drawDancer();
			stuck.forEach(drawTape);
		} else {
			stuck.forEach(drawTape);
			drawDancer();
		}
		loose.forEach(drawTape);
	};

	// ------------------------------------------------------------------ input
	let drag: Drag | null = null;
	let pointer: [number, number] = [0, 0]; // art-world
	let lastHand: [number, number] = [0, 0];
	let lastHandT = 0;
	let tapTime = 0;
	let tapAt: [number, number] = [0, 0];

	const pick = (cx: number, cy: number): Drag | null => {
		const [ax, ay] = toArt(cx, cy);
		const onTape = (t: Tape) => {
			const [lx, ly] = apply(invert(tapeWorld(t)), ax, ay);
			return hits(t.sprite, lx, ly);
		};
		const onDancer = (): Drag | null => {
			for (let i = drawn.length - 1; i >= 0; i--) {
				const j = drawn[i];
				const local = apply(invert(j.world), ax, ay);
				if (!hits(j.sprite, local[0], local[1])) continue;
				if (j === torso) {
					const sl = apply(invert(sheetM()), ax, ay);
					return { kind: 'root', local, start: sl };
				}
				const chain = (CHAINS[j.id] ?? [j.id]).map((id) => joints.get(id)!);
				return { kind: 'joint', joint: j, chain, local };
			}
			return null;
		};
		const loose = tapes.filter((t) => t.state === 'held' || t.state === 'fall');
		for (let i = loose.length - 1; i >= 0; i--) if (onTape(loose[i])) return { kind: 'tape', tape: loose[i] };
		const stuck = tapes.filter((t) => t.state === 'stuck');
		if (dancer.mode === 'pinned') {
			for (const t of stuck) if (onTape(t)) return { kind: 'tape', tape: t };
			const d = onDancer();
			if (d) return d;
		} else {
			const d = onDancer();
			if (d) return d;
			for (const t of stuck) if (onTape(t)) return { kind: 'tape', tape: t };
		}
		const sl = apply(invert(sheetM()), ax, ay);
		if (sl[0] > px0 && sl[0] < px1 && sl[1] > py0 && sl[1] < py1) {
			for (const f of faces) {
				const local = apply(invert(rotateAbout(f.pivot[0], f.pivot[1], f.a)), sl[0], sl[1]);
				if (hits(f.sprite, local[0], local[1])) return { kind: 'face', face: f };
			}
		}
		return null;
	};

	const angleAt = (f: Face) => {
		const [wx, wy] = apply(sheetM(), f.pivot[0], f.pivot[1]);
		return Math.atan2(pointer[1] - wy, pointer[0] - wx);
	};

	const onDown = (ev: PointerEvent) => {
		ev.preventDefault();
		const now = ev.timeStamp / 1000;
		pointer = toArt(ev.clientX, ev.clientY);
		dancer.hand = pointer;
		lastHand = pointer;
		lastHandT = now;
		dancer.handV = [0, 0];
		const hit = pick(ev.clientX, ev.clientY);
		if (!hit) {
			// double tap on nothing: the world turns inside out
			if (now - tapTime < 0.32 && Math.hypot(ev.clientX - tapAt[0], ev.clientY - tapAt[1]) < 40) {
				toggleFlip(ev.clientX, ev.clientY);
				tapTime = 0;
			} else {
				tapTime = now;
				tapAt = [ev.clientX, ev.clientY];
			}
			return;
		}
		try {
			canvas.setPointerCapture(ev.pointerId);
		} catch {
			/* pointer already gone */
		}
		drag = hit;
		canvas.style.cursor = 'grabbing';
		if (hit.kind === 'root' && dancer.mode !== 'pinned') {
			dancer.mode = 'held';
			const inv = invert(mul(translate(dancer.x, dancer.y), rotateAbout(H[0], H[1], dancer.a)));
			dancer.grab = apply(inv, pointer[0], pointer[1]);
		} else if (hit.kind === 'tape') {
			const t = hit.tape;
			if (t.state === 'stuck') {
				t.state = 'peel';
				t.grabStart = apply(invert(sheetM()), pointer[0], pointer[1]);
			} else {
				t.state = 'held';
				const inv = invert(mul(translate(t.x, t.y), rotateAbout(t.c[0], t.c[1], t.a)));
				t.grabLocal = apply(inv, pointer[0], pointer[1]);
			}
		} else if (hit.kind === 'face') {
			hit.face.drag = { start: angleAt(hit.face), a0: hit.face.a };
		}
		moveDrag();
	};

	const moveDrag = () => {
		if (!drag) return;
		if (drag.kind === 'joint') {
			// cyclic coordinate descent: turn each joint so the grabbed point meets the hand
			const saved = drag.chain.map((j) => j.theta);
			for (let it = 0; it < 3; it++) {
				for (const j of drag.chain) {
					const [px, py] = apply(j.world, j.pivot[0], j.pivot[1]);
					const [gx, gy] = apply(drag.joint.world, drag.local[0], drag.local[1]);
					let d = Math.atan2(pointer[1] - py, pointer[0] - px) - Math.atan2(gy - py, gx - px);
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
		} else if (drag.kind === 'face') {
			const f = drag.face;
			let d = angleAt(f) - f.drag!.start;
			d = Math.atan2(Math.sin(d), Math.cos(d));
			f.a = f.drag!.a0 + 0.13 * Math.tanh(d / 0.13);
		}
	};

	const onMove = (ev: PointerEvent) => {
		const now = ev.timeStamp / 1000;
		rhythm.move(ev.clientX, ev.clientY, now);
		pointer = toArt(ev.clientX, ev.clientY);
		const dt = Math.max(0.008, now - lastHandT);
		const vx = (pointer[0] - lastHand[0]) / dt;
		const vy = (pointer[1] - lastHand[1]) / dt;
		const k = Math.min(1, dt * 18);
		const ax = (vx - dancer.handV[0]) / dt;
		const ay = (vy - dancer.handV[1]) / dt;
		dancer.handV = [dancer.handV[0] + (vx - dancer.handV[0]) * k, dancer.handV[1] + (vy - dancer.handV[1]) * k];
		handA = [clamp(ax * 0.15, -20000, 20000), clamp(ay * 0.15, -20000, 20000)];
		lastHand = pointer;
		lastHandT = now;
		dancer.hand = pointer;
		if (drag) moveDrag();
		else if (ev.pointerType === 'mouse') canvas.style.cursor = pick(ev.clientX, ev.clientY) ? 'grab' : '';
	};

	const onUp = (ev: PointerEvent) => {
		if (!drag) return;
		try {
			if (canvas.hasPointerCapture(ev.pointerId)) canvas.releasePointerCapture(ev.pointerId);
		} catch {
			/* fine */
		}
		if (drag.kind === 'joint') {
			for (const j of drag.chain) j.dragTarget = null;
		} else if (drag.kind === 'root' && dancer.mode === 'held') {
			const near = Math.hypot(dancer.x, dancer.y) < 90 && Math.abs(wrapTau(dancer.a)) < 0.6;
			if (near) {
				// pressed back into place: she sticks
				dancer.mode = 'pinned';
				dancer.a = wrapTau(dancer.a) - sheet.a;
				dancer.spin = 0;
				dancer.va *= 0.3;
				for (const j of joints.values()) { j.p1 = null; j.p2 = null; }
			} else {
				dancer.mode = 'free';
				dancer.vx = clamp(dancer.vx, -5000, 5000);
				dancer.vy = clamp(dancer.vy, -5000, 5000);
			}
		} else if (drag.kind === 'tape') {
			const t = drag.tape;
			if (t.state === 'peel') t.state = 'stuck';
			else if (t.state === 'held') {
				t.state = 'fall';
				t.vx = clamp(dancer.handV[0], -3000, 3000);
				t.vy = clamp(dancer.handV[1], -3000, 3000);
			}
			if (t.state === 'stuck') { t.x = 0; t.y = 0; t.a = 0; }
		} else if (drag.kind === 'face') {
			drag.face.drag = null;
		}
		drag = null;
		canvas.style.cursor = '';
	};

	const onKey = (ev: KeyboardEvent) => {
		if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat) return;
		if (ev.key === ' ') {
			ev.preventDefault();
			const [x, y] = rhythm.seen ? [rhythm.x, rhythm.y] : [surf.width / 2, surf.height / 2];
			toggleFlip(x, y);
		} else if (ev.key.length === 1 || ev.key === 'Enter') {
			rhythm.accent(performance.now() / 1000, 0.75);
		}
	};

	canvas.addEventListener('pointerdown', onDown);
	addEventListener('pointermove', onMove);
	addEventListener('pointerup', onUp);
	addEventListener('pointercancel', onUp);
	addEventListener('keydown', onKey);

	// ------------------------------------------------------------------ run
	if (import.meta.env.DEV) (window as any).__vt = { echoes, rhythm, dancer, joints, tapes, faces, sheet, toScreen: (x: number, y: number) => apply(V, x, y) };
	let acc = 0;
	updateWorld();
	const stop = loop((dt, t) => {
		clock = t - acc;
		dancer.handV = [dancer.handV[0] * Math.exp(-dt * 6), dancer.handV[1] * Math.exp(-dt * 6)];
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
		canvas.removeEventListener('pointerdown', onDown);
		removeEventListener('pointermove', onMove);
		removeEventListener('pointerup', onUp);
		removeEventListener('pointercancel', onUp);
		removeEventListener('keydown', onKey);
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
