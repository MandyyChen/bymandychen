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
		background: '#e8e6e1',
		assetBase: '/visual-thinking/assets/street',
		load: () => import('./pieces/street/index'),
	},
	{
		background: '#e8e6e1',
		assetBase: '/visual-thinking/assets/fruit',
		load: () => import('./pieces/fruit/index'),
	},
	{
		background: '#e8e6e1',
		assetBase: '/visual-thinking/assets/butterfly',
		load: () => import('./pieces/butterfly/index'),
	},
	{
		background: '#e8e6e1',
		assetBase: '/visual-thinking/assets/portrait',
		load: () => import('./pieces/portrait/index'),
	},
	{
		background: '#e8e6e1',
		assetBase: '/visual-thinking/assets/pencil',
		load: () => import('./pieces/pencil/index'),
	},
	{
		background: '#e8e6e1',
		assetBase: '/visual-thinking/assets/quilt',
		load: () => import('./pieces/quilt/index'),
	},
	{
		background: '#e8e6e1',
		assetBase: '/visual-thinking/assets/torn',
		load: () => import('./pieces/torn/index'),
	},
	{
		background: '#e8e6e1',
		assetBase: '/visual-thinking/assets/cube',
		load: () => import('./pieces/cube/index'),
	},
];
