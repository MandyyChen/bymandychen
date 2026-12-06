// Torn pencil drawings, collaged: a tall stack of torn strips, a loose piece, a frame of
// torn shaded paper. Paper that was torn once can blow away.
//
//  blow   into the microphone and the pieces lift, tumble and scatter like paper in a
//         gust; when the blowing stops they drift back and settle into their places.
//         (No mic? Swipe across it for a gust, in the swipe's direction; tap for a puff.)
//
// The mic is asked for as soon as the collage is on the wall. Nothing is recorded or sent anywhere.

import type { PieceContext } from '../../types';
import { createSurface, loop, type Surface } from '../../lib/surface';
import { type M, mul, translate, rotateAbout, setTransform } from '../../lib/affine';
import { loadJSON, loadSprite, SHADOW_PAD, type Sprite, type Box } from '../../lib/sprites';

interface Manifest {
	width: number;
	height: number;
	ground: Box;
	ground_src: string;
	pieces: { id: string; src: string; box: Box; pivot: [number, number] }[];
}

interface Piece {
	sprite: Sprite;
	pivot: [number, number];
	x: number;
	y: number;
	a: number;
	vx: number;
	vy: number;
	va: number;
	z: number; // how far it's lifted off the table, 0..1
	gain: number; // some pieces catch the wind more than others
	spin: number; // which way it tends to tumble
	phase: number;
	flutterRate: number;
}

