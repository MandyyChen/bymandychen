// A full-viewport hi-dpi canvas plus a pausable animation loop.

export interface Surface {
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	/** css pixels */
	width: number;
	height: number;
	dpr: number;
	destroy(): void;
}

export function createSurface(parent: HTMLElement, onResize: (s: Surface) => void): Surface {
	const canvas = document.createElement('canvas');
	canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;';
	parent.appendChild(canvas);
	const ctx = canvas.getContext('2d', { alpha: false })!;

	const s: Surface = {
		canvas,
		ctx,
		width: 0,
		height: 0,
		dpr: 1,
		destroy() {
			ro.disconnect();
			canvas.remove();
		},
	};

	const fit = () => {
		const r = parent.getBoundingClientRect();
		s.dpr = Math.min(devicePixelRatio || 1, 2);
		s.width = Math.max(1, r.width);
		s.height = Math.max(1, r.height);
		canvas.width = Math.round(s.width * s.dpr);
		canvas.height = Math.round(s.height * s.dpr);
		onResize(s);
	};
	const ro = new ResizeObserver(fit);
	ro.observe(parent);
	fit();
	return s;
}

/** calls `step(dt, t)` every frame; pauses while the tab is hidden */
export function loop(step: (dt: number, t: number) => void) {
	let raf = 0;
	let last = performance.now();
	const frame = (now: number) => {
		// a frame timestamp can land a hair before the last reading: never let time run backwards
		const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
		last = now;
		step(dt, now / 1000);
		raf = requestAnimationFrame(frame);
	};
	const vis = () => {
		cancelAnimationFrame(raf);
		if (!document.hidden) {
			last = performance.now();
			raf = requestAnimationFrame(frame);
		}
	};
	document.addEventListener('visibilitychange', vis);
	raf = requestAnimationFrame(frame);
	return () => {
		cancelAnimationFrame(raf);
		document.removeEventListener('visibilitychange', vis);
	};
}
