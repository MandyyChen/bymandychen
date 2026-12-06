// Four panels of painted gouache fruit. Make a sound and the fruit hops.
//
//  sound   clap, sing, laugh: every burst of sound is a hop, and louder is higher.
//          Low sounds wake the oranges, blueberries and grapes; high sounds the
//          strawberries, bananas and limes; a clap wakes everything.
//  click   clicks make the fruit around them hop too, which is all there is if the mic is refused.
//
// The microphone is only listened to, frame by frame, in this page: nothing is
// recorded or sent anywhere.

import type { PieceContext } from '../../types';
import { createSurface, loop, type Surface } from '../../lib/surface';
import { type M, mul, translate, rotateAbout, apply, invert, setTransform } from '../../lib/affine';
import { loadJSON, loadSprite, type Sprite, type Box } from '../../lib/sprites';

type Group = 'strawberry' | 'orange' | 'banana' | 'lime' | 'blueberry' | 'grape';
interface Manifest {
	width: number;
	height: number;
	ground: string;
	fruit: { src: string; box: Box; group: Group }[];
}

// which part of the sound wakes which fruit
const BAND_OF: Record<Group, number> = { orange: 0, blueberry: 0, grape: 0, strawberry: 2, banana: 2, lime: 2 };
const BANDS: [number, number][] = [
	[80, 420], // low: hums, low voices
	[420, 1500], // middle: talking, singing
	[1500, 6500], // high: whistles, squeals, claps
];

const WALL = '#e8e6e1';
const G = 5200; // art px / s²
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

interface Fruit {
	sprite: Sprite;
	group: Group;
	band: number;
	cx: number;
	cy: number;
	y: number; // height above its spot (negative is up)
	vy: number;
	rot: number;
	vr: number;
	sq: number; // squash/stretch: 1 at rest, <1 squashed, >1 stretched
	vsq: number;
	queued: number; // seconds until a queued hop, or -1
	queuedPower: number;
}

