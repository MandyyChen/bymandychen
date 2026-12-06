// A collage: a meadow painting, a black butterfly cut from paper, a black square with a
// butterfly-shaped hole, a circuit board, thin white lines like traces, and a third
// meadow butterfly hiding on the circuit board at the bottom.
//
//  hover   pass near a butterfly and it lifts off the paper, flutters around the sheet
//          for a little while, and settles back where it was. The black one leaves meadow
//          behind; the meadow one leaves an empty hole in the black square;
//          the hidden one leaves the circuit board and garden it was lying on.
//          On a phone, tap near one.

import type { PieceContext } from '../../types';
import { createSurface, loop, type Surface } from '../../lib/surface';
import { type M, mul, translate, rotateAbout, setTransform } from '../../lib/affine';
import { loadJSON, loadSprite, hits, SHADOW_PAD, type Sprite, type Box } from '../../lib/sprites';

interface Manifest {
	width: number;
	height: number;
	ground: string;
	butterflies: { id: string; src: string; box: Box; center: [number, number] }[];
}

type State = 'home' | 'flying' | 'landing';

interface Butterfly {
	id: string;
	sprite: Sprite;
	home: [number, number];
	x: number;
	y: number;
	vx: number;
	vy: number;
	tilt: number;
	lift: number; // 0 flat on the paper .. 1 in the air
	phase: number; // wingbeat
	flap: number; // 1 wings open .. ~0.15 folded
	state: State;
	clock: number; // time in the current flight
	flight: number; // how long this flight lasts
	aim: [number, number]; // where it's drifting towards
	seed: number;
}

const WALL = '#e8e6e1';
const SHEET_W = 0.84;
const SHEET_H = 0.8;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, k: number) => a + (b - a) * k;

