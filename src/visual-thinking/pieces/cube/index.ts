// The balancing sculpture, rebuilt in 3D from four photos of it: a white foam base and
// column, a white block tipped on top, and the big brushy black cube balanced on that,
// with paper scraps poking out of it and a stick tied across its top with string.
//
//  move   the table tilts with the cursor, left and right. The block and the cube lean
//         the other way to keep their balance, swaying a little as they catch it.
//         Tilt too far and it all comes down; once it lies still, the pieces lift back
//         up one by one and balance themselves again.

import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { PieceContext } from '../../types';
import { loop } from '../../lib/surface';

const WALL = '#e8e6e1';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export async function mount({ root, reducedMotion, assetBase }: PieceContext) {
	// ------------------------------------------------------------------ renderer
	const renderer = new THREE.WebGLRenderer({ antialias: true });
	renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
	renderer.setClearColor(WALL);
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	const canvas = renderer.domElement;
	canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;';
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', 'a balancing sculpture of white blocks and a black cube; move left and right to tilt it');
	root.appendChild(canvas);

	const scene = new THREE.Scene();
	scene.background = new THREE.Color(WALL);
	const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
	const target = new THREE.Vector3(0.1, 1.78, 0);

	// ------------------------------------------------------------------ materials
	const loader = new THREE.TextureLoader();
	const [blackTex, foamTex] = await Promise.all([
		loader.loadAsync(`${assetBase}/black.webp`),
		loader.loadAsync(`${assetBase}/foam.webp`),
	]);
	for (const t of [blackTex, foamTex]) {
		t.colorSpace = THREE.SRGBColorSpace;
		t.anisotropy = 4;
	}
	const foam = new THREE.MeshStandardMaterial({ color: 0xffffff, map: foamTex, roughness: 0.92, metalness: 0 });
	const foamInside = new THREE.MeshStandardMaterial({ color: 0xd9d4cc, roughness: 0.95, side: THREE.DoubleSide });
	const paper = new THREE.MeshStandardMaterial({ color: 0xf6f3ec, map: foamTex, roughness: 0.95, side: THREE.DoubleSide });
	const black = new THREE.MeshStandardMaterial({ color: 0xffffff, map: blackTex, roughness: 0.62, metalness: 0 });
	const stickMat = new THREE.MeshStandardMaterial({ color: 0x1a1918, roughness: 0.7 });
	const string = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.9 });
	const wood = new THREE.MeshStandardMaterial({ color: 0xc9a46e, roughness: 0.8 });
	const floorMat = new THREE.ShadowMaterial({ color: 0x3a3228, opacity: 0.16 });

	const geos: THREE.BufferGeometry[] = [];
	const box = (w: number, h: number, d: number, mat: THREE.Material) => {
		const g = new THREE.BoxGeometry(w, h, d);
		geos.push(g);
		const m = new THREE.Mesh(g, mat);
		m.castShadow = true;
		m.receiveShadow = true;
		return m;
	};

	// ------------------------------------------------------------------ the floor: only its shadow shows
	const floorGeo = new THREE.PlaneGeometry(12, 12);
	geos.push(floorGeo);
	const floor = new THREE.Mesh(floorGeo, floorMat);
	floor.rotation.x = -Math.PI / 2;
	floor.receiveShadow = true;
	scene.add(floor);

	/** place a tipped box so its lowest corner rests exactly on `at` (in its parent's space) */
	const restOn = (obj: THREE.Object3D, size: [number, number, number], at: [number, number]) => {
		obj.updateMatrix();
		const r = new THREE.Matrix4().extractRotation(obj.matrix);
		let low: THREE.Vector3 | null = null;
		for (const sx of [-1, 1])
			for (const sy of [-1, 1])
				for (const sz of [-1, 1]) {
					const v = new THREE.Vector3((sx * size[0]) / 2, (sy * size[1]) / 2, (sz * size[2]) / 2).applyMatrix4(r);
					if (!low || v.y < low.y) low = v;
				}
		obj.position.set(at[0] - low!.x, at[1] - low!.y - 0.006, -low!.z);
	};

	// ------------------------------------------------------------------ the sculpture
	// Proportions measured off the photos, in units of the base plate's width (1). From
	// the floor up: a flat plate; a short open-ended foam tube lying on it; a square
	// column standing on that, open at the top; a hollow white box tipped diagonally with
	// its low end wedged in the column; and the big black cube, open on top and stuffed
	// with folded paper, balanced corner-down on the box's raised end, a black stick tied
	// across its top with a white string bow.
	const sculpture = new THREE.Group();
	scene.add(sculpture);

	/** an open-ended rectangular tube of foam board, running along `axis` */
	const tube = (w: number, h: number, d: number, t: number, axis: 'x' | 'y' | 'z', mat: THREE.Material) => {
		const g = new THREE.Group();
		const walls: [number, number, number, number, number, number][] =
			axis === 'z'
				? [[0, h / 2 - t / 2, 0, w, t, d], [0, -h / 2 + t / 2, 0, w, t, d], [w / 2 - t / 2, 0, 0, t, h - 2 * t, d], [-w / 2 + t / 2, 0, 0, t, h - 2 * t, d]]
				: axis === 'x'
					? [[0, h / 2 - t / 2, 0, w, t, d], [0, -h / 2 + t / 2, 0, w, t, d], [0, 0, d / 2 - t / 2, w, h - 2 * t, t], [0, 0, -d / 2 + t / 2, w, h - 2 * t, t]]
					: [[0, 0, d / 2 - t / 2, w, h, t], [0, 0, -d / 2 + t / 2, w, h, t], [w / 2 - t / 2, 0, 0, t, h, d - 2 * t], [-w / 2 + t / 2, 0, 0, t, h, d - 2 * t]];
		for (const [x, y, z, ww, hh, dd] of walls) {
			const m = box(ww, hh, dd, mat);
			m.position.set(x, y, z);
			g.add(m);
		}
		// the inside is a touch darker, in its own shade
		const inner = box(Math.max(0.001, w - 2.2 * t), Math.max(0.001, h - 2.2 * t), Math.max(0.001, d - 2.2 * t), foamInside);
		inner.castShadow = false;
		if (axis === 'z') inner.scale.z = 0.98;
		if (axis === 'x') inner.scale.x = 0.98;
		if (axis === 'y') inner.scale.y = 0.98;
		g.add(inner);
		return g;
	};
	const T = 0.035; // foam board thickness

	// base: plate, the lying tube, a thin rail and a stray chip
	const plate = box(1, 0.045, 0.9, foam);
	plate.position.y = 0.0225;
	const rail = box(0.05, 0.03, 0.5, foam);
	rail.position.set(-0.42, 0.06, 0.1);
	const chip = box(0.13, 0.03, 0.12, foam);
	chip.position.set(0.34, 0.06, 0.24);
	chip.rotation.y = 0.3;
	const PED: [number, number, number] = [0.52, 0.27, 0.46];
	const lying = tube(...PED, T, 'z', foam);
	lying.position.set(0, 0.045 + PED[1] / 2, 0);
	// a wooden dowel stood on the plate beside the tube, leaning up against the column
	const propGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.5, 8);
	geos.push(propGeo);
	const prop = new THREE.Mesh(propGeo, wood);
	prop.castShadow = true;
	prop.position.set(0.24, 0.045 + 0.25, 0.2);
	prop.rotation.set(0.08, 0, 0.12);
	sculpture.add(plate, rail, chip, lying, prop);

	// the column, standing on the lying tube
	const col = new THREE.Group();
	col.position.set(0.02, 0.045 + PED[1], 0);
	sculpture.add(col);
	const H = 0.6;
	const S = 0.34;
	const colTube = tube(S, H, S, T, 'y', foam);
	colTube.position.y = H / 2;
	col.add(colTube);
	const dowelGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.22, 8);
	geos.push(dowelGeo);
	const dowel = new THREE.Mesh(dowelGeo, wood);
	dowel.position.set(0.08, H - 0.02, 0.1);
	dowel.rotation.z = -0.3;
	col.add(dowel);

	// the hollow white box, tipped up to the left, its low end in the column's mouth
	const blockPivot = new THREE.Group();
	blockPivot.position.set(0, H, 0);
	col.add(blockPivot);
	const BLOCK: [number, number, number] = [1.0, 0.55, 0.5];
	const block = new THREE.Group();
	block.add(tube(...BLOCK, T, 'x', foam));
	block.rotation.set(0, 0.12, -0.62);
	restOn(block, BLOCK, [0.12, -0.1]); // its low corner sits down inside the column
	blockPivot.add(block);

	// the black cube, corner-down on the box's raised end
	const cubePivot = new THREE.Group();
	const onTop = new THREE.Vector3(-BLOCK[0] * 0.3, BLOCK[1] / 2 - 0.04, 0).applyEuler(block.rotation).add(block.position);
	cubePivot.position.copy(onTop);
	blockPivot.add(cubePivot);
	const E = 1.32;
	const cube = new THREE.Group();
	cube.rotation.set(0.12, 0.35, -0.42);
	restOn(cube, [E, E, E], [0.34, 0]); // it overhangs to the right, past the column
	cubePivot.add(cube);
	// five painted sides; the top is open
	const blackIn = new THREE.MeshStandardMaterial({ color: 0x141312, roughness: 0.9, side: THREE.DoubleSide });
	for (const [x, y, z, w, h, d] of [
		[0, -E / 2 + T / 2, 0, E, T, E],
		[0, 0, E / 2 - T / 2, E, E, T],
		[0, 0, -E / 2 + T / 2, E, E, T],
		[E / 2 - T / 2, 0, 0, T, E, E - 2 * T],
		[-E / 2 + T / 2, 0, 0, T, E, E - 2 * T],
	] as const) {
		const m = box(w, h, d, black);
		m.position.set(x, y, z);
		cube.add(m);
	}
	const hollow = box(E - 2.4 * T, E - 2 * T, E - 2.4 * T, blackIn);
	hollow.position.y = T * 0.6;
	hollow.castShadow = false;
	cube.add(hollow);

	// folded paper crammed in the open top, spilling out of the high side
	const fold = (w: number, h: number, bend: number) => {
		// a sheet folded once down the middle
		const g = new THREE.Group();
		for (const side of [-1, 1]) {
			const pg = new THREE.PlaneGeometry(w / 2, h);
			geos.push(pg);
			pg.translate((side * w) / 4, 0, 0);
			const m = new THREE.Mesh(pg, paper);
			m.castShadow = true;
			m.receiveShadow = true;
			m.rotation.y = side * bend;
			g.add(m);
		}
		return g;
	};
	let ps = 11;
	const prand = () => ((ps = (ps * 16807) % 2147483647) / 2147483647);
	for (let i = 0; i < 13; i++) {
		// crumpled sheets heaped in one corner of the open top, leaning out over the rim
		const x = E * (0.02 + prand() * 0.36);
		const z = -E * 0.3 + prand() * E * 0.62;
		const tall = 0.3 + prand() * 0.36 + (x / E) * 0.4;
		const f = fold(0.24 + prand() * 0.26, tall, 0.7 + prand() * 1.1);
		f.position.set(x, E / 2 + tall / 2 - 0.16 - prand() * 0.08, z);
		f.rotation.set((prand() - 0.5) * 1.2, prand() * Math.PI, -0.35 - prand() * 0.7);
		cube.add(f);
	}
	// a few lower ones fill the rest of the mouth
	for (let i = 0; i < 6; i++) {
		const f = fold(0.18 + prand() * 0.14, 0.14 + prand() * 0.1, 1 + prand());
		f.position.set(-E * 0.35 + prand() * E * 0.4, E / 2 - 0.04, -E * 0.32 + prand() * E * 0.64);
		f.rotation.set((prand() - 0.5) * 1.4, prand() * Math.PI, (prand() - 0.5) * 1.2);
		cube.add(f);
	}

	// a black stick across the top, tied on with a white string bow
	const SZ = 0.05; // across the middle of the open top, resting on the side walls' rims
	const stick = box(E * 1.4, 0.03, 0.03, stickMat);
	stick.position.set(-0.12, E / 2 + 0.03, SZ);
	stick.rotation.set(0, 0.1, 0.04);
	cube.add(stick);
	for (const [x, y, r, rx, rz] of [
		[-0.42, 0.13, 0.11, 0.3, 0.6],
		[-0.24, 0.12, 0.1, -0.2, -0.7],
		[-0.33, 0.05, 0.035, 0, 0],
	] as const) {
		const g = new THREE.TorusGeometry(r, 0.008, 6, 30);
		geos.push(g);
		const loopMesh = new THREE.Mesh(g, string);
		loopMesh.castShadow = true;
		loopMesh.position.set(x - 0.2, E / 2 + y, SZ);
		loopMesh.rotation.set(rx, 0.3, rz);
		cube.add(loopMesh);
	}
	for (const [x, rz] of [[-0.33, 0.5], [-0.3, -0.35]] as const) {
		const g = new THREE.CylinderGeometry(0.006, 0.006, 0.16, 5);
		geos.push(g);
		const tail = new THREE.Mesh(g, string);
		tail.castShadow = true;
		tail.position.set(x - 0.2, E / 2 - 0.03, SZ + 0.02);
		tail.rotation.set(0.3, 0, rz);
		cube.add(tail);
	}

	// ------------------------------------------------------------------ light
	const hemi = new THREE.HemisphereLight(0xffffff, 0xe2dcd2, 1.9);
	scene.add(hemi);
	const sun = new THREE.DirectionalLight(0xfff4e6, 2.3);
	sun.position.set(-2.2, 4.2, 2.6);
	sun.castShadow = true;
	sun.shadow.mapSize.set(1024, 1024);
	sun.shadow.camera.left = -2;
	sun.shadow.camera.right = 2;
	sun.shadow.camera.top = 3;
	sun.shadow.camera.bottom = -1;
	sun.shadow.radius = 6;
	sun.shadow.bias = -0.0008;
	scene.add(sun);
	const fill = new THREE.DirectionalLight(0xe8eeff, 0.35);
	fill.position.set(3, 1.5, -1);
	scene.add(fill);

	// ------------------------------------------------------------------ physics
	// The three balanced parts come off their parents and become loose objects in the
	// world, each with its own body. Standing, they're held still exactly where the
	// sculpture puts them (it balances better than real physics would allow); knocked,
	// they're let go.
	scene.updateMatrixWorld(true);
	// the two joints the balance sways about: column into block, block under cube
	const J1 = blockPivot.getWorldPosition(new THREE.Vector3());
	const J2 = cubePivot.getWorldPosition(new THREE.Vector3());
	const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -18, 0) });
	world.allowSleep = true;
	world.defaultContactMaterial.friction = 0.55;
	world.defaultContactMaterial.restitution = 0.18;
	world.addBody(new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane(), quaternion: new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0) }));
	// unseen walls, far enough out that they're only felt when a piece would roll off screen
	for (const [x, z, ry] of [[1.7, 0, -Math.PI / 2], [-1.7, 0, Math.PI / 2], [0, 1.5, Math.PI], [0, -1.5, 0]] as const) {
		const wall = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane() });
		wall.position.set(x, 0, z);
		wall.quaternion.setFromEuler(0, ry, 0);
		world.addBody(wall);
	}
	{
		// the base doesn't move: the plate and the foam tube lying on it
		const b = new CANNON.Body({ type: CANNON.Body.STATIC });
		b.addShape(new CANNON.Box(new CANNON.Vec3(0.5, 0.0225, 0.45)), new CANNON.Vec3(0, 0.0225, 0));
		b.addShape(new CANNON.Box(new CANNON.Vec3(PED[0] / 2, PED[1] / 2, PED[2] / 2)), new CANNON.Vec3(0, 0.045 + PED[1] / 2, 0));
		world.addBody(b);
	}

	interface Part {
		obj: THREE.Object3D;
		body: CANNON.Body;
		mass: number;
		home: { p: THREE.Vector3; q: THREE.Quaternion };
	}
	const makePart = (obj: THREE.Object3D, half: [number, number, number], offset: [number, number, number], mass: number): Part => {
		scene.attach(obj); // keeps where it is in the world, now free of the stack
		const body = new CANNON.Body({ mass, type: CANNON.Body.KINEMATIC, sleepSpeedLimit: 0.12, sleepTimeLimit: 0.6 });
		body.addShape(new CANNON.Box(new CANNON.Vec3(...half)), new CANNON.Vec3(...offset));
		body.position.set(obj.position.x, obj.position.y, obj.position.z);
		body.quaternion.set(obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w);
		body.linearDamping = 0.05;
		body.angularDamping = 0.12;
		world.addBody(body);
		return { obj, body, mass, home: { p: obj.position.clone(), q: obj.quaternion.clone() } };
	};
	// bottom to top: knocking one brings down everything above it
	const parts: Part[] = [
		makePart(cube, [E / 2, E / 2, E / 2], [0, 0, 0], 0.8),
		makePart(block, [BLOCK[0] / 2, BLOCK[1] / 2, BLOCK[2] / 2], [0, 0, 0], 0.5),
		makePart(col, [S / 2, H / 2, S / 2], [0, H / 2, 0], 0.9),
	].reverse();

	// ------------------------------------------------------------------ tilting
	const ZA = new THREE.Vector3(0, 0, 1);
	const about = (p: THREE.Vector3, a: number) =>
		new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationAxis(ZA, a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
	const homeM = parts.map((p) => new THREE.Matrix4().compose(p.home.p, p.home.q, new THREE.Vector3(1, 1, 1)));
	const MAX_TILT = reducedMotion ? 0.2 : 0.38; // at the screen's edges
	const FALL_TILT = 0.27; // held past this, it can't hold on
	let tilt = 0; // the plate, + is anticlockwise as you look at it
	let tiltV = 0;
	let tiltA = 0;
	let over = 0; // how long it has been tilted too far
	let grace = 1; // eases the tilt back in after it has stacked itself up
	let held = false; // just stacked up: the table stays level until the cursor moves again
	const sway = [0, 0]; // the block on the column, the cube on the block
	const swayV = [0, 0];
	const tmp = new THREE.Matrix4();
	const sc = new THREE.Vector3();
	const pose = () => {
		const lift = 0.5 * Math.abs(Math.sin(tilt)); // the plate's low edge stays on the table
		sculpture.position.y = lift;
		sculpture.rotation.z = tilt;
		const base = new THREE.Matrix4().makeTranslation(0, lift, 0).multiply(about(new THREE.Vector3(), tilt));
		const j1 = about(J1, sway[0]);
		const j2 = about(J2, sway[1]);
		const ms = [base.clone().multiply(homeM[0]), base.clone().multiply(j1).multiply(homeM[1]), base.clone().multiply(j1).multiply(j2).multiply(homeM[2])];
		parts.forEach((p, i) => {
			tmp.copy(ms[i]).decompose(p.obj.position, p.obj.quaternion, sc);
			p.body.position.set(p.obj.position.x, p.obj.position.y, p.obj.position.z);
			p.body.quaternion.set(p.obj.quaternion.x, p.obj.quaternion.y, p.obj.quaternion.z, p.obj.quaternion.w);
		});
	};
	const balance = (dt: number) => {
		if (!held) grace = Math.min(1, grace + dt / 1.2);
		const want = -aim * MAX_TILT * grace;
		const prevV = tiltV;
		tiltV += ((want - tilt) * 28 - tiltV * 9) * dt;
		tilt += tiltV * dt;
		tiltA = (tiltV - prevV) / Math.max(dt, 1e-4);
		// each piece leans against the tilt, a beat late, and the jolt of the table rocks it
		const lean = [-0.75, -0.45];
		const k = [70, 45];
		const c = [5, 3.2];
		for (let i = 0; i < 2; i++) {
			const acc = (lean[i] * tilt - sway[i]) * k[i] - swayV[i] * c[i] - tiltA * 0.05 * (i + 1);
			swayV[i] += acc * dt;
			sway[i] = clamp(sway[i] + swayV[i] * dt, -0.5, 0.5);
		}
		over = Math.abs(tilt) > FALL_TILT ? over + dt : 0;
		pose();
		if (over > 0.25) {
			// it tips toward the low side
			const side = Math.sign(-tilt);
			const right = new THREE.Vector3(Math.cos(0.42), 0, -Math.sin(0.42)).multiplyScalar(side);
			const at = parts[0].obj.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, H * 0.8, 0));
			knock(0, at, right);
		}
	};

	type Mode = 'standing' | 'fallen' | 'restacking';
	let mode: Mode = 'standing';
	let still = 0; // how long everything loose has been lying still
	let fallenFor = 0;
	let restackT = 0;
	const from: { p: THREE.Vector3; q: THREE.Quaternion }[] = parts.map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() }));

	const knock = (i: number, point: THREE.Vector3, dir: THREE.Vector3) => {
		if (mode === 'restacking') return;
		for (let j = i; j < parts.length; j++) {
			const b = parts[j].body;
			if (b.type !== CANNON.Body.DYNAMIC) {
				b.type = CANNON.Body.DYNAMIC;
				b.mass = parts[j].mass;
				b.updateMassProperties();
				b.velocity.setZero();
				b.angularVelocity.setZero();
			}
			b.wakeUp();
		}
		const b = parts[i].body;
		const push = dir
			.clone()
			.setY(0)
			.normalize()
			.multiplyScalar((reducedMotion ? 1.4 : 2.6) * (i === 0 ? 1.6 : 1))
			.setY(0.9);
		b.applyImpulse(new CANNON.Vec3(push.x * b.mass, push.y * b.mass, push.z * b.mass), new CANNON.Vec3(point.x, point.y, point.z));
		mode = 'fallen';
		still = 0;
		fallenFor = 0;
	};

	const smooth = (t: number) => t * t * (3 - 2 * t);
	const step = (dt: number) => {
		if (mode === 'standing') balance(dt);
		else {
			// the plate settles flat while the pieces are down
			tiltV += (-tilt * 28 - tiltV * 9) * dt;
			tilt += tiltV * dt;
			sway[0] = sway[1] = swayV[0] = swayV[1] = 0;
			sculpture.position.y = 0.5 * Math.abs(Math.sin(tilt));
			sculpture.rotation.z = tilt;
		}
		if (mode === 'fallen') {
			world.step(1 / 60, dt, 4);
			fallenFor += dt;
			const quiet = parts.every((p) => p.body.type !== CANNON.Body.DYNAMIC || p.body.sleepState === CANNON.Body.SLEEPING || (p.body.velocity.length() < 0.15 && p.body.angularVelocity.length() < 0.25));
			still = quiet ? still + dt : 0;
			// a breath on the floor, then it puts itself back together
			if (still > 1.2 || fallenFor > 5) {
				mode = 'restacking';
				restackT = 0;
				parts.forEach((p, i) => {
					from[i].p.copy(p.obj.position);
					from[i].q.copy(p.obj.quaternion);
					p.body.type = CANNON.Body.KINEMATIC;
					p.body.velocity.setZero();
					p.body.angularVelocity.setZero();
					p.body.updateMassProperties();
				});
			}
			for (const p of parts) {
				p.obj.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
				p.obj.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
			}
		} else if (mode === 'restacking') {
			// bottom first: each lifts in a little arc and settles onto the one below
			restackT += dt;
			const EACH = reducedMotion ? 0.6 : 1.1;
			const GAPT = EACH * 0.55;
			let done = true;
			parts.forEach((p, i) => {
				const t = clamp((restackT - i * GAPT) / EACH, 0, 1);
				if (t < 1) done = false;
				const k = smooth(t);
				const moved = from[i].p.distanceTo(p.home.p) > 0.01;
				p.obj.position.lerpVectors(from[i].p, p.home.p, k);
				if (moved) p.obj.position.y += Math.sin(Math.PI * k) * 0.45;
				p.obj.quaternion.slerpQuaternions(from[i].q, p.home.q, k);
			});
			if (done) {
				mode = 'standing';
				grace = 0;
				held = true;
				over = 0;
				for (const p of parts) {
					p.body.position.set(p.home.p.x, p.home.p.y, p.home.p.z);
					p.body.quaternion.set(p.home.q.x, p.home.q.y, p.home.q.z, p.home.q.w);
					p.body.previousPosition.copy(p.body.position);
					p.body.interpolatedPosition.copy(p.body.position);
					p.body.wakeUp();
				}
			}
		}
		wide += ((mode === 'fallen' ? 1 : 0) - wide) * Math.min(1, dt * 1.6);
	};

	// ------------------------------------------------------------------ camera + size
	let aim = 0; // -1 .. 1, where the hand is across the screen
	let wide = 0; // 0 standing .. 1 when it's all on the floor: the view steps back to take it in
	let w = 1;
	let h = 1;
	const frame = () => {
		// keep the whole sculpture (about 1.8 wide, 3 tall) comfortably on screen
		const aspect = w / h;
		const fov = (camera.fov * Math.PI) / 180;
		const needH = 4.5;
		const needW = 2.4 + wide * 1.6;
		const distH = needH / 2 / Math.tan(fov / 2);
		const distW = needW / 2 / (Math.tan(fov / 2) * aspect);
		const dist = Math.max(distH, distW);
		const az = 0.42;
		const el = 0.2 + wide * 0.18;
		const look = target.clone();
		look.y -= wide * 1.0;
		camera.position.set(
			look.x + dist * Math.cos(el) * Math.sin(az),
			look.y + dist * Math.sin(el),
			look.z + dist * Math.cos(el) * Math.cos(az),
		);
		camera.lookAt(look);
	};
	const resize = () => {
		const r = root.getBoundingClientRect();
		w = Math.max(1, r.width);
		h = Math.max(1, r.height);
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
	};
	const ro = new ResizeObserver(resize);
	ro.observe(root);
	resize();

	// ------------------------------------------------------------------ input
	const onMove = (ev: PointerEvent) => {
		const r = canvas.getBoundingClientRect();
		aim = clamp((ev.clientX - r.left - r.width / 2) / (r.width / 2), -1, 1);
		held = false;
	};

	addEventListener('pointermove', onMove);
	addEventListener('pointerdown', onMove);

	if (import.meta.env.DEV)
		(window as any).__cube = {
			aim: (a: number) => (aim = a),
			knock: (i = 2) => knock(i, parts[i].obj.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, i === 0 ? 0.5 : 0.1, 0)), new THREE.Vector3(-1, 0, -0.3)),
			/** run the clock forward, for checking without a visible tab */
			run(sec: number) {
				for (let t = 0; t < sec; t += 1 / 60) step(1 / 60);
			},
			get state() {
				return { mode, still, tilt, sway: [...sway], parts: parts.map((p) => p.body.position.toArray().map((v) => +v.toFixed(2))) };
			},
		};

	const stop = loop((dt) => {
		step(dt);
		frame();
		renderer.render(scene, camera);
	});

	return () => {
		stop();
		ro.disconnect();
		removeEventListener('pointermove', onMove);
		removeEventListener('pointerdown', onMove);
		for (const g of geos) g.dispose();
		for (const m of [foam, foamInside, paper, black, blackIn, stickMat, string, wood, floorMat]) m.dispose();
		blackTex.dispose();
		foamTex.dispose();
		renderer.dispose();
		canvas.remove();
	};
}
