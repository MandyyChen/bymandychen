// Four little painted rooms on a white board, joined by stairs and a wire:
// the red room with the table, the blue bathroom, the stairs outside, the yellow bedroom.
// It reads like a day, so it is one, and someone lives it: a little stick figure,
// brushed in black gouache like the rest of the board.
//
//  move     ← → walk, ↑ jumps (↑↑ in the air for a double jump). On a phone: hold to the
//           left or right of him to walk, tap to jump. The day follows where he is:
//           morning at the table, noon in the bathroom, golden hour outside, night in bed.
//           The room he's in lights up.
//  wait     left alone for a few seconds he has coffee at the table, sits on the
//           bathroom blocks, waves at the sky outside, and dances in the bedroom.
//  look     scroll or drag to look around the board; the view comes back to him.
//  click    a room's light switches on or off.

import type { PieceContext } from '../../types';
import { createSurface, loop, type Surface } from '../../lib/surface';
import { type M, mul, apply, invert, setTransform } from '../../lib/affine';
import { loadJSON, loadSprite, hits, SHADOW_PAD, type Sprite, type Box } from '../../lib/sprites';
import { Walker, type Floor, type Emote } from './walker';

interface Manifest {
	width: number;
	height: number;
	board: [number, number, number, number];
	ground: Box;
	ground_src: string;
	rooms: { id: string; box: Box; src: string; sky: string; wire: number }[];
	wire: [number, number][];
}

interface Room {
	id: string;
	sprite: Sprite;
	sky: HTMLImageElement;
	warm: HTMLCanvasElement; // the room under a warm bulb
	tint: HTMLCanvasElement; // sky colour, shaped like its windows
	outside: HTMLCanvasElement; // sky under the world's light: windows of a lit room stay dark at night
	center: [number, number];
	on: boolean;
	lit: number;
	lift: number;
}

const WALL = '#e8e6e1';
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, k: number) => a + (b - a) * k;

// [time, colour] — what the whole world is multiplied by, and what the sky outside the windows is
// (the sky is multiplied by the world too, so its night colour is lighter than it looks)
const AMBIENT: [number, string][] = [
	[0.0, '#d6bfcb'], [0.1, '#fff0df'], [0.32, '#ffffff'], [0.56, '#fff6e9'],
	[0.7, '#ffd8a4'], [0.8, '#a991bb'], [0.9, '#4c5479'], [1.0, '#3a4266'],
];
const SKY: [number, string][] = [
	[0.0, '#f2b3a2'], [0.1, '#fff0dc'], [0.32, '#ffffff'], [0.56, '#fff2de'],
	[0.7, '#ffbb6e'], [0.8, '#d98fb4'], [0.9, '#8790c9'], [1.0, '#7480bd'],
];
const SUNRISE = 0.03;
const SUNSET = 0.79;

// how much of the night still shows through a lit room's windows. The outdoor
// stairs are all "window", so a light there has to win over the dark.
const NIGHT_THROUGH_LIT: Record<string, number> = { outside: 0.25 };

// where the stick figure can stand (art px, traced on the flattened board):
// the room floors, the three white steps, and the bottom of the board
const FLOORS: Floor[] = [
	{ x0: 340, x1: 1060, y: 1080 }, // red room
	{ x0: 1185, x1: 1855, y: 1595 }, // blue room
	{ x0: 1176, x1: 1262, y: 1622 }, // steps
	{ x0: 1035, x1: 1200, y: 1722 },
	{ x0: 936, x1: 1095, y: 1870 },
	{ x0: 315, x1: 1080, y: 2334 }, // outside
	{ x0: 880, x1: 1830, y: 3135 }, // yellow room
	{ x0: 110, x1: 2000, y: 3250 }, // the board's bottom edge
	// stepping stones back up: the bedroom's roof and two of the green circuit pieces
	{ x0: 995, x1: 1940, y: 2600 }, // yellow room roof
	{ x0: 1165, x1: 1320, y: 2214 }, // small circuit piece
	{ x0: 1235, x1: 1470, y: 1965 }, // long circuit piece
];
// what he does when left alone in each room for a few seconds
const EMOTE_AFTER = 5;
const EMOTES: Record<string, Emote> = {
	red: { kind: 'coffee', x: 905, face: -1 }, // at the table
	blue: { kind: 'sit', x: 1745, face: -1, seat: 92 }, // on the stack of white blocks
	outside: { kind: 'wave', face: 1 }, // at the sky
	yellow: { kind: 'dance' },
};
const DAY_FROM = FLOORS[0].y;
const DAY_TO = FLOORS[6].y;

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const ramp = (stops: [number, string][], t: number): [number, number, number] => {
	let i = 0;
	while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
	const [t0, c0] = stops[i];
	const [t1, c1] = stops[i + 1];
	const k = clamp((t - t0) / (t1 - t0), 0, 1);
	const a = hex(c0);
	const b = hex(c1);
	return [0, 1, 2].map((j) => Math.round(a[j] + (b[j] - a[j]) * k)) as [number, number, number];
};
const css = (c: number[]) => `rgb(${c[0]},${c[1]},${c[2]})`;

