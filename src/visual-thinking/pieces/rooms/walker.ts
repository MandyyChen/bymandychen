// A little pink stick figure who lives in the diorama, painted in gouache like
// everything else on the board. ← → walk, ↑ jumps (twice in the air).
// Floors are one-way: you land on them from above and can walk off their edge.
// Left alone in a room for a while, he does that room's thing (see Emote).
// (An experiment: delete this file and its few uses in index.ts to go back.)

export interface Floor {
	x0: number;
	x1: number;
	y: number;
}

/** what he gets up to when left alone; `x` is where he goes to do it, `face` which way he looks */
export interface Emote {
	kind: 'coffee' | 'sit' | 'wave' | 'dance';
	x?: number;
	face?: 1 | -1;
	/** for sitting: how high the seat is above the floor */
	seat?: number;
}

type P = [number, number];
interface Pose {
	hip: P;
	neck: P;
	head: P;
	legs: [P, P][]; // knee, foot
	arms: [P, P][]; // elbow, hand
	cup?: P;
}

const G = 4200; // art px / s²
const WALK = 540;
const JUMP = 1560; // one jump clears ~290 art px, a double jump ~580
const H = 205; // figure height, art px
const HEAD = H * 0.11;

// gouache: a bright pink body, streaked lighter and darker, on a cut-paper edge
const PAINT = '#ee4b86';
const LIGHT = '#f77fa6';
const DEEP = '#cf336c';
const PAPER = '#f3eee3';

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * (3 - 2 * k);

export class Walker {
	x: number;
	y: number; // feet
	vx = 0;
	vy = 0;
	face: 1 | -1 = 1;
	grounded = true;
	moved = false;
	/** seconds standing still with no keys down */
	still = 0;
	emote: Emote | null = null;
	private jumps = 2;
	private left = false;
	private right = false;
	private stride = 0;
	private clock = 0;
	private settle = 0; // 0 → 1 as he eases into an emote
	private canvas = document.createElement('canvas');
	private texture: CanvasPattern | null = null;

	constructor(x: number, y: number, brush?: HTMLImageElement) {
		this.x = x;
		this.y = y;
		if (brush) this.texture = this.canvas.getContext('2d')!.createPattern(brush, 'repeat');
	}

	/** returns true if the key was ours */
	key(key: string, down: boolean) {
		if (key === 'ArrowLeft') this.left = down;
		else if (key === 'ArrowRight') this.right = down;
		else if (key === 'ArrowUp') {
			if (down && this.jumps > 0) {
				this.vy = -JUMP;
				this.grounded = false;
				this.jumps--;
			}
		} else return false;
		if (down) {
			this.moved = true;
			this.emote = null;
			this.still = 0;
			this.settle = 0;
		}
		return true;
	}

	step(dt: number, floors: Floor[], minX: number, maxX: number) {
		this.clock += dt;
		let want = (this.right ? 1 : 0) - (this.left ? 1 : 0);
		// walking over to where the emote happens
		const goTo = this.emote?.x;
		let arrived = true;
		if (!want && goTo !== undefined && this.grounded && Math.abs(goTo - this.x) > 8) {
			want = Math.sign(goTo - this.x);
			arrived = false;
		}
		const speed = arrived ? WALK : WALK * 0.55;
		if (want) this.face = want > 0 ? 1 : -1;
		else if (this.emote?.face && arrived) this.face = this.emote.face;
		this.vx += (want * speed - this.vx) * Math.min(1, dt * (this.grounded ? 14 : 4));

		const prevY = this.y;
		this.vy += G * dt;
		this.x = Math.min(maxX, Math.max(minX, this.x + this.vx * dt));
		this.y += this.vy * dt;

		this.grounded = false;
		if (this.vy >= 0) {
			for (const f of floors) {
				if (this.x >= f.x0 && this.x <= f.x1 && prevY <= f.y + 1 && this.y >= f.y) {
					this.y = f.y;
					this.vy = 0;
					this.grounded = true;
					this.jumps = 2;
					break;
				}
			}
		}
		if (this.grounded) this.stride += (Math.abs(this.vx) * dt) / 55;
		const resting = this.grounded && !this.left && !this.right && Math.abs(this.vx) < 15;
		this.still = resting ? this.still + dt : 0;
		this.settle = this.emote && arrived && resting ? Math.min(1, this.settle + dt * 2.5) : 0;
	}