export async function mount({ root, reducedMotion, assetBase }: PieceContext) {
	const man = await loadJSON<Manifest>(`${assetBase}/manifest.json`);
	const W = man.width;
	const H = man.height;
	const groundBox: Box = [0, 0, W, H];
	const [ground, sprites] = await Promise.all([
		loadSprite(assetBase, man.ground, groundBox),
		Promise.all(man.fruit.map((f) => loadSprite(assetBase, f.src, f.box))),
	]);
	const fruits: Fruit[] = man.fruit.map((f, i) => ({
		sprite: sprites[i],
		group: f.group,
		band: BAND_OF[f.group] ?? 1,
		cx: f.box[0] + f.box[2] / 2,
		cy: f.box[1] + f.box[3] / 2,
		y: 0,
		vy: 0,
		rot: 0,
		vr: 0,
		sq: 1,
		vsq: 0,
		queued: -1,
		queuedPower: 0,
	}));
	const scaleHop = reducedMotion ? 0.4 : 1;

	// ------------------------------------------------------------------ layout: the board on the wall
	let V: M = [1, 0, 0, 1, 0, 0];
	let S = 1;
	const surf: Surface = createSurface(root, (s) => {
		S = Math.min((s.width * 0.84) / W, (s.height * 0.84) / H);
		V = [S, 0, 0, S, (s.width - W * S) / 2, (s.height - H * S) / 2];
	});
	const { canvas, ctx } = surf;
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', 'a painting of fruit on four panels; make a sound or click and the fruit hops');

	// ------------------------------------------------------------------ hopping
	const hop = (f: Fruit, power: number) => {
		if (f.y < -4 && f.vy < 0) return; // already on the way up
		const p = clamp(power, 0.2, 1.8) * scaleHop;
		f.vy = -(520 + 720 * p) * (0.85 + Math.random() * 0.3);
		f.vr += (Math.random() - 0.5) * 3.2 * p;
		f.vsq += 2.2 + 1.4 * p; // stretch on the way up
	};
	const queue = (f: Fruit, power: number, delay: number) => {
		if (f.queued >= 0) {
			f.queuedPower = Math.max(f.queuedPower, power);
			return;
		}
		f.queued = delay;
		f.queuedPower = power;
	};
	/** a burst in one band of the sound: some of that band's fruit hop, more when it's loud */
	const burst = (band: number, power: number) => {
		const share = clamp(0.35 + power * 0.45, 0.35, 1);
		for (const f of fruits) {
			const mine = f.band === band;
			if (Math.random() < (mine ? share : share * 0.12)) queue(f, power * (mine ? 1 : 0.5), Math.random() * 0.12);
		}
	};

	const SUB = 1 / 120;
	const step = (frame: number) => {
		// small fixed steps keep the springs steady however long a frame takes
		const n = Math.max(1, Math.ceil(frame / SUB));
		for (let k = 0; k < n; k++) physics(frame / n);
		listen(frame);
	};
	const physics = (dt: number) => {
		for (const f of fruits) {
			if (f.queued >= 0) {
				f.queued -= dt;
				if (f.queued < 0) {
					hop(f, f.queuedPower);
					f.queued = -1;
				}
			}
			const airborne = f.y < 0 || f.vy < 0;
			if (airborne) {
				f.vy += G * dt;
				f.y += f.vy * dt;
				if (f.y >= 0) {
					// landing: squash, and a small bounce if it came down hard
					f.y = 0;
					f.vsq -= Math.min(9, f.vy * 0.0045);
					f.vy = f.vy > 700 ? -f.vy * 0.18 : 0;
				}
			}
			f.rot += f.vr * dt;
			if (!airborne) f.vr += (-f.rot * 40 - f.vr * 7) * dt;
			else f.vr *= Math.exp(-dt * 1.5);
			// squash and stretch spring back to round (a little wobble, then still)
			f.vsq += ((1 - f.sq) * 900 - f.vsq * 34) * dt;
			f.sq = clamp(f.sq + f.vsq * dt, 0.65, 1.4);
		}
	};

	// ------------------------------------------------------------------ drawing
	const render = () => {
		const dpr = surf.dpr;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		ctx.fillStyle = WALL;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		// the board, resting on the wall
		setTransform(ctx, V, dpr);
		ctx.save();
		ctx.shadowColor = 'rgba(40,36,30,0.22)';
		ctx.shadowBlur = 22 / S;
		ctx.shadowOffsetY = 6 / S;
		ctx.fillStyle = '#fff';
		ctx.fillRect(0, 0, W, H);
		ctx.restore();
		ctx.drawImage(ground.img, 0, 0, W, H);

		// everything stays on the paper: fruit cut off at the board's edge would show its cut
		ctx.save();
		ctx.beginPath();
		ctx.rect(0, 0, W, H);
		ctx.clip();

		// a soft shadow stays on the paper under each fruit that's in the air
		for (const f of fruits) {
			if (f.y > -2) continue;
			const [, , bw, bh] = f.sprite.box;
			const lift = clamp(-f.y / 400, 0, 1);
			const r = Math.max(bw, bh) * 0.42 * (1 - lift * 0.3);
			const g = ctx.createRadialGradient(f.cx, f.cy + bh * 0.3, 0, f.cx, f.cy + bh * 0.3, r);
			g.addColorStop(0, `rgba(40,32,24,${0.16 * (1 - lift * 0.6)})`);
			g.addColorStop(1, 'rgba(40,32,24,0)');
			ctx.fillStyle = g;
			ctx.fillRect(f.cx - r, f.cy + bh * 0.3 - r, r * 2, r * 2);
		}

		for (const f of fruits) {
			const [bx, by, bw, bh] = f.sprite.box;
			// squash about the fruit's bottom, so it sits on the paper
			const base = by + bh;
			const sy = f.sq;
			const sx = 1 / Math.sqrt(Math.max(0.5, sy));
			const m: M = mul(
				translate(0, f.y),
				mul(rotateAbout(f.cx, f.cy, f.rot), [sx, 0, 0, sy, f.cx - sx * f.cx, base - sy * base]),
			);
			setTransform(ctx, mul(V, m), dpr);
			ctx.drawImage(f.sprite.img, bx, by, bw, bh);
		}
		ctx.restore();
	};

	// ------------------------------------------------------------------ listening
	let audio: AudioContext | null = null;
	let stream: MediaStream | null = null;
	let analyser: AnalyserNode | null = null;
	let spectrum: Float32Array<ArrayBuffer> | null = null;
	let asked = false;
	let gone = false;
	const fast = [-100, -100, -100];
	const slow = [-100, -100, -100];
	const cooldown = [0, 0, 0];

	const ask = async () => {
		if (asked || !navigator.mediaDevices?.getUserMedia) return;
		asked = true;
		try {
			stream = await navigator.mediaDevices.getUserMedia({
				audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
			});
			audio = new AudioContext();
			audio.resume().catch(() => {});
			const src = audio.createMediaStreamSource(stream);
			analyser = audio.createAnalyser();
			analyser.fftSize = 1024;
			analyser.smoothingTimeConstant = 0;
			src.connect(analyser); // listened to only, never played back or kept
			spectrum = new Float32Array(analyser.frequencyBinCount);
			if (gone) throw 0; // moved on to the next piece while the browser was asking
		} catch {
			stream?.getTracks().forEach((t) => t.stop());
			audio?.close();
			stream = null;
			audio = null;
			analyser = null;
			// refused or no mic: clicking still makes the fruit hop
		}
	};

	// ask for the mic as soon as the fruit is on the wall
	ask();

	function listen(dt: number) {
		if (!analyser || !spectrum || !audio) return;
		analyser.getFloatFrequencyData(spectrum);
		const hz = audio.sampleRate / analyser.fftSize;
		BANDS.forEach(([lo, hi], b) => {
			// mean energy in the band, in dB
			let sum = 0;
			let n = 0;
			for (let i = Math.max(1, Math.floor(lo / hz)); i <= Math.min(spectrum!.length - 1, Math.ceil(hi / hz)); i++) {
				sum += Math.pow(10, spectrum![i] / 10);
				n++;
			}
			const db = 10 * Math.log10(sum / Math.max(1, n) + 1e-12);
			fast[b] += (db - fast[b]) * Math.min(1, dt * 30);
			slow[b] += (db - slow[b]) * Math.min(1, dt * 1.2);
			cooldown[b] -= dt;
			// a hop is a jump above the room's usual level, not just loudness
			const rise = fast[b] - slow[b];
			if (rise > 7 && fast[b] > -78 && cooldown[b] <= 0) {
				burst(b, clamp((rise - 5) / 12, 0.25, 1.7));
				cooldown[b] = 0.16;
			}
		});
	}

	// ------------------------------------------------------------------ clicking
	const onDown = (ev: PointerEvent) => {
		ev.preventDefault();
		if (audio?.state === 'suspended') audio.resume(); // in case the browser held the sound back until a click
		const [ax, ay] = apply(invert(V), ev.clientX, ev.clientY);
		const reach = 520;
		for (const f of fruits) {
			const d = Math.hypot(f.cx - ax, f.cy - ay);
			if (d < reach) queue(f, 1.1 * (1 - d / reach) + 0.2, (d / reach) * 0.15);
		}
	};
	canvas.addEventListener('pointerdown', onDown);
	canvas.style.cursor = 'pointer';

	if (import.meta.env.DEV)
		(window as any).__fruit = { fruits, burst, band: (b: number, p = 1) => burst(b, p), get listening() { return !!analyser; } };

	const stop = loop((dt) => {
		step(dt);
		render();
	});

	return () => {
		gone = true;
		stop();
		canvas.removeEventListener('pointerdown', onDown);
		stream?.getTracks().forEach((t) => t.stop());
		audio?.close();
		surf.destroy();
	};
}
