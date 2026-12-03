// A little ink stick figure who lives in the diorama. ← → walk, ↑ jumps.
// Floors are one-way: you land on them from above and can walk off their edge.
// (An experiment: delete this file and its few uses in index.ts to go back.)

import { type M, setTransform } from '../../lib/affine';

export interface Floor {
	x0: number;
	x1: number;
	y: number;
}

const G = 4200; // art px / s²
const WALK = 540;
const JUMP = 1500;
const H = 205; // figure height, art px

export class Walker {
	x: number;
	y: number; // feet
	vx = 0;
	vy = 0;
	face = 1;
	grounded = true;
	moved = false;
	private left = false;
	private right = false;
	private stride = 0;
	private clock = 0;

	constructor(x: number, y: number) {
		this.x = x;
		this.y = y;
	}

	/** returns true if the key was ours */
	key(key: string, down: boolean) {
		if (key === 'ArrowLeft') this.left = down;
		else if (key === 'ArrowRight') this.right = down;
		else if (key === 'ArrowUp') {
			if (down && this.grounded) {
				this.vy = -JUMP;
				this.grounded = false;
			}
		} else return false;
		if (down) this.moved = true;
		return true;
	}

	step(dt: number, floors: Floor[], minX: number, maxX: number) {
		this.clock += dt;
		const want = (this.right ? 1 : 0) - (this.left ? 1 : 0);
		if (want) this.face = want;
		this.vx += (want * WALK - this.vx) * Math.min(1, dt * (this.grounded ? 14 : 4));

		const prevY = this.y;
		this.vy += G * dt;
		this.x = Math.min(maxX, Math.max(minX, this.x + this.vx * dt));
		this.y += this.vy * dt;

		this.grounded = false;
		if (this.vy >= 0) {
			for (const f of floors) {
				if (this.x >= f.x0 && this.x <= f.x1 && prevY <= f.y + 1 && this.y >= f.y) {
					this.y = f.y;
					this.vy = 0;
					this.grounded = true;
					break;
				}
			}
		}
		if (this.grounded) this.stride += (Math.abs(this.vx) * dt) / 55;
	}

	draw(ctx: CanvasRenderingContext2D, V: M, dpr: number, ink: string) {
		setTransform(ctx, V, dpr);
		const { x, y } = this;
		const moving = this.grounded && Math.abs(this.vx) > 40;
		const swing = moving ? Math.sin(this.stride) : 0;
		const air = !this.grounded;
		const bob = moving ? Math.abs(Math.cos(this.stride)) * 6 : Math.sin(this.clock * 2) * 1.5;

		const hipY = y - H * 0.46 - bob;
		const neckY = y - H * 0.84 - bob;
		const headR = H * 0.11;
		const lean = this.vx / WALK * 0.08 * H * 0.3;

		ctx.strokeStyle = ink;
		ctx.lineWidth = 11;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.beginPath();
		// legs: scissor while walking, tucked mid-air
		const legs: [number, number][] = air
			? [[-18, -26], [20, -34]]
			: [[swing * 30, 0], [-swing * 30, 0]];
		for (const [fx, lift] of legs) {
			ctx.moveTo(x + lean * 0.3, hipY);
			ctx.lineTo(x + fx * 0.5 + this.face * 6, (hipY + y + lift) / 2);
			ctx.lineTo(x + fx, y + lift);
		}
		// body
		ctx.moveTo(x + lean * 0.3, hipY);
		ctx.lineTo(x + lean, neckY);
		// arms: swing opposite the legs, flung up for joy mid-air
		const shoulderY = neckY + 12;
		const arms: [number, number][] = air
			? [[-40, -46], [40, -46]]
			: [[-swing * 26 - 6, 52], [swing * 26 + 6, 52]];
		for (const [hx, hy] of arms) {
			ctx.moveTo(x + lean, shoulderY);
			ctx.lineTo(x + lean + hx * 0.55, shoulderY + hy * 0.55);
			ctx.lineTo(x + lean + hx, shoulderY + hy);
		}
		ctx.stroke();
		ctx.beginPath();
		ctx.arc(x + lean, neckY - headR, headR, 0, Math.PI * 2);
		ctx.stroke();
	}
}