	// ------------------------------------------------------------------ poses
	private pose(): Pose {
		const { x, y, face: f, clock: c } = this;
		const moving = this.grounded && Math.abs(this.vx) > 40;
		const swing = moving ? Math.sin(this.stride) : 0;
		const bob = moving ? Math.abs(Math.cos(this.stride)) * 6 : Math.sin(c * 2) * 1.5;
		const lean = (this.vx / WALK) * 0.08 * H * 0.3;

		// standing / walking / mid-air
		const hipY = y - H * 0.46 - bob;
		const neckY = y - H * 0.84 - bob;
		const hip: P = [x + lean * 0.3, hipY];
		const neck: P = [x + lean, neckY];
		const sh: P = [neck[0], neck[1] + 12];
		const air = !this.grounded;
		const legFeet: [number, number][] = air ? [[-18, -26], [20, -34]] : [[swing * 30, 0], [-swing * 30, 0]];
		const legs = legFeet.map(([fx, lift]): [P, P] => [
			[x + fx * 0.5 + f * 6, (hipY + y + lift) / 2],
			[x + fx, y + lift],
		]);
		const hands: [number, number][] = air ? [[-40, -46], [40, -46]] : [[-swing * 26 - 6, 52], [swing * 26 + 6, 52]];
		const arms = hands.map(([hx, hy]): [P, P] => [
			[sh[0] + hx * 0.55, sh[1] + hy * 0.55],
			[sh[0] + hx, sh[1] + hy],
		]);
		const base: Pose = { hip, neck, head: [neck[0], neck[1] - HEAD], legs, arms };

		const e = this.emote;
		const k = ease(this.settle);
		if (!e || k === 0) return base;
		const to = this.emotePose(e, c);
		return blend(base, to, k);
	}

