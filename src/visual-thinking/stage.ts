import { pieces } from './registry';
import type { PieceEntry } from './types';

// One wall, every piece hung along it. Space slides the wall to the next
// piece (and wraps around). Each piece still runs its own world inside its
// layer; only the one on screen is alive.

const SLIDE_MS = 1150;
const EASE = 'cubic-bezier(0.7, 0, 0.2, 1)';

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

	const hang = async (entry: PieceEntry): Promise<Hung> => {
		const layer = document.createElement('div');
		layer.className = 'vt-layer';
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
		const incoming = await hang(entry);
		paint(entry);

		const opts = { duration: reducedMotion ? 500 : SLIDE_MS, easing: EASE, fill: 'forwards' as const };
		const out = reducedMotion
			? outgoing.layer.animate([{ opacity: 1 }, { opacity: 0 }], opts)
			: outgoing.layer.animate([{ transform: 'none' }, { transform: 'translateX(-100%)' }], opts);
		const inn = reducedMotion
			? incoming.layer.animate([{ opacity: 0 }, { opacity: 1 }], opts)
			: incoming.layer.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], opts);

		await Promise.all([out.finished, inn.finished]);
		inn.commitStyles?.();
		inn.cancel();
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
