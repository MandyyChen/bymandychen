// 2D affine matrices in canvas order: x' = a x + c y + e, y' = b x + d y + f
export type M = [number, number, number, number, number, number];

export const identity = (): M => [1, 0, 0, 1, 0, 0];

export const mul = (m: M, n: M): M => [
	m[0] * n[0] + m[2] * n[1],
	m[1] * n[0] + m[3] * n[1],
	m[0] * n[2] + m[2] * n[3],
	m[1] * n[2] + m[3] * n[3],
	m[0] * n[4] + m[2] * n[5] + m[4],
	m[1] * n[4] + m[3] * n[5] + m[5],
];

export const translate = (x: number, y: number): M => [1, 0, 0, 1, x, y];
export const scale = (s: number, x = 0, y = 0): M => [s, 0, 0, s, x, y];

/** rotation by `t` radians about (px, py) */
export const rotateAbout = (px: number, py: number, t: number): M => {
	const c = Math.cos(t);
	const s = Math.sin(t);
	return [c, s, -s, c, px - c * px + s * py, py - s * px - c * py];
};

export const apply = (m: M, x: number, y: number): [number, number] => [
	m[0] * x + m[2] * y + m[4],
	m[1] * x + m[3] * y + m[5],
];

export const invert = (m: M): M => {
	const det = m[0] * m[3] - m[1] * m[2];
	const a = m[3] / det;
	const b = -m[1] / det;
	const c = -m[2] / det;
	const d = m[0] / det;
	return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
};

export const setTransform = (ctx: CanvasRenderingContext2D, m: M, dpr: number) =>
	ctx.setTransform(m[0] * dpr, m[1] * dpr, m[2] * dpr, m[3] * dpr, m[4] * dpr, m[5] * dpr);
