// There is no soundtrack: the viewer's hand is the music.
// Every time the pointer changes direction that is a beat; the gap between
// beats is the tempo; how fast it travels is the energy. Drawing a loop is a spin.

export interface RhythmEvents {
	beat(strength: number): void;
	spin(dir: 1 | -1): void;
}

const MIN_GAP = 0.13; // s between beats
const REVERSE_SPEED = 260; // px/s needed for a direction change to count
const MIN_TRAVEL = 26; // px travelled since the last reversal on that axis

export class Rhythm {
	energy = 0; // 0..1+, smoothed
	tempo = 0.5; // seconds between recent beats
	lastBeat = -10;
	x = 0;
	y = 0;
	seen = false;

	private vx = 0;
	private vy = 0;
	private speed = 0;
	private sx = 0;
	private sy = 0;
	private travelX = 0;
	private travelY = 0;
	private lastT = 0;
	private heading: number | null = null;
	private turn = 0;
	private turnClock = 0;

	constructor(private on: RhythmEvents) {}

	move(x: number, y: number, now: number) {
		if (!this.seen) {
			this.seen = true;
			this.x = x;
			this.y = y;
			this.lastT = now;
			return;
		}
		const dt = Math.max(0.004, now - this.lastT);
		const dx = x - this.x;
		const dy = y - this.y;
		this.x = x;
		this.y = y;
		this.lastT = now;

		const k = Math.min(1, dt * 22);
		this.vx += (dx / dt - this.vx) * k;
		this.vy += (dy / dt - this.vy) * k;
		this.speed = Math.hypot(this.vx, this.vy);
		this.travelX += Math.abs(dx);
		this.travelY += Math.abs(dy);

		if (Math.abs(this.vx) > REVERSE_SPEED) {
			const s = Math.sign(this.vx);
			if (this.sx && s !== this.sx && this.travelX > MIN_TRAVEL) this.hit(now);
			if (s !== this.sx) this.travelX = 0;
			this.sx = s;
		}
		if (Math.abs(this.vy) > REVERSE_SPEED) {
			const s = Math.sign(this.vy);
			if (this.sy && s !== this.sy && this.travelY > MIN_TRAVEL) this.hit(now);
			if (s !== this.sy) this.travelY = 0;
			this.sy = s;
		}

		// loops: accumulate how far the heading has turned
		if (this.speed > 380) {
			const h = Math.atan2(this.vy, this.vx);
			if (this.heading !== null) {
				let d = h - this.heading;
				if (d > Math.PI) d -= Math.PI * 2;
				if (d < -Math.PI) d += Math.PI * 2;
				// a reversal is a beat, not a loop
				if (Math.abs(d) < 1.2) this.turn += d;
			}
			this.heading = h;
			this.turnClock = 0;
			if (Math.abs(this.turn) > Math.PI * 2.1) {
				this.on.spin(this.turn > 0 ? 1 : -1);
				this.turn = 0;
			}
		}
	}

	/** a key press, a tap: an accent from outside the pointer */
	accent(now: number, strength = 0.8) {
		this.energy = Math.max(this.energy, strength);
		this.hit(now, true);
	}

	private hit(now: number, force = false) {
		const gap = now - this.lastBeat;
		if (gap < MIN_GAP) return;
		if (gap < 1.4) this.tempo += (gap - this.tempo) * 0.35;
		this.lastBeat = now;
		const strength = force ? this.energy : Math.min(1.2, this.speed / 1500);
		this.energy = Math.max(this.energy, strength * 0.85);
		this.on.beat(Math.max(strength, 0.25));
	}

	update(dt: number) {
		// speed bleeds away when the hand rests
		this.speed *= Math.exp(-dt * 5);
		this.vx *= Math.exp(-dt * 5);
		this.vy *= Math.exp(-dt * 5);
		const target = Math.min(1.25, this.speed / 1400);
		const rate = target > this.energy ? 6 : 0.9;
		this.energy += (target - this.energy) * Math.min(1, dt * rate);
		this.turnClock += dt;
		if (this.turnClock > 0.35) {
			this.turn *= Math.exp(-dt * 3);
			this.heading = null;
		}
	}
}
