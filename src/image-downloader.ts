import { requestUrl, Vault, Notice } from "obsidian";
import type { PinterestPin, ImageResolution, SyncProgress } from "./types";

const CONCURRENT_DOWNLOADS = 10;

export class ImageDownloader {
	constructor(
		private vault: Vault,
		private attachmentsFolder: string
	) {}

	async downloadPins(
		pins: PinterestPin[],
		boardSlug: string,
		resolution: ImageResolution,
		progress: SyncProgress,
		onBatchComplete?: () => Promise<void>
	): Promise<Map<string, string>> {
		const results = new Map<string, string>();
		const folder = `${this.attachmentsFolder}/${boardSlug}`;

		await this.ensureFolder(folder);

		// Process in batches of CONCURRENT_DOWNLOADS
		for (let i = 0; i < pins.length; i += CONCURRENT_DOWNLOADS) {
			if (progress.cancelled) break;

			const batch = pins.slice(i, i + CONCURRENT_DOWNLOADS);
			const settled = await Promise.allSettled(
				batch.map((pin) => this.downloadPin(pin, folder, resolution))
			);

			for (let j = 0; j < settled.length; j++) {
				const result = settled[j];
				if (result.status === "fulfilled" && result.value) {
					results.set(batch[j].id, result.value);
				}
			}

			progress.current = Math.min(i + CONCURRENT_DOWNLOADS, pins.length);
			progress.detail = `Downloaded ${progress.current}/${pins.length} images`;

			if (onBatchComplete) {
				await onBatchComplete();
			}
		}

		return results;
	}

	private async downloadPin(
		pin: PinterestPin,
		folder: string,
		resolution: ImageResolution
	): Promise<string | null> {
		const imageUrl = this.getImageUrl(pin, resolution);
		if (!imageUrl) return null;

		const ext = this.getExtension(imageUrl);
		const filePath = `${folder}/${pin.id}.${ext}`;

		// Skip if already exists
		if (await this.vault.adapter.exists(filePath)) {
			return filePath;
		}

		try {
			const response = await requestUrl({ url: imageUrl });
			await this.vault.createBinary(filePath, response.arrayBuffer);
			return filePath;
		} catch (err) {
			console.error(`Pinterest: Failed to download pin ${pin.id}:`, err);
			return null;
		}
	}

	private getImageUrl(pin: PinterestPin, resolution: ImageResolution): string | null {
		if (!pin.media?.images) return null;

		const images = pin.media.images;

		// Pinterest API v5 returns images keyed by resolution
		// Try requested resolution first, then fall back to largest available
		const preferenceOrder: string[] =
			resolution === "original"
				? ["originals", "1200x", "600x", "400x300", "236x"]
				: [resolution, "originals", "1200x", "600x", "400x300", "236x"];

		for (const key of preferenceOrder) {
			if (images[key]?.url) {
				return images[key].url;
			}
		}

		// Fall back to first available image
		const keys = Object.keys(images);
		if (keys.length > 0 && images[keys[0]]?.url) {
			return images[keys[0]].url;
		}

		return null;
	}

	private getExtension(url: string): string {
		try {
			const pathname = new URL(url).pathname;
			const ext = pathname.split(".").pop()?.toLowerCase();
			if (ext && ["jpg", "jpeg", "png", "gif", "webp"].includes(ext)) {
				return ext;
			}
		} catch {
			// fall through
		}
		return "jpg";
	}

	private async ensureFolder(path: string): Promise<void> {
		if (!(await this.vault.adapter.exists(path))) {
			await this.vault.createFolder(path);
		}
	}
}

export function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}