export async function mount({ root, reducedMotion, assetBase }: PieceContext) {
	const man = await loadJSON<Manifest>(`${assetBase}/manifest.json`);
	const [ground, ...sprites] = await Promise.all([
		loadSprite(assetBase, man.ground, [0, 0, man.width, man.height]),
		...man.butterflies.map((b) => loadSprite(assetBase, b.src, b.box, { shadow: true })),
	]);
	const W = man.width;
	const H = man.height;

	const flock: Butterfly[] = man.butterflies.map((b, i) => ({
		id: b.id,
		sprite: sprites[i],
		home: b.center,
		x: b.center[0],
		y: b.center[1],
		vx: 0,
		vy: 0,
		tilt: 0,
		lift: 0,
		phase: 0,
		flap: 1,
		state: 'home',
		clock: 0,
		flight: 6,
		aim: [b.center[0], b.center[1]],
		seed: i * 3.7 + 1.3,
	}));

	// ------------------------------------------------------------------ view
	let S = 1;
	let ox = 0;
	let oy = 0;
	const surf: Surface = createSurface(root, (s) => {
		S = Math.min((s.width * SHEET_W) / W, (s.height * SHEET_H) / H);
		ox = (s.width - W * S) / 2;
		oy = (s.height - H * S) / 2;
	});
	const { canvas, ctx } = surf;
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', 'a collage of a meadow, a circuit board and three paper butterflies; hover near a butterfly');
	const view = (): M => [S, 0, 0, S, ox, oy];
	const toArt = (cx: number, cy: number): [number, number] => [(cx - ox) / S, (cy - oy) / S];

	// ------------------------------------------------------------------ flight
	const rand = (b: Butterfly, k: number) => {
		const s = Math.sin(b.seed * 91.7 + k * 13.3) * 43758.5453;
		return s - Math.floor(s);
	};
	const newAim = (b: Butterfly) => {
		// somewhere over the sheet, wandering a little past its edges
		const k = b.clock * 3.1 + b.phase;
		b.aim = [W * (0.05 + 0.9 * rand(b, k)), H * (0.05 + 0.85 * rand(b, k + 1))];
	};
	const takeOff = (b: Butterfly, fromX: number, fromY: number) => {
		if (b.state !== 'home') return;
		b.state = 'flying';
		b.clock = 0;
		b.flight = reducedMotion ? 3.5 : 5 + rand(b, Date.now() % 100) * 3;
		// up and away from the hand
		const dx = b.x - fromX;
		const dy = b.y - fromY;
		const d = Math.hypot(dx, dy) || 1;
		b.vx = (dx / d) * 260;
		b.vy = (dy / d) * 260 - 220;
		newAim(b);
	};

	const step = (dt: number) => {
		for (const b of flock) {
			if (b.state === 'home') {
				b.lift = smooth(b.lift, 0, Math.min(1, dt * 6));
				b.flap = smooth(b.flap, 1, Math.min(1, dt * 8));
				b.tilt = smooth(b.tilt, 0, Math.min(1, dt * 6));
				continue;
			}
			b.clock += dt;
			b.lift = smooth(b.lift, 1, Math.min(1, dt * 5));
			const beat = reducedMotion ? 1.6 : 3.2; // wingbeats per second
			b.phase += dt * Math.PI * 2 * beat;
			// wings sweep between fully open and almost edge-on
			b.flap = 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(b.phase));

			if (b.state === 'flying') {
				if (Math.hypot(b.aim[0] - b.x, b.aim[1] - b.y) < 80 || rand(b, Math.floor(b.clock * 0.7)) < dt * 0.6) newAim(b);
				if (b.clock > b.flight) b.state = 'landing';
			}
			const [tx, ty] = b.state === 'landing' ? b.home : b.aim;
			const dx = tx - b.x;
			const dy = ty - b.y;
			const d = Math.hypot(dx, dy) || 1;
			const speed = b.state === 'landing' ? Math.min(320, d * 2.2) : 300;
			// steer, with a little flutter on top
			b.vx += ((dx / d) * speed - b.vx) * Math.min(1, dt * 1.6);
			b.vy += ((dy / d) * speed - b.vy) * Math.min(1, dt * 1.6);
			const wob = reducedMotion ? 0 : 1;
			b.vx += Math.sin(b.clock * 2.3 + b.seed) * 90 * dt * wob;
			b.vy += Math.sin(b.phase) * 160 * dt * wob; // it bobs with each wingbeat
			b.x += b.vx * dt;
			b.y += b.vy * dt;
			b.tilt = smooth(b.tilt, clamp(b.vx / 900, -0.45, 0.45), Math.min(1, dt * 4));

			if (b.state === 'landing' && d < 6) {
				b.state = 'home';
				b.x = b.home[0];
				b.y = b.home[1];
				b.vx = b.vy = 0;
			}
		}
	};

	// ------------------------------------------------------------------ drawing
	/** the butterfly's own transform: tilt, wingbeat across its body, a touch bigger when lifted */
	const pose = (b: Butterfly, flap: number): M => {
		const [cx, cy] = b.home;
		const grow = 1 + 0.06 * b.lift;
		const body: M = [flap * grow, 0, 0, grow, cx - flap * grow * cx, cy - grow * cy];
		return mul(translate(b.x - cx, b.y - cy), mul(rotateAbout(cx, cy, b.tilt), body));
	};

	const render = () => {
		const dpr = surf.dpr;
		const V = view();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		ctx.fillStyle = WALL;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		// the sheet on the wall
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.save();
		ctx.shadowColor = 'rgba(40,36,30,0.22)';
		ctx.shadowBlur = 22;
		ctx.shadowOffsetY = 6;
		ctx.fillStyle = '#f2f0ea';
		ctx.fillRect(ox, oy, W * S, H * S);
		ctx.restore();
		setTransform(ctx, V, dpr);
		ctx.drawImage(ground.img, 0, 0, W, H);

		// shadows first (they lag a beat behind the wings), then the butterflies
		for (const b of flock) {
			if (b.lift < 0.01) continue;
			const lagFlap = 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(b.phase - 0.5));
			const m = mul(V, mul(translate(26 * b.lift, 44 * b.lift), pose(b, b.state === 'home' ? b.flap : lagFlap)));
			setTransform(ctx, m, dpr);
			ctx.globalAlpha = 0.28 * b.lift;
			const [bx, by, bw, bh] = b.sprite.box;
			ctx.drawImage(b.sprite.shadow!, bx - SHADOW_PAD, by - SHADOW_PAD, bw + SHADOW_PAD * 2, bh + SHADOW_PAD * 2);
		}
		ctx.globalAlpha = 1;
		for (const b of flock) {
			setTransform(ctx, mul(V, pose(b, b.flap)), dpr);
			const [bx, by, bw, bh] = b.sprite.box;
			ctx.drawImage(b.sprite.img, bx, by, bw, bh);
		}
	};

	// ------------------------------------------------------------------ input
	const near = (b: Butterfly, ax: number, ay: number) => {
		const [, , bw, bh] = b.sprite.box;
		return hits(b.sprite, ax, ay) || Math.hypot(ax - b.x, ay - b.y) < Math.max(bw, bh) * 0.55;
	};
	const disturb = (cx: number, cy: number) => {
		const [ax, ay] = toArt(cx, cy);
		for (const b of flock) if (b.state === 'home' && near(b, ax, ay)) takeOff(b, ax, ay);
	};
	const onMove = (ev: PointerEvent) => {
		if (ev.pointerType === 'mouse') disturb(ev.clientX, ev.clientY);
	};
	const onDown = (ev: PointerEvent) => disturb(ev.clientX, ev.clientY);
	addEventListener('pointermove', onMove);
	canvas.addEventListener('pointerdown', onDown);

	if (import.meta.env.DEV)
		(window as any).__butterfly = {
			flock,
			takeOff: (id: string) => {
				const b = flock.find((f) => f.id === id);
				if (b) takeOff(b, b.x + 50, b.y + 80);
			},
		};

	const stop = loop((dt) => {
		step(dt);
		render();
	});

	return () => {
		stop();
		removeEventListener('pointermove', onMove);
		canvas.removeEventListener('pointerdown', onDown);
		surf.destroy();
	};
}
