// Three pencil still lifes of old tools for making art, each sheet doing what its
// tool did.
//
//  zoetrope   drag to spin the drum. It keeps turning and slows down; while it
//             turns, the slits scroll past and the figures inside walk, flickering
//             the way they do through the slits.
//  horn       tap it and it plays: the next note of a little tune, brassy and a bit
//             crackly like an old record, while the swirls around it wobble.
//  ink        move over the sheet (drag on touch): graphite script flows out of
//             the bottle's mouth along your path and slowly rubs away.

import type { PieceContext } from '../../types';
import { createSurface, loop, type Surface } from '../../lib/surface';
import { type M, mul, translate, rotateAbout, apply, invert, setTransform } from '../../lib/affine';
import { loadJSON } from '../../lib/sprites';

type Box = [number, number, number, number];
interface Manifest {
	zoetrope: {
		src: string;
		size: [number, number];
		figures: { src: string; box: Box }[];
		band: { src: string; box: Box; cy: number; r: number };
	};
	music: {
		src: string;
		size: [number, number];
		swirls: { src: string; box: Box };
		mouth: [number, number];
		mouthR: [number, number];
		shell: [number, number][];
	};
	ink: { src: string; size: [number, number]; mouth: [number, number]; mouthR: [number, number] };
}

const WALL = '#e8e6e1';
const LEAD = [58, 56, 54];
const TAU = Math.PI * 2;
const SLIT = 0.417; // drum turn between two slits, measured off the drawing (autocorrelation of the band)
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

const loadImage = (src: string) =>
	new Promise<HTMLImageElement>((res, rej) => {
		const i = new Image();
		i.decoding = 'async';
		i.onload = () => res(i);
		i.onerror = rej;
		i.src = src;
	});

/** a small seeded random, so a ring's gaps stay put while it grows */
const rand = (seed: number) => {
	let s = seed >>> 0 || 1;
	return () => {
		s ^= s << 13;
		s ^= s >>> 17;
		s ^= s << 5;
		return (s >>> 0) / 4294967296;
	};
};

/** a pencil line: a few thin, slightly wandering passes of grey */
function graphite(g: CanvasRenderingContext2D, pts: [number, number][], width: number, alpha: number, seed: number) {
	if (pts.length < 2 || alpha <= 0.01) return;
	const r = rand(seed);
	g.lineCap = 'round';
	g.lineJoin = 'round';
	for (let p = 0; p < 3; p++) {
		const j = 1.4 + p * 0.8; // sheet px, about half a css px on screen
		g.strokeStyle = `rgba(${LEAD[0]},${LEAD[1]},${LEAD[2]},${(alpha * (0.45 + r() * 0.3)).toFixed(3)})`;
		g.lineWidth = width * (0.55 + r() * 0.35);
		g.beginPath();
		for (let i = 0; i < pts.length; i++) {
			const x = pts[i][0] + (r() - 0.5) * j * 2;
			const y = pts[i][1] + (r() - 0.5) * j * 2;
			if (i) g.lineTo(x, y);
			else g.moveTo(x, y);
		}
		g.stroke();
	}
}

interface Sheet {
	img: HTMLImageElement;
	w: number;
	h: number;
	tilt: number;
	pos: [number, number];
	m: M; // sheet px -> css px
	inv: M;
}

