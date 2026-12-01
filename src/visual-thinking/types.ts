// Contract between the shared wall and each piece hung on it.
// Every piece owns its whole world: rendering, interaction, physics, palette.
// Space is reserved for the wall (moving between pieces); pieces never see it.

export interface PieceContext {
	/** full-viewport layer the piece may fill however it likes */
	root: HTMLElement;
	/** user asked the OS for less motion */
	reducedMotion: boolean;
	/** where this piece's files live in /public */
	assetBase: string;
}

/** returns a cleanup function, called once the piece has slid off screen */
export type Mount = (ctx: PieceContext) => Promise<() => void> | (() => void);

export interface PieceEntry {
	/** wall colour while this piece is on screen */
	background: string;
	assetBase: string;
	load: () => Promise<{ mount: Mount }>;
}
