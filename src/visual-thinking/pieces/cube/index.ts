// The balancing sculpture, rebuilt in 3D from four photos of it: a white foam base and
// column, a white block tipped on top, and the big brushy black cube balanced on that,
// with paper scraps poking out of it and a stick tied across its top with string.
//
//  move / drag / tilt the phone   it leans left and right with you; each stacked part
//                                 follows a beat late, like a balancing act, and the view
//                                 turns a little so you can see round it. Let go and it
//                                 sways back to rest.

import * as THREE from 'three';
import type { PieceContext } from '../../types';
import { loop } from '../../lib/surface';

const WALL = '#e8e6e1';
const MAX_LEAN = 0.11; // radians the whole sculpture leans at the edge of the screen

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** a part that leans on the one below it, lagging behind and overshooting a little */
interface Joint {
	group: THREE.Group;
	angle: number;
	vel: number;
	k: number; // springiness back to upright
	c: number; // damping
	couple: number; // how hard the part below's swing throws it
}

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
	canvas.setAttribute('aria-label', 'a balancing sculpture of white blocks and a black cube; move to make it lean');
	root.appendChild(canvas);

	const scene = new THREE.Scene();
	scene.background = new THREE.Color(WALL);
	const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
	const target = new THREE.Vector3(0.05, 1.15, 0);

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
	// units: the base plate is 1 wide; y is up; everything leans about the plate's centre
	const sculpture = new THREE.Group();
	scene.add(sculpture);

	// base: plate, a foam tube lying across it, a thin rail and a stray chip
	const plate = box(1, 0.04, 1, foam);
	plate.position.y = 0.02;
	const rail = box(0.05, 0.03, 0.52, foam);
	rail.position.set(-0.42, 0.055, 0.12);
	const chip = box(0.13, 0.02, 0.12, foam);
	chip.position.set(0.33, 0.05, 0.2);
	chip.rotation.y = 0.3;
	const lying = box(0.58, 0.2, 0.42, foam);
	lying.position.set(0.0, 0.14, 0.04);
	sculpture.add(plate, rail, chip, lying);

	// the column: a square tube, open at the top
	const col = new THREE.Group();
	col.position.set(0.02, 0.24, 0);
	sculpture.add(col);
	const H = 0.62;
	const S = 0.25;
	const T = 0.018;
	const walls = [
		[0, H / 2, S / 2 - T / 2, S, H, T],
		[0, H / 2, -S / 2 + T / 2, S, H, T],
		[S / 2 - T / 2, H / 2, 0, T, H, S - 2 * T],
		[-S / 2 + T / 2, H / 2, 0, T, H, S - 2 * T],
	];
	for (const [x, y, z, w, h, d] of walls) {
		const m = box(w, h, d, foam);
		m.position.set(x, y, z);
		col.add(m);
	}
	const insideFloor = box(S - 2 * T, 0.01, S - 2 * T, foamInside);
	insideFloor.position.y = H - 0.12;
	col.add(insideFloor);
	// the wooden dowel that holds it all, showing in the gap above the column
	const dowelGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8);
	geos.push(dowelGeo);
	const dowel = new THREE.Mesh(dowelGeo, wood);
	dowel.position.set(0.02, H + 0.02, 0.02);
	col.add(dowel);

	// the white block tipped on the column
	const blockPivot = new THREE.Group();
	blockPivot.position.set(0, H, 0);
	col.add(blockPivot);
	const BLOCK: [number, number, number] = [0.6, 0.33, 0.42];
	const block = box(...BLOCK, foam);
	block.rotation.set(0, 0.1, 0.52);
	restOn(block, BLOCK, [-0.05, 0]); // its low corner sits on the column's rim
	blockPivot.add(block);

	// the black cube balanced on the block's upper end, with everything stuck to it
	// the cube's pivot is a point on the block's upper face, near its raised end
	const cubePivot = new THREE.Group();
	const onTop = new THREE.Vector3(BLOCK[0] * 0.36, BLOCK[1] / 2 - 0.03, 0).applyEuler(block.rotation).add(block.position);
	cubePivot.position.copy(onTop);
	blockPivot.add(cubePivot);
	const E = 0.8;
	const cube = new THREE.Group();
	cube.rotation.set(0.22, 0.42, -0.5);
	restOn(cube, [E, E, E], [0, 0]);
	cubePivot.add(cube);
	cube.add(box(E, E, E, black));

	// paper scraps poking out of the top
	const scraps: [number, number, number, number, number, number, number, number][] = [
		// x, z, w, h, rotX, rotY, rotZ, lift — crumpled paper crowding the cube's raised corner
		[0.22, 0.05, 0.2, 0.3, -0.3, 0.4, -0.25, 0.06],
		[0.3, -0.14, 0.16, 0.24, 0.35, -0.3, -0.4, 0.04],
		[0.12, 0.2, 0.15, 0.2, -0.5, 0.9, 0.2, 0.02],
		[0.32, 0.2, 0.12, 0.2, 0.2, 1.2, -0.6, 0.03],
		[0.06, -0.08, 0.12, 0.16, 0.6, 0.2, 0.35, 0.01],
		[0.2, -0.28, 0.14, 0.18, -0.4, -0.8, 0.5, 0.02],
		[0.34, 0.0, 0.1, 0.26, 0.1, 0.6, -0.9, 0.05],
		[0.16, 0.3, 0.11, 0.14, 0.7, 1.6, 0.1, 0.0],
	];
	for (const [x, z, w, h, rx, ry, rz, lift] of scraps) {
		const g = new THREE.PlaneGeometry(w, h);
		geos.push(g);
		const m = new THREE.Mesh(g, paper);
		m.castShadow = true;
		m.position.set(x, E / 2 + h / 2 - 0.04 + lift, z);
		m.rotation.set(rx, ry, rz);
		cube.add(m);
	}

	// a black stick across the top, tied on with white string
	const stick = box(1.0, 0.024, 0.024, stickMat);
	stick.position.set(-0.1, E / 2 + 0.02, -0.3);
	stick.rotation.set(0, 0.08, 0.05);
	cube.add(stick);
	for (const [x, r, rot] of [
		[-0.36, 0.06, 0.4],
		[-0.27, 0.05, -0.5],
	] as const) {
		const g = new THREE.TorusGeometry(r, 0.005, 6, 28);
		geos.push(g);
		const loopMesh = new THREE.Mesh(g, string);
		loopMesh.castShadow = true;
		loopMesh.position.set(x, E / 2 + 0.07, -0.3);
		loopMesh.rotation.set(0.2, 0.3, rot);
		cube.add(loopMesh);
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

	// ------------------------------------------------------------------ balancing
	const base: Joint = { group: sculpture, angle: 0, vel: 0, k: 26, c: 6.5, couple: 0 };
	const chain: Joint[] = [
		{ group: col, angle: 0, vel: 0, k: 70, c: 4.5, couple: 0.5 },
		{ group: blockPivot, angle: 0, vel: 0, k: 55, c: 3.6, couple: 0.8 },
		{ group: cubePivot, angle: 0, vel: 0, k: 38, c: 2.8, couple: 1.1 },
	];
	const rest = chain.map((j) => j.group.rotation.z);

	let aim = 0; // -1 .. 1, where the hand (or the phone's tilt) is asking it to lean
	let shown = 0; // the same, smoothed, for the camera
	let lastInput = -10;
	let clock = 0;

	const step = (dt: number) => {
		clock += dt;
		const idle = clock - lastInput > 2.5;
		// left alone, it breathes: the smallest sway, like it's always just about balancing
		const breathe = idle && !reducedMotion ? Math.sin(clock * 0.9) * 0.18 : 0;
		const want = idle ? breathe : aim;
		const targetLean = -want * MAX_LEAN;

		const prevVel = base.vel;
		base.vel += ((targetLean - base.angle) * base.k - base.vel * base.c) * dt;
		base.angle += base.vel * dt;
		let parentAcc = (base.vel - prevVel) / Math.max(dt, 1e-3);
		for (const j of chain) {
			const pv = j.vel;
			// each part is thrown by the swing of the parts below it, then springs back upright
			j.vel += (-j.angle * j.k - j.vel * j.c - parentAcc * j.couple * 0.4) * dt;
			j.vel = clamp(j.vel, -3, 3);
			j.angle = clamp(j.angle + j.vel * dt, -0.25, 0.25);
			parentAcc += (j.vel - pv) / Math.max(dt, 1e-3);
		}
		base.group.rotation.z = base.angle;
		chain.forEach((j, i) => (j.group.rotation.z = rest[i] + j.angle));

		shown += (want - shown) * Math.min(1, dt * 1.5);
	};

	// ------------------------------------------------------------------ camera + size
	let w = 1;
	let h = 1;
	const frame = () => {
		// keep the whole sculpture (about 1.5 wide, 2.1 tall) comfortably on screen
		const aspect = w / h;
		const fov = (camera.fov * Math.PI) / 180;
		const needH = 3.2;
		const needW = 2.0;
		const distH = needH / 2 / Math.tan(fov / 2);
		const distW = needW / 2 / (Math.tan(fov / 2) * aspect);
		const dist = Math.max(distH, distW);
		const az = 0.42 + shown * 0.28; // the view turns a little with the lean
		const el = 0.2;
		camera.position.set(
			target.x + dist * Math.cos(el) * Math.sin(az),
			target.y + dist * Math.sin(el),
			target.z + dist * Math.cos(el) * Math.cos(az),
		);
		camera.lookAt(target);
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
	const toAim = (cx: number) => clamp((cx - w / 2) / (w / 2), -1, 1);
	let dragging = false;
	const onMove = (ev: PointerEvent) => {
		if (ev.pointerType !== 'mouse' && !dragging) return;
		aim = toAim(ev.clientX);
		lastInput = clock;
	};
	const onDown = (ev: PointerEvent) => {
		dragging = true;
		aim = toAim(ev.clientX);
		lastInput = clock;
		askForTilt();
	};
	const onUp = () => {
		dragging = false;
	};
	const onLeave = () => {
		aim = 0;
	};
	// phones: lean the phone and it leans (iOS asks for permission on the first touch)
	let tiltAsked = false;
	const onTilt = (ev: DeviceOrientationEvent) => {
		if (ev.gamma == null || dragging) return;
		aim = clamp(ev.gamma / 30, -1, 1);
		lastInput = clock;
	};
	const askForTilt = () => {
		if (tiltAsked) return;
		tiltAsked = true;
		const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
		if (D && typeof D.requestPermission === 'function') {
			D.requestPermission()
				.then((r) => r === 'granted' && addEventListener('deviceorientation', onTilt))
				.catch(() => {});
		}
	};
	if (window.DeviceOrientationEvent && typeof (window.DeviceOrientationEvent as any).requestPermission !== 'function') {
		addEventListener('deviceorientation', onTilt);
		tiltAsked = true;
	}

	addEventListener('pointermove', onMove);
	canvas.addEventListener('pointerdown', onDown);
	addEventListener('pointerup', onUp);
	addEventListener('pointercancel', onUp);
	document.documentElement.addEventListener('pointerleave', onLeave);

	if (import.meta.env.DEV)
		(window as any).__cube = {
			set aim(v: number) {
				aim = v;
				lastInput = clock;
			},
			get state() {
				return { lean: base.angle, parts: chain.map((j) => j.angle), shown };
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
		canvas.removeEventListener('pointerdown', onDown);
		removeEventListener('pointerup', onUp);
		removeEventListener('pointercancel', onUp);
		document.documentElement.removeEventListener('pointerleave', onLeave);
		removeEventListener('deviceorientation', onTilt);
		for (const g of geos) g.dispose();
		for (const m of [foam, foamInside, paper, black, stickMat, string, wood, floorMat]) m.dispose();
		blackTex.dispose();
		foamTex.dispose();
		renderer.dispose();
		canvas.remove();
	};
}
