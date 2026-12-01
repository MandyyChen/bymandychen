// Contract between the shared stage and each artwork.
// Every artwork owns its whole world: rendering, interaction, physics, palette.

export interface ExperienceContext {
	/** full-viewport element the artwork may fill however it likes */
	root: HTMLElement;
	/** user asked the OS for less motion */
	reducedMotion: boolean;
	/** where this artwork's files live in /public */
	assetBase: string;
}

/** returns a cleanup function */
export type Mount = (ctx: ExperienceContext) => Promise<() => void> | (() => void);

export interface ExperienceEntry {
	/** url segment: /visual-thinking/<id>/ */
	id: string;
	/** colour behind the artwork while it loads */
	background: string;
	assetBase: string;
	load: () => Promise<{ mount: Mount }>;
}
