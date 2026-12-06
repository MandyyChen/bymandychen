import type { PieceEntry } from './types';

// Every piece, in the order they hang on the wall. Space moves to the next.
// To add one: make a folder under ./pieces/ whose index.ts exports `mount`,
// put its files in /public/visual-thinking/assets/<name>/, and list it here.
export const pieces: PieceEntry[] = [
	{
		background: '#e8e6e1',
		assetBase: '/visual-thinking/assets/dance',
		load: () => import('./pieces/dance/index'),
	},
	{
		background: '#e8e6e1',
		assetBase: '/visual-thinking/assets/rooms',
		load: () => import('./pieces/rooms/index'),
	},
	{
		background: '#eeeae2',
		assetBase: '/visual-thinking/assets/street',
		load: () => import('./pieces/street/index'),
	},
];
