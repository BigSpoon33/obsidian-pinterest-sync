import type { Plugin } from "obsidian";
import type { SyncManifest, SyncedPin } from "./types";

const MANIFEST_FILE = "sync-manifest.json";
const MANIFEST_VERSION = 1;

export class SyncManifestManager {
	private manifest: SyncManifest;

	constructor(private plugin: Plugin) {
		this.manifest = this.emptyManifest();
	}

	private emptyManifest(): SyncManifest {
		return { version: MANIFEST_VERSION, lastSync: 0, pins: {} };
	}

	async load(): Promise<void> {
		try {
			const data = await this.plugin.app.vault.adapter.read(
				`${this.plugin.manifest.dir}/${MANIFEST_FILE}`
			);
			const parsed = JSON.parse(data);
			if (parsed.version === MANIFEST_VERSION) {
				this.manifest = parsed;
			} else {
				this.manifest = this.emptyManifest();
			}
		} catch {
			this.manifest = this.emptyManifest();
		}
	}

	async save(): Promise<void> {
		await this.plugin.app.vault.adapter.write(
			`${this.plugin.manifest.dir}/${MANIFEST_FILE}`,
			JSON.stringify(this.manifest, null, "\t")
		);
	}

	hasPinId(pinId: string): boolean {
		return pinId in this.manifest.pins;
	}

	addPin(pin: SyncedPin): void {
		this.manifest.pins[pin.pinId] = pin;
	}

	getPin(pinId: string): SyncedPin | undefined {
		return this.manifest.pins[pinId];
	}

	updateLastSync(): void {
		this.manifest.lastSync = Date.now();
	}

	get pinCount(): number {
		return Object.keys(this.manifest.pins).length;
	}
}
