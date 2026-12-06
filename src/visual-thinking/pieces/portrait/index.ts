// A charcoal portrait of a woman in a veil, with solid black rectangles collaged over
// the drawing. The rectangles are windows.
//
//  look   with the camera on, each rectangle shows you, redrawn live as charcoal: a
//         different crop in each (an eye, your face, a strip of you), mirrored, a little
//         behind in time, so you're collaged into her portrait. The camera is asked for
//         on your first click or tap. Nothing is recorded or sent anywhere: the video
//         never leaves this page.
//  no camera: the rectangles hold slowly drifting charcoal smoke.

import type { PieceContext } from '../../types';
import { createSurface, loop, type Surface } from '../../lib/surface';
import { loadJSON } from '../../lib/sprites';

type Pt = [number, number];
interface Win {
	name: string;
	quad: [Pt, Pt, Pt, Pt]; // tl, tr, br, bl in sheet px
	crop: [number, number, number]; // cx, cy, size: which part of the frame it shows
	lag: number; // seconds behind
}
interface Manifest {
	width: number;
	height: number;
	src: string;
	windows: Win[];
}

const WALL = '#e8e6e1';
const PAPER = '#eeeae2';
const SHEET = 0.84; // the sheet's share of the screen, at most
const PW = 160; // the charcoal is drawn at this resolution: small enough to look drawn
const PH = 120;
const FPS = 12; // and at this rate: drawn, not filmed
const HISTORY = 12; // frames kept, for the windows that lag behind

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smoothstep = (a: number, b: number, v: number) => {
	const t = clamp((v - a) / (b - a), 0, 1);
	return t * t * (3 - 2 * t);
};

const loadImage = (src: string) =>
	new Promise<HTMLImageElement>((res, rej) => {
		const i = new Image();
		i.decoding = 'async';
		i.onload = () => res(i);
		i.onerror = rej;
		i.src = src;
	});

const canvas = (w: number, h: number) => {
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	return c;
};

// ---------------------------------------------------------------- smoke (value noise)
const hash = (x: number, y: number, z: number) => {
	const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
	return s - Math.floor(s);
};
const noise = (x: number, y: number, z: number) => {
	const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
	const xf = x - xi, yf = y - yi, zf = z - zi;
	const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
	const l = (a: number, b: number, t: number) => a + (b - a) * t;
	const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
	return l(
		l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
		l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
		w,
	);
};
const fbm = (x: number, y: number, z: number) => noise(x, y, z) * 0.55 + noise(x * 2.1, y * 2.1, z * 1.7) * 0.3 + noise(x * 4.3, y * 4.3, z * 2.9) * 0.15;

