import { pieces } from './registry';
import type { PieceEntry } from './types';

// One wall, every piece hung along it. Space fades to the next piece
// (and wraps around). Each piece still runs its own world inside its
// layer; only the one on screen is alive.

const FADE_MS = 1100;

interface Hung {
	layer: HTMLElement;
	cleanup: () => void;
}

export async function boot(world: HTMLElement) {
	const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
	let index = 0;
	let current: Hung | null = null;
	let moving = false;

	const paint = (entry: PieceEntry) => {
		document.documentElement.style.background = entry.background;
		document.body.style.background = entry.background;
	};

	const hang = async (entry: PieceEntry, hidden = false): Promise<Hung> => {
		const layer = document.createElement('div');
		layer.className = 'vt-layer';
		// the next piece waits invisibly on top while it loads, then fades in
		if (hidden) layer.style.opacity = '0';
		world.appendChild(layer);
		const { mount } = await entry.load();
		const cleanup = await mount({ root: layer, reducedMotion, assetBase: entry.assetBase });
		return { layer, cleanup };
	};

	const next = async () => {
		if (moving) return;
		moving = true;
		index = (index + 1) % pieces.length;
		const entry = pieces[index];
		const outgoing = current!;
		outgoing.layer.style.pointerEvents = 'none';
		const incoming = await hang(entry, true);
		paint(entry);

		const fade = incoming.layer.animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: reducedMotion ? 500 : FADE_MS,
			easing: 'ease-in-out',
		});
		await fade.finished;
		incoming.layer.style.opacity = '';
		outgoing.cleanup();
		outgoing.layer.remove();
		current = incoming;
		moving = false;
	};

	addEventListener(
		'keydown',
		(ev) => {
			if (ev.key !== ' ' || ev.metaKey || ev.ctrlKey || ev.altKey) return;
			ev.preventDefault();
			// space belongs to the wall, not to whichever piece is on it
			ev.stopImmediatePropagation();
			if (!ev.repeat) next();
		},
		{ capture: true },
	);
	document.querySelector('.vt-next')?.addEventListener('click', () => next());

	paint(pieces[0]);
	current = await hang(pieces[0]);
	world.classList.add('is-ready');

	addEventListener('pagehide', () => current?.cleanup(), { once: true });
}