export async function mount({ root, reducedMotion, assetBase }: PieceContext) {
	const man = await loadJSON<Manifest>(`${assetBase}/manifest.json`);
	const Z = man.zoetrope;
	const MU = man.music;
	const IN = man.ink;
	const [zImg, bandImg, mImg, swImg, iImg, ...figImgs] = await Promise.all([
		loadImage(`${assetBase}/${Z.src}`),
		loadImage(`${assetBase}/${Z.band.src}`),
		loadImage(`${assetBase}/${MU.src}`),
		loadImage(`${assetBase}/${MU.swirls.src}`),
		loadImage(`${assetBase}/${IN.src}`),
		...Z.figures.map((f) => loadImage(`${assetBase}/${f.src}`)),
	]);

	const sheet = (img: HTMLImageElement, tilt: number): Sheet => ({
		img,
		w: img.naturalWidth,
		h: img.naturalHeight,
		tilt,
		pos: [0, 0],
		m: [1, 0, 0, 1, 0, 0],
		inv: [1, 0, 0, 1, 0, 0],
	});
	// the sheets were photographed on their sides: a quarter turn stands each tool upright
	const UP = -Math.PI / 2;
	const zo = sheet(zImg, UP - 0.014);
	const mu = sheet(mImg, UP + 0.012);
	const ink = sheet(iImg, UP - 0.009);
	const sheets = [zo, mu, ink];

	// the slit band, warped around the drum each frame
	const band = document.createElement('canvas');
	band.width = Z.band.box[2];
	band.height = Z.band.box[3];
	const bg = band.getContext('2d')!;
	// soft edges so the redrawn band sits in the drawing without a seam
	const feather = document.createElement('canvas');
	feather.width = band.width;
	feather.height = band.height;
	{
		const f = feather.getContext('2d')!;
		const fx = 26;
		const fy = 40;
		const gx = f.createLinearGradient(0, 0, band.width, 0);
		gx.addColorStop(0, 'rgba(0,0,0,0)');
		gx.addColorStop(fx / band.width, 'rgba(0,0,0,1)');
		gx.addColorStop(1 - fx / band.width, 'rgba(0,0,0,1)');
		gx.addColorStop(1, 'rgba(0,0,0,0)');
		f.fillStyle = gx;
		f.fillRect(0, 0, band.width, band.height);
		f.globalCompositeOperation = 'destination-in';
		const gy = f.createLinearGradient(0, 0, 0, band.height);
		gy.addColorStop(0, 'rgba(0,0,0,0)');
		gy.addColorStop(fy / band.height, 'rgba(0,0,0,1)');
		gy.addColorStop(1 - fy / band.height, 'rgba(0,0,0,1)');
		gy.addColorStop(1, 'rgba(0,0,0,0)');
		f.fillStyle = gy;
		f.fillRect(0, 0, band.width, band.height);
	}

	let scale = 1; // sheet px -> css px
	const surf: Surface = createSurface(root, (sf) => layout(sf));
	const { canvas, ctx } = surf;
	canvas.setAttribute('role', 'img');
	canvas.setAttribute(
		'aria-label',
		'three pencil drawings: a zoetrope you can spin, a horn you can tap to sound, and an ink bottle that writes where you move',
	);

	// ------------------------------------------------------------------ layout
	function layout(sf: Surface) {
		const W = sf.width;
		const H = sf.height;
		const portrait = W / H < 1.05;
		const GAP = 90;
		// always side by side, in a row; each sheet is turned a quarter, so it stands h wide and w tall
		const at = (sh: Sheet, left: number, top: number) => {
			sh.pos = [left + sh.h / 2 - sh.w / 2, top + sh.w / 2 - sh.h / 2];
		};
		at(zo, 0, 0);
		at(mu, zo.h + GAP, -40);
		at(ink, zo.h + GAP + mu.h + GAP, 60);
		let x0 = Infinity;
		let y0 = Infinity;
		let x1 = -Infinity;
		let y1 = -Infinity;
		for (const sh of sheets) {
			const cx = sh.pos[0] + sh.w / 2;
			const cy = sh.pos[1] + sh.h / 2;
			x0 = Math.min(x0, cx - sh.h / 2);
			y0 = Math.min(y0, cy - sh.w / 2);
			x1 = Math.max(x1, cx + sh.h / 2);
			y1 = Math.max(y1, cy + sh.w / 2);
		}
		const k = Math.min((W * (portrait ? 0.92 : 0.9)) / (x1 - x0), (H * (portrait ? 0.8 : 0.84)) / (y1 - y0));
		const ox = (W - (x1 - x0) * k) / 2 - x0 * k;
		const oy = (H - (y1 - y0) * k) / 2 - y0 * k;
		const V: M = [k, 0, 0, k, ox, oy];
		for (const s of sheets) {
			s.m = mul(V, mul(translate(s.pos[0], s.pos[1]), rotateAbout(s.w / 2, s.h / 2, s.tilt)));
			s.inv = invert(s.m);
		}
		scale = k;
	}

	const local = (s: Sheet, x: number, y: number) => apply(s.inv, x, y);
	const inside = (s: Sheet, x: number, y: number) => {
		const [u, v] = local(s, x, y);
		return u >= 0 && v >= 0 && u <= s.w && v <= s.h;
	};

	// ------------------------------------------------------------------ zoetrope
	let angle = 0; // drum turn, radians
	let vel = 0; // radians per second
	let spinning = 0; // 0..1, eased toward whether the drum is moving
	const DECAY = reducedMotion ? 2.5 : 0.6;
	const MAXV = reducedMotion ? 4 : 14;

	/** the slit band turned by `phi` (radians, less than one slit) around the drum's axis */
	const drawBand = (phi: number) => {
		const [, by, bw, bh] = Z.band.box;
		const { cy, r } = Z.band;
		bg.globalCompositeOperation = 'source-over';
		bg.clearRect(0, 0, bw, bh);
		const STRIP = 2;
		for (let y = 0; y < bh; y += STRIP) {
			const sy = by + y + STRIP / 2; // sheet y of this row
			const th = Math.asin(clamp((sy - cy) / r, -0.999, 0.999)) - phi;
			const src = cy + r * Math.sin(clamp(th, -1.5, 1.5)) - by;
			const s0 = clamp(src - STRIP / 2, 0, bh - STRIP);
			bg.drawImage(bandImg, 0, s0, bw, STRIP, 0, y, bw, STRIP);
		}
		bg.globalCompositeOperation = 'destination-in';
		bg.drawImage(feather, 0, 0);
	};

	const drawZoetrope = () => {
		const [bx, by] = Z.band.box;
		// the slits repeat every SLIT, so only the turn within one slit matters. A turn of a
		// whole slit should look the same as none, but the drawing isn't perfectly regular:
		// blend the band turned forward by phi with it turned back by the rest of a slit.
		const phi = ((angle % SLIT) + SLIT) % SLIT;
		if (phi > 1e-3 && SLIT - phi > 1e-3) {
			drawBand(phi);
			ctx.drawImage(band, bx, by);
			drawBand(phi - SLIT);
			ctx.globalAlpha = phi / SLIT;
			ctx.drawImage(band, bx, by);
			ctx.globalAlpha = 1;
		}
		const anim = spinning;
		// one step of the walk for every slit that passes the eye
		const frame = ((Math.floor(angle / SLIT) % 4) + 4) % 4;
		// a slit's flicker: bright as it lines up, dimmer between
		const strobe = reducedMotion ? 1 : 0.7 + 0.3 * Math.abs(Math.cos((Math.PI * angle) / SLIT));
		for (let i = 0; i < 4; i++) {
			const slot = Z.figures[i].box;
			// at rest each figure in its own place; turning, they step through the walk
			if (anim < 0.999) {
				ctx.globalAlpha = 1 - anim;
				ctx.drawImage(figImgs[i], slot[0], slot[1]);
			}
			if (anim > 0.001) {
				const f = Z.figures[(i + frame) % 4];
				const fi = figImgs[(i + frame) % 4];
				// fit the walking figure into this slot, keeping its feet on the slot's floor
				const k = Math.min(slot[2] / f.box[2], slot[3] / f.box[3]);
				const w = f.box[2] * k;
				const h = f.box[3] * k;
				ctx.globalAlpha = anim * strobe;
				ctx.drawImage(fi, slot[0] + (slot[2] - w) / 2, slot[1] + slot[3] - h, w, h);
			}
		}
		ctx.globalAlpha = 1;
	};

	// ------------------------------------------------------------------ horn
	let wob = 0; // how hard the swirls are wobbling
	let wobT = 0;

	// the horn really plays: a brassy note through a tinny old bell, each tap the next
	// note of a little tune, with a breath of crackle like an old record
	let audio: AudioContext | null = null;
	const TUNE = [392, 440, 523.25, 440, 392, 329.63, 293.66, 329.63, 392, 523.25, 587.33, 523.25];
	let noteAt = 0;
	const play = () => {
		if (!audio) {
			try {
				audio = new AudioContext();
			} catch {
				return;
			}
		}
		const A = audio;
		if (A.state === 'suspended') A.resume();
		const t = A.currentTime + 0.01;
		const f = TUNE[noteAt++ % TUNE.length];
		const dur = 0.9;

		// the bell: cut the lows and highs, ring a little around 1.4 kHz
		const out = A.createGain();
		out.gain.value = 0.32;
		const hp = A.createBiquadFilter();
		hp.type = 'highpass';
		hp.frequency.value = 220;
		const bell = A.createBiquadFilter();
		bell.type = 'peaking';
		bell.frequency.value = 1400;
		bell.Q.value = 1.4;
		bell.gain.value = 7;
		hp.connect(bell).connect(out).connect(A.destination);

		// the note: two slightly detuned saws, a brassy filter swell and a soft vibrato
		const env = A.createGain();
		env.gain.setValueAtTime(0, t);
		env.gain.linearRampToValueAtTime(0.5, t + 0.06);
		env.gain.setTargetAtTime(0.32, t + 0.06, 0.15);
		env.gain.setTargetAtTime(0, t + dur - 0.25, 0.12);
		const lp = A.createBiquadFilter();
		lp.type = 'lowpass';
		lp.Q.value = 2;
		lp.frequency.setValueAtTime(f * 1.5, t);
		lp.frequency.linearRampToValueAtTime(f * 6, t + 0.08);
		lp.frequency.setTargetAtTime(f * 3, t + 0.08, 0.2);
		lp.connect(env).connect(hp);
		const vib = A.createOscillator();
		vib.frequency.value = 5.2;
		const vibAmt = A.createGain();
		vibAmt.gain.setValueAtTime(0, t);
		vibAmt.gain.linearRampToValueAtTime(f * 0.008, t + 0.4);
		vib.connect(vibAmt);
		for (const det of [-6, 5]) {
			const o = A.createOscillator();
			o.type = 'sawtooth';
			o.frequency.value = f;
			o.detune.value = det;
			vibAmt.connect(o.frequency);
			o.connect(lp);
			o.start(t);
			o.stop(t + dur + 0.3);
		}
		vib.start(t);
		vib.stop(t + dur + 0.3);

		// crackle
		const n = Math.floor(A.sampleRate * dur);
		const buf = A.createBuffer(1, n, A.sampleRate);
		const d = buf.getChannelData(0);
		for (let i = 0; i < n; i++) d[i] = Math.random() < 0.0016 ? (Math.random() * 2 - 1) * 0.6 : (Math.random() * 2 - 1) * 0.015;
		const crackle = A.createBufferSource();
		crackle.buffer = buf;
		const cg = A.createGain();
		cg.gain.value = 0.5;
		crackle.connect(cg).connect(hp);
		crackle.start(t);
	};

	const sound = (_now: number) => {
		play();
		wob = Math.min(2.2, wob + (reducedMotion ? 0.3 : 1));
	};

	const drawHorn = (now: number) => {
		const [mx, my] = MU.mouth;
		// the swirls, wobbling about the bell
		const a = reducedMotion ? 0 : wob;
		{
			// music.webp is the sheet without its swirls; they always come from their own layer
			const [sx, sy, sw, sh] = MU.swirls.box;
			ctx.save();
			ctx.translate(mx, my);
			ctx.rotate(a * 0.03 * Math.sin(wobT * 7.3));
			const sc = 1 + a * 0.02 * Math.sin(wobT * 9.1 + 1);
			ctx.scale(sc, sc);
			ctx.translate(-mx, -my);
			ctx.drawImage(swImg, sx, sy, sw, sh);
			ctx.restore();
		}
	};

	// ------------------------------------------------------------------ ink
	interface Pt {
		x: number;
		y: number;
		t: number;
		s: number; // distance along the stroke
	}
	const strokes: Pt[][] = [];
	const HOLD = reducedMotion ? 1.5 : 3; // seconds a line stays before rubbing away
	const FADE = 2;
	let lastInk = -Infinity;

	const write = (u: number, v: number, now: number) => {
		let st = strokes[strokes.length - 1];
		if (!st || now - lastInk > 0.8) {
			// each new line starts by dipping into the bottle
			st = [{ x: IN.mouth[0], y: IN.mouth[1], t: now, s: 0 }];
			strokes.push(st);
		}
		const p = st[st.length - 1];
		const d = Math.hypot(u - p.x, v - p.y);
		lastInk = now;
		if (d < 4) return;
		// fill in long jumps so the loops stay smooth
		const n = Math.ceil(d / 6);
		for (let i = 1; i <= n; i++)
			st.push({ x: p.x + ((u - p.x) * i) / n, y: p.y + ((v - p.y) * i) / n, t: now, s: p.s + (d * i) / n });
		if (st.length > 1400) st.splice(1, st.length - 1400);
	};

	const drawInk = (now: number) => {
		// loops about the size of the handwriting already on the sheet
		const A = 26;
		const B = reducedMotion ? 14 : 40;
		const K = 0.075;
		for (let si = strokes.length - 1; si >= 0; si--) {
			const st = strokes[si];
			if (now - st[st.length - 1].t > HOLD + FADE) {
				strokes.splice(si, 1);
				continue;
			}
			// the hand: the path with a looping cursive wobble laid along it
			const pos: [number, number][] = [];
			for (let i = 0; i < st.length; i++) {
				const a = st[Math.max(0, i - 2)];
				const b = st[Math.min(st.length - 1, i + 2)];
				let tx = b.x - a.x;
				let ty = b.y - a.y;
				const l = Math.hypot(tx, ty) || 1;
				tx /= l;
				ty /= l;
				const ramp = clamp(st[i].s / 120, 0, 1); // straight out of the bottle, then the script starts
				const c = Math.cos(st[i].s * K) * A * ramp;
				const sN = Math.sin(st[i].s * K) * B * ramp * (0.75 + 0.25 * Math.sin(st[i].s * 0.013 + si));
				pos.push([st[i].x + tx * c - ty * sN, st[i].y + ty * c + tx * sN]);
			}
			// draw in short runs, each faded by its own age and pressed by its own speed
			const RUN = 10;
			for (let i = 0; i < pos.length - 1; i += RUN) {
				const j = Math.min(pos.length - 1, i + RUN);
				const age = now - st[i].t;
				const alpha = 1 - clamp((age - HOLD) / FADE, 0, 1);
				if (alpha <= 0.01) continue;
				const press = 0.75 + 0.35 * Math.sin(st[i].s * K * 0.5 + 1.3);
				graphite(ctx, pos.slice(i, j + 1), 7 * press, alpha * 0.95, si * 997 + i);
			}
		}
	};

	// ------------------------------------------------------------------ frame
	const step = (dt: number, now: number) => {
		vel *= Math.exp(-dt * DECAY);
		if (!dragging && Math.abs(vel) < 0.05) vel = 0;
		angle += vel * dt;
		// keep the drum angle small, it only matters mod the slit spacing
		if (Math.abs(angle) > 1000) angle %= SLIT * 400; // whole walk cycles, so nothing jumps
		const moving = Math.abs(vel) > 0.5 ? 1 : 0;
		spinning += (moving - spinning) * Math.min(1, dt * 6);
		wob *= Math.exp(-dt * 1.5);
		wobT += dt;
		render(now);
	};

	const render = (now: number) => {
		const dpr = surf.dpr;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.fillStyle = WALL;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		for (const s of sheets) {
			setTransform(ctx, s.m, dpr);
			ctx.save();
			ctx.shadowColor = 'rgba(40,36,30,0.2)';
			ctx.shadowBlur = 20 * dpr;
			ctx.shadowOffsetY = 6 * dpr;
			ctx.fillStyle = '#eeeae2';
			ctx.fillRect(0, 0, s.w, s.h);
			ctx.restore();
			ctx.drawImage(s.img, 0, 0);
			ctx.save();
			ctx.beginPath();
			ctx.rect(0, 0, s.w, s.h);
			ctx.clip();
			if (s === zo) drawZoetrope();
			else if (s === mu) drawHorn(now);
			else drawInk(now);
			ctx.restore();
		}
	};

	// ------------------------------------------------------------------ input
	let dragging = false;
	let lastX = 0;
	let lastY = 0;
	let lastT = 0;
	const nowS = () => performance.now() / 1000;

	const onDown = (ev: PointerEvent) => {
		const x = ev.clientX - canvas.getBoundingClientRect().left;
		const y = ev.clientY - canvas.getBoundingClientRect().top;
		// the whole zoetrope sheet is a handle for the drum: easier to catch with a thumb
		if (inside(zo, x, y)) {
			ev.preventDefault();
			dragging = true;
			lastX = x;
			lastY = y;
			lastT = nowS();
			canvas.style.cursor = 'grabbing';
			try {
				canvas.setPointerCapture(ev.pointerId);
			} catch {
				/* fine */
			}
		} else if (inside(mu, x, y)) {
			ev.preventDefault();
			sound(nowS());
		} else if (inside(ink, x, y)) {
			const [u, v] = local(ink, x, y);
			write(u, v, nowS());
		}
	};
	const onMove = (ev: PointerEvent) => {
		const r = canvas.getBoundingClientRect();
		const x = ev.clientX - r.left;
		const y = ev.clientY - r.top;
		if (dragging) {
			const t = nowS();
			const dt = Math.max(0.008, t - lastT);
			// turn the drum by how far the hand moved along its surface (in the sheet's own frame)
			const [u0, v0] = local(zo, lastX, lastY);
			const [u1, v1] = local(zo, x, y);
			const d = ((v1 - v0) + (u1 - u0) * 0.3) / Z.band.r;
			angle += d;
			const v = clamp(d / dt, -MAXV, MAXV);
			vel = vel * 0.5 + v * 0.5;
			lastX = x;
			lastY = y;
			lastT = t;
			return;
		}
		// on a touch screen the ink only writes while a finger is down
		const writing = ev.pointerType === 'mouse' || ev.buttons > 0;
		if (writing && inside(ink, x, y)) {
			const [u, v] = local(ink, x, y);
			write(u, v, nowS());
		}
		if (ev.pointerType === 'mouse') {
			let cur = 'default';
			if (inside(zo, x, y)) cur = 'grab';
			else if (inside(mu, x, y)) cur = 'pointer';
			else if (inside(ink, x, y)) cur = 'crosshair';
			canvas.style.cursor = cur;
		}
	};
	const onUp = () => {
		if (!dragging) return;
		dragging = false;
		// a hand held still before letting go stops the drum
		if (nowS() - lastT > 0.12) vel *= 0.2;
		canvas.style.cursor = 'grab';
	};

	canvas.addEventListener('pointerdown', onDown);
	addEventListener('pointermove', onMove);
	addEventListener('pointerup', onUp);
	addEventListener('pointercancel', onUp);

	if (import.meta.env.DEV)
		(window as any).__pencil = {
			spin: (v: number) => (vel = v),
			tap: () => sound(nowS()),
			write: (pts: [number, number][]) => {
				for (const [u, v] of pts) write(u, v, nowS());
			},
			get state() {
				return { angle, vel, spinning, strokes: strokes.length, wob };
			},
		};

	const stop = loop((dt) => step(dt, nowS()));

	return () => {
		stop();
		audio?.close();
		canvas.removeEventListener('pointerdown', onDown);
		removeEventListener('pointermove', onMove);
		removeEventListener('pointerup', onUp);
		removeEventListener('pointercancel', onUp);
		if (import.meta.env.DEV) delete (window as any).__pencil;
		surf.destroy();
	};
}