const WALL = '#e8e6e1';
const SHEET_W = 0.84;
const SHEET_H = 0.8;
const PUSH = 2600; // art px / s² per unit of gust
const DRAG = 1.7; // paper is slowed hard by the air
const HOME = 9; // spring back home once the gust dies (per s²)

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export async function mount({ root, reducedMotion, assetBase }: PieceContext) {
	const man = await loadJSON<Manifest>(`${assetBase}/manifest.json`);
	const [ground, sprites] = await Promise.all([
		loadSprite(assetBase, man.ground_src, man.ground),
		Promise.all(man.pieces.map((p) => loadSprite(assetBase, p.src, p.box, { shadow: true }))),
	]);

	let seed = 7;
	const rnd = () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	const pieces: Piece[] = man.pieces.map((p, i) => ({
		sprite: sprites[i],
		pivot: p.pivot,
		x: 0,
		y: 0,
		a: 0,
		vx: 0,
		vy: 0,
		va: 0,
		z: 0,
		gain: 0.7 + rnd() * 0.6,
		spin: rnd() < 0.5 ? -1 : 1,
		phase: rnd() * Math.PI * 2,
		flutterRate: 2.2 + rnd() * 2.4,
	}));
	const cx = man.width / 2;
	const cy = man.height / 2;

	// ------------------------------------------------------------------ view
	let S = 1;
	let ox = 0;
	let oy = 0;
	const surf: Surface = createSurface(root, (s) => {
		S = Math.min((s.width * SHEET_W) / man.width, (s.height * SHEET_H) / man.height);
		ox = (s.width - man.width * S) / 2;
		oy = (s.height - man.height * S) / 2;
	});
	const { canvas, ctx } = surf;
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', 'a collage of torn pencil drawings; blow into the microphone, or swipe, to scatter the pieces');
	const view = (): M => [S, 0, 0, S, ox, oy];

	// ------------------------------------------------------------------ wind
	// gust: how hard it's blowing right now (0..~1.5). dir null = blowing at the screen,
	// so the pieces scatter outward from the middle; otherwise the wind has a direction.
	let gust = 0;
	let dir: [number, number] | null = null;
	let clock = 0;
	const maxGust = reducedMotion ? 0.5 : 1.5;

	const blow = (strength: number, d: [number, number] | null) => {
		gust = clamp(Math.max(gust, strength), 0, maxGust);
		if (d) dir = d;
		else if (strength > 0.15) dir = null;
	};

	// ------------------------------------------------------------------ mic
	let audio: AudioContext | null = null;
	let stream: MediaStream | null = null;
	let analyser: AnalyserNode | null = null;
	let bins: Float32Array | null = null;
	let baseline = 0;
	let asked = false;
	let gone = false;
	const askMic = async () => {
		if (asked) return;
		asked = true;
		try {
			stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
			audio = new AudioContext();
			audio.resume().catch(() => {});
			const src = audio.createMediaStreamSource(stream);
			analyser = audio.createAnalyser();
			analyser.fftSize = 1024;
			analyser.smoothingTimeConstant = 0.5;
			src.connect(analyser);
			bins = new Float32Array(analyser.frequencyBinCount);
			if (gone) throw 0; // moved on to the next piece while the browser was asking
		} catch {
			stream?.getTracks().forEach((t) => t.stop());
			audio?.close();
			stream = null;
			audio = null;
			analyser = null;
			// no mic: the swipe and tap still blow
		}
	};
	// ask for the mic as soon as the collage is on the wall
	askMic();

	const listen = (dt: number) => {
		if (!analyser || !bins || !audio) return;
		analyser.getFloatFrequencyData(bins as Float32Array<ArrayBuffer>);
		const hz = audio.sampleRate / 2 / bins.length;
		const lo = Math.floor(120 / hz);
		const hi = Math.min(bins.length - 1, Math.ceil(3200 / hz));
		let sum = 0;
		let logSum = 0;
		let n = 0;
		for (let i = lo; i <= hi; i++) {
			const p = Math.pow(10, bins[i] / 10) + 1e-12; // dB -> power
			sum += p;
			logSum += Math.log(p);
			n++;
		}
		const mean = sum / n;
		// blowing is noise: a flat spectrum. A voice is a few sharp peaks.
		const flatness = Math.exp(logSum / n) / mean;
		if (!baseline) baseline = mean;
		const ratio = mean / baseline;
		// the room's level drifts slowly; a breath doesn't move it much
		baseline += (mean - baseline) * Math.min(1, dt * (ratio > 2 ? 0.05 : 0.6));
		const noisy = clamp((flatness - 0.12) / 0.2, 0, 1);
		const strength = clamp(Math.log10(Math.max(ratio, 1)) / 1.6, 0, 1.5) * noisy;
		if (strength > 0.12) blow(strength, null);
	};

	// ------------------------------------------------------------------ physics
	const step = (dt: number) => {
		clock += dt;
		listen(dt);
		gust *= Math.exp(-dt * 1.6);
		const g = gust;
		const calm = clamp(1 - g * 2.2, 0, 1); // how much the pieces want to go home
		for (const p of pieces) {
			// which way the wind pushes this piece
			let wx: number;
			let wy: number;
			if (dir) {
				[wx, wy] = dir;
			} else {
				const dx = p.pivot[0] + p.x - cx;
				const dy = p.pivot[1] + p.y - cy;
				const d = Math.hypot(dx, dy) || 1;
				wx = dx / d;
				wy = dy / d - 0.25; // and a little up, as if lifted
			}
			const f = PUSH * g * p.gain * (0.6 + 0.8 * p.z);
			// paper doesn't fly straight: it flutters side to side
			const flutter = Math.sin(clock * p.flutterRate + p.phase) * f * 0.45;
			p.vx += (wx * f - wy * flutter) * dt;
			p.vy += (wy * f + wx * flutter) * dt;
			p.va += (p.spin * g * 5 + Math.sin(clock * p.flutterRate * 0.7 + p.phase) * g * 3) * dt;
			// home again, softly, once it's calm
			p.vx += (-p.x * HOME * calm - p.vx * 2.2 * calm) * dt;
			p.vy += (-p.y * HOME * calm - p.vy * 2.2 * calm) * dt;
			const turns = Math.round(p.a / (Math.PI * 2)) * Math.PI * 2;
			p.va += (-(p.a - turns) * 7 * calm - p.va * 2.5 * calm) * dt;
			const drag = Math.exp(-dt * DRAG);
			p.vx *= drag;
			p.vy *= drag;
			p.va *= Math.exp(-dt * 1.2);
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.a += p.va * dt;
			// lifted while blown or away from home; lands as it settles
			const away = clamp(Math.hypot(p.x, p.y) / 90, 0, 1);
			p.z += (clamp(g * 1.5 + away * 0.6, 0, 1) - p.z) * Math.min(1, dt * 4);
			// don't let a piece leave the screen entirely
			const minX = -ox / S - p.pivot[0];
			const maxX = (surf.width - ox) / S - p.pivot[0];
			const minY = -oy / S - p.pivot[1];
			const maxY = (surf.height - oy) / S - p.pivot[1];
			if (p.x < minX) { p.x = minX; p.vx = Math.abs(p.vx) * 0.3; }
			if (p.x > maxX) { p.x = maxX; p.vx = -Math.abs(p.vx) * 0.3; }
			if (p.y < minY) { p.y = minY; p.vy = Math.abs(p.vy) * 0.3; }
			if (p.y > maxY) { p.y = maxY; p.vy = -Math.abs(p.vy) * 0.3; }
		}
		if (gust < 0.02) dir = null;
	};

	// ------------------------------------------------------------------ drawing
	const draw = (img: CanvasImageSource, box: Box, m: M) => {
		setTransform(ctx, m, surf.dpr);
		ctx.drawImage(img, box[0], box[1], box[2], box[3]);
	};
	const pieceM = (p: Piece, V: M): M => {
		const s = 1 + 0.05 * p.z;
		// paper bends as it flutters: a slight squash across its width
		const bend = 1 - 0.12 * p.z * Math.abs(Math.sin(clock * p.flutterRate + p.phase));
		const [px, py] = p.pivot;
		const scaleAbout: M = [s * bend, 0, 0, s, px - s * bend * px, py - s * py];
		return mul(V, mul(translate(p.x, p.y), mul(rotateAbout(px, py, p.a), scaleAbout)));
	};

	const render = () => {
		const V = view();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		ctx.fillStyle = WALL;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		// the sheet on the wall
		ctx.save();
		ctx.setTransform(surf.dpr, 0, 0, surf.dpr, 0, 0);
		ctx.shadowColor = 'rgba(40,36,30,0.2)';
		ctx.shadowBlur = 22;
		ctx.shadowOffsetY = 6;
		ctx.fillStyle = '#ece9e2';
		ctx.fillRect(ox, oy, man.width * S, man.height * S);
		ctx.restore();
		draw(ground.img, ground.box, V);
		// the pieces still on the table first, the lifted ones above them
		const order = pieces.map((p, i) => [p.z > 0.05 ? 1 + p.z : 0, i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
		for (const [, i] of order) {
			const p = pieces[i];
			const sh = p.sprite.shadow;
			if (sh && p.z > 0.01) {
				const [bx, by, bw, bh] = p.sprite.box;
				ctx.globalAlpha = 0.12 + 0.28 * p.z;
				const lift = 6 + 26 * p.z;
				draw(sh, [bx - SHADOW_PAD, by - SHADOW_PAD, bw + SHADOW_PAD * 2, bh + SHADOW_PAD * 2], mul(translate(lift / S * 0.5, lift / S), pieceM(p, V)));
				ctx.globalAlpha = 1;
			}
			draw(p.sprite.img, p.sprite.box, pieceM(p, V));
		}
	};

	// ------------------------------------------------------------------ input
	let press: { id: number; x: number; y: number; lx: number; ly: number; lt: number; at: number; moved: boolean } | null = null;
	const onDown = (ev: PointerEvent) => {
		ev.preventDefault();
		if (audio?.state === 'suspended') audio.resume(); // in case the browser held the sound back until a click
		press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY, lt: ev.timeStamp, at: ev.timeStamp, moved: false };
		try {
			canvas.setPointerCapture(ev.pointerId);
		} catch {
			/* fine */
		}
	};
	const onMove = (ev: PointerEvent) => {
		if (!press || ev.pointerId !== press.id) return;
		const dt = Math.max(8, ev.timeStamp - press.lt) / 1000;
		const dx = ev.clientX - press.lx;
		const dy = ev.clientY - press.ly;
		const speed = Math.hypot(dx, dy) / dt; // css px / s
		if (Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 10) press.moved = true;
		if (speed > 350) {
			const d = Math.hypot(dx, dy) || 1;
			blow(clamp(speed / 2200, 0, 1.3), [dx / d, dy / d]);
		}
		press.lx = ev.clientX;
		press.ly = ev.clientY;
		press.lt = ev.timeStamp;
	};
	const onUp = (ev: PointerEvent) => {
		if (!press || ev.pointerId !== press.id) return;
		if (!press.moved && ev.timeStamp - press.at < 300) {
			// a tap is a small puff from where you tapped
			const ax = (ev.clientX - ox) / S;
			const ay = (ev.clientY - oy) / S;
			for (const p of pieces) {
				const dx = p.pivot[0] + p.x - ax;
				const dy = p.pivot[1] + p.y - ay;
				const d = Math.hypot(dx, dy) || 1;
				const k = clamp(1 - d / 520, 0, 1) * (reducedMotion ? 0.5 : 1);
				p.vx += (dx / d) * 520 * k * p.gain;
				p.vy += (dy / d) * 520 * k * p.gain - 120 * k;
				p.va += p.spin * 2.5 * k;
			}
			gust = Math.max(gust, 0.12);
		}
		press = null;
	};

	canvas.addEventListener('pointerdown', onDown);
	addEventListener('pointermove', onMove);
	addEventListener('pointerup', onUp);
	addEventListener('pointercancel', onUp);

	if (import.meta.env.DEV)
		(window as any).__torn = {
			pieces,
			gust: (strength: number, d?: [number, number]) => blow(strength, d ?? null),
			get g() { return gust; },
		};

	const stop = loop((dt) => {
		step(dt);
		render();
	});

	return () => {
		gone = true;
		stop();
		canvas.removeEventListener('pointerdown', onDown);
		removeEventListener('pointermove', onMove);
		removeEventListener('pointerup', onUp);
		removeEventListener('pointercancel', onUp);
		stream?.getTracks().forEach((t) => t.stop());
		audio?.close();
		surf.destroy();
	};
}
