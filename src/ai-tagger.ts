import { Notice, Vault } from "obsidian";
import type { AITagResult } from "./types";
import * as path from "path";
import * as fs from "fs";

const MODEL_ID = "Xenova/vit-gpt2-image-captioning";

// Common stop words to filter from tags
const STOP_WORDS = new Set([
	"a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
	"have", "has", "had", "do", "does", "did", "will", "would", "could",
	"should", "may", "might", "shall", "can", "need", "dare", "ought",
	"used", "to", "of", "in", "for", "on", "with", "at", "by", "from",
	"up", "about", "into", "through", "during", "before", "after",
	"above", "below", "between", "out", "off", "over", "under", "again",
	"further", "then", "once", "here", "there", "when", "where", "why",
	"how", "all", "both", "each", "few", "more", "most", "other", "some",
	"such", "no", "nor", "not", "only", "own", "same", "so", "than",
	"too", "very", "just", "because", "as", "until", "while", "and",
	"but", "or", "if", "it", "its", "this", "that", "these", "those",
]);

export class AITagger {
	private pipeline: any = null;
	private pluginDir: string;

	constructor(
		private vault: Vault,
		pluginDir: string
	) {
		this.pluginDir = pluginDir;
	}

	get modelCacheDir(): string {
		return path.join(this.pluginDir, "models");
	}

	get isAvailable(): boolean {
		try {
			require.resolve("@huggingface/transformers");
			return true;
		} catch {
			return false;
		}
	}

	async downloadModel(onProgress?: (progress: number) => void): Promise<void> {
		if (!this.isAvailable) {
			throw new Error(
				"@huggingface/transformers is not installed. Install it with: npm install @huggingface/transformers"
			);
		}

		const { pipeline, env } = require("@huggingface/transformers");

		// Configure cache to plugin directory
		env.cacheDir = this.modelCacheDir;
		env.allowLocalModels = true;

		// Download by initializing the pipeline
		this.pipeline = await pipeline("image-to-text", MODEL_ID, {
			progress_callback: (data: any) => {
				if (data.status === "progress" && data.progress !== undefined) {
					onProgress?.(data.progress);
				}
			},
		});
	}

	async tagImage(imagePath: string): Promise<AITagResult | null> {
		if (!this.pipeline) {
			await this.ensurePipeline();
		}
		if (!this.pipeline) return null;

		try {
			// Read image from vault as array buffer
			const imageData = await this.vault.adapter.readBinary(imagePath);
			const buffer = Buffer.from(imageData);
			const base64 = buffer.toString("base64");

			// Determine mime type from extension
			const ext = imagePath.split(".").pop()?.toLowerCase() || "jpg";
			const mimeTypes: Record<string, string> = {
				jpg: "image/jpeg",
				jpeg: "image/jpeg",
				png: "image/png",
				gif: "image/gif",
				webp: "image/webp",
			};
			const mime = mimeTypes[ext] || "image/jpeg";
			const dataUrl = `data:${mime};base64,${base64}`;

			const result = await this.pipeline(dataUrl);

			if (!result || result.length === 0) return null;

			const caption: string = result[0].generated_text?.trim() || "";
			if (!caption) return null;

			const tags = this.extractTags(caption);

			return { caption, tags };
		} catch (err) {
			console.error("Pinterest AI tagger error:", err);
			return null;
		}
	}

	private extractTags(caption: string): string[] {
		const words = caption
			.toLowerCase()
			.replace(/[^a-z0-9\s-]/g, "")
			.split(/\s+/)
			.filter((w) => w.length > 2 && !STOP_WORDS.has(w));

		// Deduplicate while preserving order
		return [...new Set(words)];
	}

	private async ensurePipeline(): Promise<void> {
		if (!this.isAvailable) return;

		try {
			const { pipeline, env } = require("@huggingface/transformers");
			env.cacheDir = this.modelCacheDir;
			env.allowLocalModels = true;

			this.pipeline = await pipeline("image-to-text", MODEL_ID);
		} catch (err) {
			console.error("Pinterest: Failed to load AI model:", err);
			this.pipeline = null;
		}
	}

	async deleteModel(): Promise<void> {
		this.pipeline = null;

		try {
			if (fs.existsSync(this.modelCacheDir)) {
				fs.rmSync(this.modelCacheDir, { recursive: true, force: true });
			}
		} catch (err) {
			console.error("Pinterest: Failed to delete model:", err);
			throw err;
		}
	}

	isModelDownloaded(): boolean {
		try {
			return fs.existsSync(this.modelCacheDir) &&
				fs.readdirSync(this.modelCacheDir).length > 0;
		} catch {
			return false;
		}
	}
}
