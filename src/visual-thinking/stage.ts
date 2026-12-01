import { findExperience, experiences } from './registry';

// Boots one artwork into the page's stage element and tears it down on leave.
export async function boot(stage: HTMLElement) {
	const entry = findExperience(stage.dataset.piece ?? '') ?? experiences[0];
	document.documentElement.style.background = entry.background;
	document.body.style.background = entry.background;

	const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
	const { mount } = await entry.load();
	const cleanup = await mount({ root: stage, reducedMotion, assetBase: entry.assetBase });
	stage.classList.add('is-ready');

	addEventListener('pagehide', () => cleanup(), { once: true });
}