	private emotePose(e: Emote, c: number): Pose {
		const { x, y, face: f } = this;
		const stand = (hipDy = 0, sway = 0): Pick<Pose, 'hip' | 'neck' | 'head'> => {
			const hip: P = [x + sway, y - H * 0.46 + hipDy];
			const neck: P = [x + sway * 1.6, y - H * 0.84 + hipDy];
			return { hip, neck, head: [neck[0], neck[1] - HEAD] };
		};
		const straightLegs = (hip: P, spread = 14): [P, P][] => [
			[[lerp(hip[0], x - spread, 0.5), (hip[1] + y) / 2], [x - spread, y]],
			[[lerp(hip[0], x + spread, 0.5), (hip[1] + y) / 2], [x + spread, y]],
		];

		if (e.kind === 'coffee') {
			// stands at the table; every few seconds the cup comes up for a sip
			const b = stand();
			const sh: P = [b.neck[0], b.neck[1] + 12];
			const t = c % 3.2;
			const sip = t < 1.4 ? 0 : t < 1.8 ? ease((t - 1.4) / 0.4) : t < 2.6 ? 1 : 1 - ease((t - 2.6) / 0.6);
			const low: P = [sh[0] + f * 40, sh[1] + 34];
			const high: P = [b.head[0] + f * 22, b.head[1] + 14];
			const hand: P = [lerp(low[0], high[0], sip), lerp(low[1], high[1], sip)];
			const elbow: P = [sh[0] + f * 10, sh[1] + lerp(46, 34, sip)];
			return {
				...b,
				head: [b.head[0], b.head[1] + sip * 3],
				legs: straightLegs(b.hip, 10),
				arms: [[[sh[0] - f * 8, sh[1] + 30], [sh[0] - f * 10, sh[1] + 56]], [elbow, hand]],
				cup: hand,
			};
		}
		if (e.kind === 'sit') {
			// perched on the stack of white blocks, feet swinging off the front
			const seat = e.seat ?? 90;
			const hip: P = [x, y - seat];
			const neck: P = [x - f * 6, hip[1] - H * 0.4];
			const kick = Math.sin(c * 3.4);
			const knee: P = [x + f * 52, hip[1] + 2];
			const legs: [P, P][] = [
				[knee, [knee[0] + f * (6 + kick * 12), y - 4]],
				[[knee[0] - f * 6, hip[1] + 4], [knee[0] + f * (2 - kick * 12), y - 2]],
			];
			const sh: P = [neck[0], neck[1] + 12];
			return {
				hip,
				neck,
				head: [neck[0], neck[1] - HEAD + Math.sin(c * 1.7) * 1.5],
				legs,
				arms: [
					[[sh[0] + f * 22, sh[1] + 30], [knee[0] - f * 4, knee[1] - 6]],
					[[sh[0] + f * 14, sh[1] + 34], [knee[0] - f * 16, knee[1] - 2]],
				],
			};
		}
		if (e.kind === 'wave') {
			// looking up at the sky outside, waving at the clouds
			const b = stand();
			const sh: P = [b.neck[0], b.neck[1] + 12];
			const w = Math.sin(c * 9) * 16;
			return {
				...b,
				head: [b.head[0] + f * 3, b.head[1] - 2],
				legs: straightLegs(b.hip),
				arms: [
					[[sh[0] - f * 8, sh[1] + 30], [sh[0] - f * 12, sh[1] + 54]],
					[[sh[0] + f * 24, sh[1] - 34], [sh[0] + f * 30 + w, sh[1] - 76]],
				],
			};
		}
		// dance: hips sway, little hops, arms up and swapping
		const beat = c * 5.5;
		const hop = Math.abs(Math.sin(beat)) * 16;
		const sway = Math.sin(beat) * 12;
		const b = stand(-hop, sway);
		const sh: P = [b.neck[0], b.neck[1] + 12];
		const up = Math.sin(beat);
		const kick = Math.max(0, Math.sin(beat));
		return {
			...b,
			legs: [
				[[b.hip[0] - 16, b.hip[1] + 44], [x - 22, y - hop]],
				[[b.hip[0] + 18 + kick * 16, b.hip[1] + 40 - kick * 10], [x + 20 + kick * 30, y - hop - kick * 34]],
			],
			arms: [
				[[sh[0] - 30, sh[1] - 18 - up * 16], [sh[0] - 44, sh[1] - 60 - up * 22]],
				[[sh[0] + 30, sh[1] - 18 + up * 16], [sh[0] + 44, sh[1] - 60 + up * 22]],
			],
		};
	}

