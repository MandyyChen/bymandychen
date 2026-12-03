import type { Box } from '../../lib/sprites';

// layers produced by tools/visual-thinking/dance/seg.py
export interface Manifest {
	width: number;
	height: number;
	paper: [number, number, number, number]; // x0, y0, x1, y1
	ground: Box;
	ground_src: string;
	pieces: { id: string; parent: string | null; pivot: [number, number]; box: Box; src: string }[];
	faces: { id: string; pivot: [number, number]; box: Box; src: string }[];
	tape: { id: string; box: Box; src: string }[];
}