export async function mount({ root, reducedMotion, assetBase }: PieceContext) {
	const man = await loadJSON<Manifest>(`${assetBase}/manifest.json`);
	const loadImg = (src: string) =>
		new Promise<HTMLImageElement>((res, rej) => {
			const i = new Image();
			i.onload = () => res(i);
			i.onerror = rej;
			i.src = `${assetBase}/${src}`;
		});
	const [ground, roomSprites, skies, brush] = await Promise.all([
		loadSprite(assetBase, man.ground_src, man.ground, { shadow: true }),
		Promise.all(man.rooms.map((r) => loadSprite(assetBase, r.src, r.box, { shadow: true }))),
		Promise.all(man.rooms.map((r) => loadImg(r.sky))),
		loadImg('gouache.webp'),
	]);


	// ------------------------------------------------------------------ rooms
	const rooms: Room[] = man.rooms.map((r, i) => {
		const [, , w, h] = r.box;
		const sprite = roomSprites[i];
		const warm = document.createElement('canvas');
		warm.width = w;
		warm.height = h;
		const g = warm.getContext('2d')!;
		g.drawImage(sprite.img, 0, 0);
		g.globalCompositeOperation = 'multiply';
		g.fillStyle = '#ffd6a0';
		g.fillRect(0, 0, w, h);
		g.globalCompositeOperation = 'destination-in';
		g.drawImage(sprite.img, 0, 0);
		const half = () => {
			const c = document.createElement('canvas');
			c.width = Math.ceil(w / 2);
			c.height = Math.ceil(h / 2);
			return c;
		};
		const tint = half();
		const outside = half();
		return {
			id: r.id,
			sprite,
			sky: skies[i],
			warm,
			tint,
			outside,
			center: [r.box[0] + w / 2, r.box[1] + h / 2],
			on: false,
			lit: 0,
			lift: 0,
		};
	});
	const fill = (c: HTMLCanvasElement, sky: HTMLImageElement, colour: string) => {
		const g = c.getContext('2d')!;
		g.globalCompositeOperation = 'source-over';
		g.clearRect(0, 0, c.width, c.height);
		g.fillStyle = colour;
		g.fillRect(0, 0, c.width, c.height);
		g.globalCompositeOperation = 'destination-in';
		g.drawImage(sky, 0, 0, c.width, c.height);
	};
	let tintFor = '';
	const retint = (sky: number[], amb: number[]) => {
		const key = css(sky) + css(amb);
		if (key === tintFor) return;
		tintFor = key;
		const both = css(sky.map((v, i) => (v * amb[i]) / 255));
		for (const r of rooms) {
			fill(r.tint, r.sky, css(sky));
			fill(r.outside, r.sky, both);
		}
	};

	// ------------------------------------------------------------------ view
	// everything on the board, including the red room's flap hanging over its top edge
	const cx0 = Math.min(man.board[0], ...man.rooms.map((r) => r.box[0]));
	const cy0 = Math.min(man.board[1], ...man.rooms.map((r) => r.box[1]));
	const cx1 = Math.max(man.board[2], ...man.rooms.map((r) => r.box[0] + r.box[2]));
	const cy1 = Math.max(man.board[3], ...man.rooms.map((r) => r.box[1] + r.box[3]));
	let S = 1;
	let ox = 0;
	let oy0 = 0;
	let pan = 0; // how far the camera can travel down the board, css px

	const surf: Surface = createSurface(root, (s) => {
		const cw = cx1 - cx0;
		const ch = cy1 - cy0;
		// tall enough that you walk down it, never wider than the screen
		S = Math.min((s.width * 0.9) / cw, (s.height * 1.75) / ch);
		const margin = s.height * 0.08;
		ox = s.width / 2 - (S * (cx0 + cx1)) / 2;
		const tall = ch * S + margin * 2;
		if (tall <= s.height) {
			pan = 0;
			oy0 = s.height / 2 - (S * (cy0 + cy1)) / 2;
		} else {
			pan = tall - s.height;
			oy0 = margin - S * cy0;
		}
	});
	const { canvas, ctx } = surf;
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', 'four small painted rooms on a board with a little figure living in them. arrow keys or tap to move him.');

	// ------------------------------------------------------------------ time
	let t = 0; // the day, 0 dawn .. 1 night; it starts just before sunrise and comes up to him
	let goal = 0;
	let cam = 0; // how far down the board the view is, css px (0..pan)
	let peek = 0; // looking around, on top of following him
	const view = (): M => [S, 0, 0, S, ox, oy0 - cam];


	// the little person: their day follows where they are, and their room lights up
	const walker = new Walker(950, FLOORS[0].y, brush);
	let home: Room | null = null;
	const roomOf = (x: number, y: number) =>
		rooms.find((r) => {
			const [bx, by, bw, bh] = r.sprite.box;
			return x > bx && x < bx + bw && y > by && y < by + bh;
		}) ?? null;

	const step = (dt: number) => {
		walker.step(dt, FLOORS, 130, 1985);
		if (!walker.emote && walker.still > EMOTE_AFTER) {
			const r = roomOf(walker.x, walker.y - 60);
			if (r && EMOTES[r.id]) walker.emote = EMOTES[r.id];
		}
		// the day is wherever he is
		goal = 0.1 + 0.9 * clamp((walker.y - DAY_FROM) / (DAY_TO - DAY_FROM), 0, 1);
		if (walker.moved) {
			const here = walker.grounded ? roomOf(walker.x, walker.y - 60) : home;
			if (here !== home) {
				if (home) home.on = false;
				if (here) here.on = true;
				home = here;
			}
		}
		t = smooth(t, goal, Math.min(1, dt * 1.6));

		// the view keeps him a little below the middle; looking around drifts back once he moves
		const follow = clamp(oy0 + (walker.y - 100) * S - surf.height * 0.58, 0, pan);
		if (!walker.grounded || Math.abs(walker.vx) > 30) peek *= Math.exp(-dt * 2.5);
		peek = clamp(peek, -follow, pan - follow);
		cam = smooth(cam, follow + peek, Math.min(1, dt * 5));

		for (const r of rooms) {
			r.lit = smooth(r.lit, r.on ? 1 : 0, Math.min(1, dt * (r.on ? 3 : 5)));
			r.lift = smooth(r.lift, r === hover ? 1 : 0, Math.min(1, dt * 12));
		}
	};

	// ------------------------------------------------------------------ drawing
	const draw = (img: CanvasImageSource, box: Box, m: M) => {
		setTransform(ctx, m, surf.dpr);
		ctx.drawImage(img, box[0], box[1], box[2], box[3]);
	};
	const lifted = (r: Room, V: M): M => {
		const s = 1 + 0.014 * r.lift;
		const [x, y] = r.center;
		return mul(V, [s, 0, 0, s, x - s * x, y - s * y]);
	};

	const render = () => {
		const V = view();
		ctx.globalCompositeOperation = 'source-over';
		ctx.globalAlpha = 1;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.fillStyle = WALL;
		ctx.fillRect(0, 0, canvas.width, canvas.height);

		// the board on the wall
		const gs = ground.shadow!;
		ctx.globalAlpha = 0.2;
		draw(gs, [ground.box[0] - SHADOW_PAD + 6, ground.box[1] - SHADOW_PAD + 10, ground.box[2] + SHADOW_PAD * 2, ground.box[3] + SHADOW_PAD * 2], V);
		ctx.globalAlpha = 1;
		draw(ground.img, ground.box, V);

		// sun shadows: long and low at either end of the day, short at noon
		const p = (t - SUNRISE) / (SUNSET - SUNRISE);
		if (p > 0 && p < 1) {
			const elev = Math.sin(Math.PI * p);
			const len = 26 + 120 * (1 - elev);
			const dx = Math.cos(Math.PI * p) * len;
			const dy = 16 + 0.3 * len;
			ctx.globalAlpha = 0.34 * Math.min(1, elev * 4);
			for (const r of rooms) {
				const [bx, by, bw, bh] = r.sprite.box;
				draw(r.sprite.shadow!, [bx - SHADOW_PAD + dx, by - SHADOW_PAD + dy, bw + SHADOW_PAD * 2, bh + SHADOW_PAD * 2], V);
			}
			ctx.globalAlpha = 1;
		}

		// the rooms; the one under the hand lifts a little off the board
		for (const r of rooms) {
			if (r.lift > 0.01) {
				const [bx, by, bw, bh] = r.sprite.box;
				ctx.globalAlpha = 0.25 * r.lift;
				draw(r.sprite.shadow!, [bx - SHADOW_PAD + 4, by - SHADOW_PAD + 10, bw + SHADOW_PAD * 2, bh + SHADOW_PAD * 2], V);
				ctx.globalAlpha = 1;
			}
			draw(r.sprite.img, r.sprite.box, lifted(r, V));
		}

		// what's outside the windows follows the sky
		const amb = ramp(AMBIENT, t);
		retint(ramp(SKY, t), amb);
		ctx.globalCompositeOperation = 'multiply';
		for (const r of rooms) draw(r.tint, r.sprite.box, lifted(r, V));

		// daylight over everything
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.fillStyle = css(amb);
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		const dark = clamp((0.95 - (0.299 * amb[0] + 0.587 * amb[1] + 0.114 * amb[2]) / 255) / 0.62, 0, 1);

		// rooms with their light on, and the light they spill onto the board
		ctx.globalCompositeOperation = 'source-over';
		for (const r of rooms) {
			if (r.lit < 0.01) continue;
			ctx.globalAlpha = Math.min(1, r.lit * (0.18 + 0.8 * dark) * (r.id in NIGHT_THROUGH_LIT ? 1.25 : 1));
			draw(r.warm, r.sprite.box, lifted(r, V));
			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = 'multiply';
			ctx.globalAlpha = NIGHT_THROUGH_LIT[r.id] ?? 1;
			draw(r.outside, r.sprite.box, lifted(r, V));
			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = 'source-over';
		}
		ctx.globalCompositeOperation = 'lighter';
		for (const r of rooms) {
			if (r.lit < 0.01) continue;
			const [x, y] = apply(V, r.center[0], r.center[1]);
			const rad = Math.max(r.sprite.box[2], r.sprite.box[3]) * S * 0.9;
			ctx.setTransform(surf.dpr, 0, 0, surf.dpr, 0, 0);
			const g = ctx.createRadialGradient(x, y, rad * 0.25, x, y, rad);
			g.addColorStop(0, `rgba(255,186,105,${0.26 * r.lit * dark})`);
			g.addColorStop(1, 'rgba(255,186,105,0)');
			ctx.fillStyle = g;
			ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
		}

		ctx.globalCompositeOperation = 'source-over';

		// drawn over the night, like the lit rooms. On a small screen the whole board is
		// tiny, so he's drawn bigger (around his feet) to stay findable: looks only, same physics
		const k = clamp(64 / (205 * S), 1, 2.2);
		walker.draw(ctx, mul(V, [k, 0, 0, k, walker.x * (1 - k), walker.y * (1 - k)]), surf.dpr);
	};

	// ------------------------------------------------------------------ input
	let hover: Room | null = null;
	const roomAt = (cx: number, cy: number): Room | null => {
		const [ax, ay] = apply(invert(view()), cx, cy);
		for (let i = rooms.length - 1; i >= 0; i--) if (hits(rooms[i].sprite, ax, ay)) return rooms[i];
		return null;
	};

	const look = (px: number) => {
		peek += px;
	};

	// mouse: click a room for its light, drag the board to look around.
	// touch: hold to one side of him to walk that way, tap to jump, drag up/down to look.
	let press: {
		id: number;
		touch: boolean;
		x: number;
		y: number;
		lastY: number;
		at: number;
		room: Room | null;
		mode: 'undecided' | 'walk' | 'look';
		dir: string | null;
	} | null = null;

	const sideOfHim = (cx: number) => {
		const [hx] = apply(view(), walker.x, walker.y);
		return cx < hx ? 'ArrowLeft' : 'ArrowRight';
	};

	const onDown = (ev: PointerEvent) => {
		ev.preventDefault();
		const touch = ev.pointerType !== 'mouse';
		press = {
			id: ev.pointerId,
			touch,
			x: ev.clientX,
			y: ev.clientY,
			lastY: ev.clientY,
			at: ev.timeStamp,
			room: touch ? null : roomAt(ev.clientX, ev.clientY),
			mode: 'undecided',
			dir: null,
		};
		try {
			canvas.setPointerCapture(ev.pointerId);
		} catch {
			/* fine */
		}
	};
	const onMove = (ev: PointerEvent) => {
		if (press && ev.pointerId === press.id) {
			const dx = ev.clientX - press.x;
			const dy = ev.clientY - press.y;
			if (press.mode === 'undecided' && Math.hypot(dx, dy) > 12) {
				press.mode = Math.abs(dy) > Math.abs(dx) * 1.2 || !press.touch ? 'look' : 'walk';
			}
			if (press.mode === 'look') look(-(ev.clientY - press.lastY));
			if (press.mode === 'walk' && press.touch) {
				const dir = sideOfHim(ev.clientX);
				if (dir !== press.dir) {
					if (press.dir) walker.key(press.dir, false);
					walker.key(dir, true);
					press.dir = dir;
				}
			}
			press.lastY = ev.clientY;
			return;
		}
		if (ev.pointerType !== 'mouse') return;
		hover = roomAt(ev.clientX, ev.clientY);
		canvas.style.cursor = hover ? 'pointer' : '';
	};
	const onUp = (ev: PointerEvent) => {
		if (!press || ev.pointerId !== press.id) return;
		if (press.dir) walker.key(press.dir, false);
		const quick = press.mode === 'undecided' && ev.timeStamp - press.at < 260;
		if (press.touch && quick) {
			walker.key('ArrowUp', true);
			walker.key('ArrowUp', false);
		} else if (!press.touch && press.mode === 'undecided') {
			const r = press.room;
			if (r && roomAt(ev.clientX, ev.clientY) === r) r.on = !r.on;
		}
		press = null;
	};
	// a held finger that hasn't moved starts walking after a moment
	const holdTimer = window.setInterval(() => {
		if (press && press.touch && press.mode === 'undecided' && performance.now() - press.at > 220) {
			press.mode = 'walk';
			press.dir = sideOfHim(press.x);
			walker.key(press.dir, true);
		}
	}, 50);

	const onWheel = (ev: WheelEvent) => {
		ev.preventDefault();
		const px = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaMode === 2 ? ev.deltaY * surf.height : ev.deltaY;
		look(px);
	};
	const onKey = (ev: KeyboardEvent) => {
		if (walker.key(ev.key, true)) ev.preventDefault();
		else if (ev.key === 'ArrowDown' || ev.key === 'PageDown') look(surf.height * 0.4);
		else if (ev.key === 'PageUp') look(-surf.height * 0.4);
		else return;
		ev.preventDefault();
	};
	const onKeyUp = (ev: KeyboardEvent) => {
		walker.key(ev.key, false);
	};

	canvas.addEventListener('pointerdown', onDown);
	addEventListener('pointermove', onMove);
	addEventListener('pointerup', onUp);
	addEventListener('pointercancel', onUp);
	canvas.addEventListener('wheel', onWheel, { passive: false });
	addEventListener('keydown', onKey);
	addEventListener('keyup', onKeyUp);
	const onLeave = () => {
		hover = null;
	};
	canvas.addEventListener('pointerleave', onLeave);

	if (import.meta.env.DEV) (window as any).__rooms = { rooms, walker, get t() { return t; }, get cam() { return cam; }, toScreen: (x: number, y: number) => apply(view(), x, y) };

	// a little hop soon after he appears: he's someone, and he can move
	const hello = reducedMotion
		? 0
		: window.setTimeout(() => {
				if (!walker.moved) walker.hop();
			}, 1500);

	cam = clamp(oy0 + (walker.y - 100) * S - surf.height * 0.58, 0, pan);
	const stop = loop((dt) => {
		step(dt);
		render();
	});

	return () => {
		stop();
		clearTimeout(hello);
		clearInterval(holdTimer);
		canvas.removeEventListener('pointerdown', onDown);
		removeEventListener('pointermove', onMove);
		removeEventListener('pointerup', onUp);
		removeEventListener('pointercancel', onUp);
		canvas.removeEventListener('wheel', onWheel);
		removeEventListener('keydown', onKey);
		removeEventListener('keyup', onKeyUp);
		canvas.removeEventListener('pointerleave', onLeave);
		surf.destroy();
	};
}

