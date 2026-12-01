import type { ExperienceEntry } from './types';

// One entry per artwork. Add a folder under ./pieces/ with an index.ts that
// exports `mount`, put its files in /public/visual-thinking/assets/<name>/,
// and register it here. The first entry is what /visual-thinking/ opens on.
export const experiences: ExperienceEntry[] = [
	{
		id: '1',
		background: '#e8e6e1',
		assetBase: '/visual-thinking/assets/dance',
		load: () => import('./pieces/dance/index'),
	},
];

export const findExperience = (id: string) => experiences.find((e) => e.id === id);