export async function mount({ root, reducedMotion, assetBase }: PieceContext) {
	const man = await loadJSON<Manifest>(`${assetBase}/manifest.json`);
	const sheetImg = await loadImage(`${assetBase}/${man.src}`);
	const SW = man.width;
	const SH = man.height;

	// ---------------------------------------------------------------- the charcoal frames
	// every frame (camera or smoke) is drawn into `proc` as charcoal, then kept in a short history
	const proc = canvas(PW, PH);
	const pctx = proc.getContext('2d', { willReadFrequently: true })!;
	// they start out as black as the drawn rectangles, so a window that lags behind never shows blank paper
	const history: HTMLCanvasElement[] = Array.from({ length: HISTORY }, () => {
		const c = canvas(PW, PH);
		const g = c.getContext('2d')!;
		g.fillStyle = '#0f0e0d';
		g.fillRect(0, 0, PW, PH);
		return c;
	});
	let head = 0; // index of the newest frame
	const grain = new Float32Array(PW * PH).map(() => 0.9 + Math.random() * 0.14);
	let mean = 0.5;
	let spread = 0.2;

	const pushFrame = () => {
		const prev = history[head];
		head = (head + 1) % HISTORY;
		const h = history[head].getContext('2d')!;
		// a little of the last frame stays, like charcoal that hasn't been wiped
		h.globalAlpha = 1;
		h.drawImage(prev, 0, 0);
		h.globalAlpha = 0.6;
		h.drawImage(proc, 0, 0);
		h.globalAlpha = 1;
	};

	/** turn whatever is in `proc` into charcoal, in place */
	const charcoal = () => {
		const id = pctx.getImageData(0, 0, PW, PH);
		const d = id.data;
		// auto-levels, smoothed over time so it doesn't flicker
		let sum = 0, sum2 = 0;
		for (let i = 0; i < d.length; i += 4) {
			const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
			sum += l;
			sum2 += l * l;
		}
		const n = PW * PH;
		const m = sum / n;
		const sd = Math.sqrt(Math.max(1e-4, sum2 / n - m * m));
		mean += (m - mean) * 0.25;
		spread += (sd - spread) * 0.25;
		for (let i = 0, p = 0; i < d.length; i += 4, p++) {
			const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
			let v = (l - mean) / (2.4 * spread) + 0.52;
			v = Math.pow(smoothstep(0.22, 0.98, v), 1.25) * grain[p]; // crushed blacks, paper grain
			const g = clamp(v * 245, 8, 245);
			d[i] = g;
			d[i + 1] = g * 0.985;
			d[i + 2] = g * 0.955; // warm, like the charcoal on the sheet
		}
		pctx.putImageData(id, 0, 0);
	};

	// smoke: mostly black, with slow grey wisps drifting through
	const sw = PW / 2;
	const sh = PH / 2;
	const smokeData = new ImageData(sw, sh);
	const smokeCanvas = canvas(sw, sh);
	const smoke = (t: number) => {
		const d = smokeData.data;
		for (let y = 0; y < sh; y++) {
			for (let x = 0; x < sw; x++) {
				const f = fbm(x * 0.06 + t * 0.05, y * 0.06 - t * 0.035, t * 0.07);
				const v = 0.06 + 0.42 * smoothstep(0.5, 0.82, f);
				const i = (y * sw + x) * 4;
				const g = v * 245;
				d[i] = g;
				d[i + 1] = g * 0.985;
				d[i + 2] = g * 0.955;
				d[i + 3] = 255;
			}
		}
		smokeCanvas.getContext('2d')!.putImageData(smokeData, 0, 0);
		pctx.imageSmoothingEnabled = true;
		pctx.drawImage(smokeCanvas, 0, 0, PW, PH);
	};

	// ---------------------------------------------------------------- camera
	let video: HTMLVideoElement | null = null;
	let stream: MediaStream | null = null;
	let asking = false;
	let still: CanvasImageSource | null = null; // dev: feed a still image through the same path
	const startCamera = async () => {
		if (stream || asking || !navigator.mediaDevices?.getUserMedia) return;
		asking = true;
		try {
			stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 }, audio: false });
			video = document.createElement('video');
			video.muted = true;
			video.playsInline = true;
			video.srcObject = stream;
			await video.play();
		} catch {
			stream = null; // refused or no camera: the smoke stays
			video = null;
		}
		asking = false;
		canvas_.style.cursor = '';
	};
	// if the camera was already allowed on this site, start without waiting for a click
	(navigator.permissions as any)
		?.query?.({ name: 'camera' })
		.then((s: PermissionStatus) => s.state === 'granted' && startCamera())
		.catch(() => {});

	const capture = (t: number) => {
		const src: CanvasImageSource | null = still ?? (video && video.readyState >= 2 ? video : null);
		if (src) {
			// mirrored and cropped to the frame's shape, like a mirror
			const sw0 = (src as HTMLVideoElement).videoWidth || (src as HTMLImageElement).naturalWidth || (src as HTMLCanvasElement).width;
			const sh0 = (src as HTMLVideoElement).videoHeight || (src as HTMLImageElement).naturalHeight || (src as HTMLCanvasElement).height;
			const scale = Math.max(PW / sw0, PH / sh0);
			const w = sw0 * scale;
			const h = sh0 * scale;
			pctx.save();
			pctx.setTransform(-1, 0, 0, 1, PW, 0);
			pctx.drawImage(src, (PW - w) / 2, (PH - h) / 2, w, h);
			pctx.restore();
			charcoal();
		} else {
			smoke(t);
		}
		pushFrame();
	};

	// ---------------------------------------------------------------- layout
	let k = 1; // sheet px -> css px
	let ox = 0;
	let oy = 0;
	const base = canvas(1, 1); // the wall and the sheet, redrawn only on resize
	const surf: Surface = createSurface(root, (s) => {
		k = Math.min((s.width * SHEET) / SW, (s.height * SHEET) / SH);
		ox = (s.width - SW * k) / 2;
		oy = (s.height - SH * k) / 2;
		base.width = s.canvas.width;
		base.height = s.canvas.height;
		const b = base.getContext('2d')!;
		b.setTransform(1, 0, 0, 1, 0, 0);
		b.fillStyle = WALL;
		b.fillRect(0, 0, base.width, base.height);
		b.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
		b.save();
		b.shadowColor = 'rgba(40,36,30,0.22)';
		b.shadowBlur = 22;
		b.shadowOffsetY = 6;
		b.fillStyle = PAPER;
		b.fillRect(ox, oy, SW * k, SH * k);
		b.restore();
		b.drawImage(sheetImg, ox, oy, SW * k, SH * k);
	});
	const canvas_ = surf.canvas;
	const ctx = surf.ctx;
	canvas_.setAttribute('role', 'img');
	canvas_.setAttribute('aria-label', 'a charcoal portrait of a woman in a veil with black rectangles over it; click to let the camera put you in the rectangles');

	const toScreen = ([x, y]: Pt): Pt => [ox + x * k, oy + y * k];

	// one small canvas per window, where its crop is drawn and softened at the edges
	const winCanvases = man.windows.map((w) => {
		const [tl, tr, , bl] = w.quad;
		const aspect = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]) / Math.hypot(bl[0] - tl[0], bl[1] - tl[1]);
		const h = 120;
		return canvas(Math.max(8, Math.round(h * aspect)), h);
	});

	const drawWindow = (w: Win, wc: HTMLCanvasElement) => {
		const g = wc.getContext('2d')!;
		const frame = history[(head - Math.round(w.lag * FPS) + HISTORY * 4) % HISTORY];
		const aspect = wc.width / wc.height;
		const [cx, cy, size] = w.crop;
		let ch = clamp(size, 0.05, 1) * PH;
		let cw = ch * aspect;
		if (cw > PW) {
			cw = PW;
			ch = cw / aspect;
		}
		const sx = clamp(cx * PW - cw / 2, 0, PW - cw);
		const sy = clamp(cy * PH - ch / 2, 0, PH - ch);
		g.globalCompositeOperation = 'source-over';
		g.imageSmoothingEnabled = true;
		g.drawImage(frame, sx, sy, cw, ch, 0, 0, wc.width, wc.height);
		// smudge into the black at the edges, like the window was rubbed open
		const r = Math.max(wc.width, wc.height) * 0.75;
		const gr = g.createRadialGradient(wc.width / 2, wc.height / 2, r * 0.35, wc.width / 2, wc.height / 2, r);
		gr.addColorStop(0, 'rgba(18,17,16,0)');
		gr.addColorStop(1, 'rgba(18,17,16,0.92)');
		g.globalCompositeOperation = 'multiply';
		g.fillStyle = gr;
		g.fillRect(0, 0, wc.width, wc.height);
		g.globalCompositeOperation = 'source-over';

		// onto the sheet: paper first, then the charcoal multiplied into it
		const dpr = surf.dpr;
		const [tl, tr, br, bl] = w.quad.map(toScreen) as [Pt, Pt, Pt, Pt];
		ctx.save();
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.beginPath();
		ctx.moveTo(tl[0], tl[1]);
		ctx.lineTo(tr[0], tr[1]);
		ctx.lineTo(br[0], br[1]);
		ctx.lineTo(bl[0], bl[1]);
		ctx.closePath();
		ctx.clip();
		ctx.fillStyle = PAPER;
		ctx.fill();
		// map the window canvas onto the quad (near-rectangular, so an affine fit is enough)
		const ax = (tr[0] - tl[0]) / wc.width;
		const ay = (tr[1] - tl[1]) / wc.width;
		const bx = (bl[0] - tl[0]) / wc.height;
		const by = (bl[1] - tl[1]) / wc.height;
		ctx.setTransform(dpr * ax, dpr * ay, dpr * bx, dpr * by, dpr * tl[0], dpr * tl[1]);
		ctx.globalCompositeOperation = 'multiply';
		ctx.drawImage(wc, 0, 0);
		ctx.restore();
	};

	// ---------------------------------------------------------------- run
	let clock = 0;
	let since = 1;
	const rate = reducedMotion ? 6 : FPS;
	const stop = loop((dt) => {
		clock += dt;
		since += dt;
		if (since >= 1 / rate) {
			since = 0;
			capture(clock * (reducedMotion ? 0.4 : 1));
		}
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalCompositeOperation = 'source-over';
		ctx.drawImage(base, 0, 0);
		man.windows.forEach((w, i) => drawWindow(w, winCanvases[i]));
	});

	// ---------------------------------------------------------------- input
	const onDown = (ev: PointerEvent) => {
		ev.preventDefault();
		startCamera();
	};
	canvas_.addEventListener('pointerdown', onDown);
	canvas_.style.cursor = 'pointer';

	if (import.meta.env.DEV)
		(window as any).__portrait = {
			/** run a still image (or null to go back) through the camera path */
			feed(src: CanvasImageSource | null) {
				still = src;
			},
			get camera() {
				return !!stream;
			},
		};

	return () => {
		stop();
		canvas_.removeEventListener('pointerdown', onDown);
		stream?.getTracks().forEach((t) => t.stop());
		if (video) {
			video.pause();
			video.srcObject = null;
		}
		surf.destroy();
	};
}