	// ------------------------------------------------------------------ painting
	/** V maps art px to css px: [S, 0, 0, S, ox, oy] */
	draw(ctx: CanvasRenderingContext2D, V: number[], dpr: number) {
		const p = this.pose();
		const S = V[0];
		const pad = 110;
		const bx = this.x - pad;
		const by = this.y - H - pad * 0.6;
		const bw = pad * 2;
		const bh = H + pad;
		const cw = Math.ceil(bw * S * dpr);
		const ch = Math.ceil(bh * S * dpr);
		const cv = this.canvas;
		if (cv.width !== cw || cv.height !== ch) {
			cv.width = cw;
			cv.height = ch;
		}
		const g = cv.getContext('2d')!;
		g.setTransform(1, 0, 0, 1, 0, 0);
		g.clearRect(0, 0, cw, ch);
		g.setTransform(S * dpr, 0, 0, S * dpr, -bx * S * dpr, -by * S * dpr);
		g.lineCap = 'round';
		g.lineJoin = 'round';

		const body = new Path2D();
		for (const [knee, foot] of p.legs) {
			body.moveTo(p.hip[0], p.hip[1]);
			body.lineTo(knee[0], knee[1]);
			body.lineTo(foot[0], foot[1]);
		}
		body.moveTo(p.hip[0], p.hip[1]);
		body.lineTo(p.neck[0], p.neck[1]);
		const sh: P = [p.neck[0], p.neck[1] + 12];
		for (const [elbow, hand] of p.arms) {
			body.moveTo(sh[0], sh[1]);
			body.lineTo(elbow[0], elbow[1]);
			body.lineTo(hand[0], hand[1]);
		}
		const head = new Path2D();
		head.arc(p.head[0], p.head[1], HEAD, 0, Math.PI * 2);
		const cup = p.cup ? cupPath(p.cup, this.face) : null;

		// the paint: a solid pass, then a lighter and a darker stroke a little off, like a brush
		g.strokeStyle = PAINT;
		g.fillStyle = PAINT;
		g.lineWidth = 14;
		g.stroke(body);
		g.fill(head);
		g.save();
		g.globalAlpha = 0.55;
		g.translate(1.6, -1.2);
		g.strokeStyle = LIGHT;
		g.lineWidth = 7;
		g.stroke(body);
		g.restore();
		g.save();
		g.globalAlpha = 0.4;
		g.translate(-1.4, 1.8);
		g.strokeStyle = DEEP;
		g.lineWidth = 5;
		g.stroke(body);
		g.restore();
		// brush texture from the red room's wall, only on the paint
		const art: [number, number, number, number, number, number] = [S * dpr, 0, 0, S * dpr, -bx * S * dpr, -by * S * dpr];
		if (this.texture) {
			const k = dpr * 1.3; // big enough to read as brush streaks, not grain
			g.globalCompositeOperation = 'source-atop';
			g.setTransform(k, 0, 0, k, 0, 0);
			g.fillStyle = this.texture;
			g.fillRect(0, 0, cw / k, ch / k);
		}
		g.setTransform(...art);

		// the cup, painted on top
		g.globalCompositeOperation = 'source-over';
		if (cup) {
			g.fillStyle = PAPER;
			g.fill(cup);
			g.strokeStyle = '#8a8478';
			g.lineWidth = 2.5;
			g.stroke(cup);
			const [cx, cy] = p.cup!;
			g.fillStyle = '#6b4630'; // coffee
			g.fillRect(cx - 11, cy - 15, 22, 4);
		}

		// the cut-paper edge, slipped in behind everything
		g.globalCompositeOperation = 'destination-over';
		g.strokeStyle = PAPER;
		g.fillStyle = PAPER;
		g.lineWidth = 24;
		g.stroke(body);
		g.lineWidth = 11;
		g.stroke(head);
		g.fill(head);
		if (cup) {
			g.lineWidth = 10;
			g.stroke(cup);
		}
		g.globalCompositeOperation = 'source-over';

		const sx = V[0] * bx + V[4];
		const sy = V[3] * by + V[5];
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.drawImage(cv, Math.round(sx * dpr), Math.round(sy * dpr));
	}
}

function cupPath([x, y]: P, f: number) {
	const c = new Path2D();
	c.moveTo(x - 12, y - 16);
	c.lineTo(x + 12, y - 16);
	c.lineTo(x + 10, y + 8);
	c.quadraticCurveTo(x, y + 12, x - 10, y + 8);
	c.closePath();
	// handle, on the side away from his face
	c.moveTo(x - f * 12, y - 10);
	c.quadraticCurveTo(x - f * 24, y - 4, x - f * 11, y + 3);
	return c;
}

function blend(a: Pose, b: Pose, k: number): Pose {
	const m = (p: P, q: P): P => [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
	return {
		hip: m(a.hip, b.hip),
		neck: m(a.neck, b.neck),
		head: m(a.head, b.head),
		legs: a.legs.map((l, i) => [m(l[0], b.legs[i][0]), m(l[1], b.legs[i][1])]),
		arms: a.arms.map((l, i) => [m(l[0], b.arms[i][0]), m(l[1], b.arms[i][1])]),
		cup: b.cup && k > 0.5 ? b.cup : undefined,
	};
}
