// Three pencil still lifes of old tools for making art, each sheet doing what its
// tool did.
//
//  zoetrope   drag to spin the drum. It keeps turning and slows down; while it
//             turns, the slits scroll past and the figures inside walk, flickering
//             the way they do through the slits.
//  horn       tap it and the record in the bell spins up and plays, like a wind-up
//             gramophone: tinny, hissing and crackling, and as it runs down the music
//             sags slower and lower until it stops. Tap again to wind it back up.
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
	// The dark disc in the bell is a record. A tap gives it a push: it spins up, and
	// while it spins it plays, the way a wind-up gramophone does: a narrow, tinny band of
	// sound with hiss and crackle, a slight wobble in pitch, and as it slows the music
	// sags lower and slower until it stops.
	const DISC = { cx: 722, cy: 640, rx: 172, ry: 252 }; // in the sheet's own px
	const R = 256;
	const disc = document.createElement('canvas');
	disc.width = disc.height = R * 2;
	{
		const g = disc.getContext('2d')!;
		g.drawImage(mImg, DISC.cx - DISC.rx, DISC.cy - DISC.ry, DISC.rx * 2, DISC.ry * 2, 0, 0, R * 2, R * 2);
		// round, with a soft rim so the spinning copy melts into the drawn one
		g.globalCompositeOperation = 'destination-in';
		const gr = g.createRadialGradient(R, R, R * 0.86, R, R, R);
		gr.addColorStop(0, 'rgba(0,0,0,1)');
		gr.addColorStop(1, 'rgba(0,0,0,0)');
		g.fillStyle = gr;
		g.fillRect(0, 0, R * 2, R * 2);
	}
	let spin = 0; // turns of the record
	let rpm = 0; // 0..1 of full speed
	const FULL = 0.75; // turns per second at full speed (a 78 turns 1.3; slower reads better)

	let audio: AudioContext | null = null;
	let record: AudioBufferSourceNode | null = null;
	let level: GainNode | null = null;
	let pressing: Promise<AudioBuffer> | null = null;

	/** press the record: a little old dance tune, as heard through a horn */
	const press = (rate: number) => {
		const secs = 12.8; // 8 bars at 150 bpm in 4/4, so it loops on the bar
		const off = new OfflineAudioContext(1, Math.ceil(rate * secs), rate);
		const bell = off.createBiquadFilter();
		bell.type = 'bandpass';
		bell.frequency.value = 1100;
		bell.Q.value = 0.55; // roughly 300 Hz to 3 kHz, the horn's whole range
		const honk = off.createBiquadFilter();
		honk.type = 'peaking';
		honk.frequency.value = 1500;
		honk.Q.value = 2;
		honk.gain.value = 6;
		bell.connect(honk).connect(off.destination);
		const beat = 60 / 150;
		const note = (f: number, t: number, len: number, type: OscillatorType, vol: number) => {
			const o = off.createOscillator();
			o.type = type;
			o.frequency.value = f;
			const e = off.createGain();
			e.gain.setValueAtTime(0, t);
			e.gain.linearRampToValueAtTime(vol, t + 0.012);
			e.gain.setTargetAtTime(vol * 0.5, t + 0.012, len * 0.25);
			e.gain.setTargetAtTime(0, t + len * 0.85, 0.04);
			o.connect(e).connect(bell);
			o.start(t);
			o.stop(t + len + 0.3);
		};
		const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
		// a jaunty two-step in C: melody (midi, beats) ...
		const tune: [number, number][] = [
			[72, 1], [76, 1], [79, 1.5], [76, 0.5], [77, 1], [74, 1], [71, 2],
			[74, 1], [77, 1], [81, 1.5], [79, 0.5], [77, 1], [76, 1], [72, 2],
			[72, 1], [76, 1], [79, 1.5], [81, 0.5], [79, 1], [76, 1], [74, 1], [72, 1],
			[71, 1], [74, 1], [79, 1], [77, 1], [76, 1], [74, 1], [72, 2],
		];
		let t = 0;
		for (const [m, b] of tune) {
			note(hz(m), t * beat, b * beat * 0.92, 'square', 0.16);
			note(hz(m) * 2.003, t * beat, b * beat * 0.6, 'triangle', 0.05);
			t += b;
		}
		// ... and an oom-pah underneath
		const roots = [48, 48, 43, 43, 50, 50, 48, 48];
		for (let bar = 0; bar < 8; bar++) {
			const r = roots[bar];
			const chord = r === 43 ? [59, 62, 65] : r === 50 ? [62, 65, 69] : [60, 64, 67];
			for (let k = 0; k < 4; k++) {
				const at = (bar * 4 + k) * beat;
				if (k % 2 === 0) note(hz(k === 0 ? r : r + 7), at, beat * 0.7, 'sawtooth', 0.12);
				else for (const c of chord) note(hz(c), at, beat * 0.35, 'square', 0.035);
			}
		}
		// the record itself: hiss, crackle, and a soft tick once a turn
		const n = off.length;
		const buf = off.createBuffer(1, n, rate);
		const d = buf.getChannelData(0);
		let last = 0;
		for (let i = 0; i < n; i++) {
			const w = Math.random() * 2 - 1;
			last = last * 0.6 + w * 0.4;
			d[i] = last * 0.05 + (Math.random() < 0.0009 ? w * 0.7 : 0);
			if (i % Math.round(rate / 1.3) < 40) d[i] += Math.sin(i * 0.4) * 0.05;
		}
		const surface = off.createBufferSource();
		surface.buffer = buf;
		const sg = off.createGain();
		sg.gain.value = 0.9;
		surface.connect(sg).connect(bell);
		surface.start(0);
		return off.startRendering();
	};

	const wind = async () => {
		if (!audio) {
			try {
				audio = new AudioContext();
			} catch {
				return;
			}
			pressing = press(audio.sampleRate);
		}
		if (audio.state === 'suspended') audio.resume();
		if (record || !pressing) return;
		const buf = await pressing;
		if (record || !audio) return;
		level = audio.createGain();
		level.gain.value = 0;
		level.connect(audio.destination);
		record = audio.createBufferSource();
		record.buffer = buf;
		record.loop = true;
		record.playbackRate.value = 0.01;
		record.connect(level);
		record.start();
	};

	const sound = (_now: number) => {
		rpm = Math.min(1, Math.max(rpm, 0.55) + (reducedMotion ? 0.25 : 0.45));
		wind();
	};

	const hearRecord = (dt: number) => {
		if (!record || !level || !audio) return;
		// a wind-up motor: steady-ish, with a little wow, running down slowly
		const wow = 1 + 0.006 * Math.sin(spin * Math.PI * 2);
		record.playbackRate.setTargetAtTime(Math.max(0.05, (0.4 + 0.6 * rpm) * wow), audio.currentTime, 0.03);
		level.gain.setTargetAtTime(clamp((rpm - 0.04) / 0.25, 0, 1) * 0.55, audio.currentTime, 0.05);
	};

	const drawHorn = (_now: number) => {
		// the swirls stay as drawn
		const [sx, sy, sw, sh] = MU.swirls.box;
		ctx.drawImage(swImg, sx, sy, sw, sh);
		// the record, turning in its ellipse
		if (spin !== 0) {
			ctx.save();
			ctx.translate(DISC.cx, DISC.cy);
			ctx.scale(DISC.rx / R, DISC.ry / R);
			ctx.rotate(spin * Math.PI * 2);
			ctx.drawImage(disc, -R, -R);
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
		rpm *= Math.exp(-dt * 0.18); // runs down over several seconds
		if (rpm < 0.01) rpm = 0;
		spin = (spin + rpm * FULL * (reducedMotion ? 0.3 : 1) * dt) % 1000;
		hearRecord(dt);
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
				return { angle, vel, spinning, strokes: strokes.length, rpm, spin };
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
