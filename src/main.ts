import { Plugin, Notice } from "obsidian";
import { DEFAULT_SETTINGS, type PinterestSyncSettings, type PinterestTokenResponse } from "./types";
import { PinterestAuth } from "./pinterest-auth";
import { PinterestAPI } from "./pinterest-api";
import { PinterestSyncSettingTab } from "./settings";
import { SyncEngine } from "./sync-engine";
import { SyncManifestManager } from "./sync-manifest";
import { AITagger } from "./ai-tagger";

const SYNC_INTERVALS: Record<string, number> = {
	hourly: 60 * 60 * 1000,
	"6h": 6 * 60 * 60 * 1000,
	daily: 24 * 60 * 60 * 1000,
	weekly: 7 * 24 * 60 * 60 * 1000,
};

export default class PinterestSyncPlugin extends Plugin {
	settings: PinterestSyncSettings = DEFAULT_SETTINGS;
	auth: PinterestAuth;
	api: PinterestAPI;
	syncEngine: SyncEngine;
	manifest_manager: SyncManifestManager;
	aiTagger: AITagger;
	private autoSyncInterval: number | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.auth = new PinterestAuth();
		this.api = new PinterestAPI(
			this.auth,
			this.settings,
			() => this.saveSettings()
		);
		this.syncEngine = new SyncEngine(this);
		this.manifest_manager = new SyncManifestManager(this);
		this.aiTagger = new AITagger(
			this.app.vault,
			this.manifest.dir || ""
		);

		// Check AI model state on load
		this.settings.aiModelDownloaded = this.aiTagger.isModelDownloaded();

		this.addSettingTab(new PinterestSyncSettingTab(this.app, this));

		this.addCommand({
			id: "sync-now",
			name: "Sync now",
			callback: () => this.runSync(),
		});

		this.addCommand({
			id: "connect-pinterest",
			name: "Connect to Pinterest",
			callback: () => this.connectToPinterest(),
		});

		this.setupAutoSync();
	}

	onunload(): void {
		this.auth.stopServer();
		this.clearAutoSync();
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	async connectToPinterest(): Promise<void> {
		await this.auth.startOAuthFlow(this.settings, async (tokens: PinterestTokenResponse) => {
			this.settings.accessToken = tokens.access_token;
			this.settings.refreshToken = tokens.refresh_token;
			this.settings.tokenExpiresAt = Date.now() + tokens.expires_in * 1000;

			// Fetch username
			try {
				const user = await this.api.getUserAccount();
				this.settings.connectedUsername = user.username;
			} catch {
				this.settings.connectedUsername = "Connected";
			}

			await this.saveSettings();
		});
	}

	async refreshBoards(): Promise<void> {
		const boards = await this.api.listBoards();

		// Preserve existing enabled state
		const existing = new Map(this.settings.boards.map((b) => [b.id, b.enabled]));

		this.settings.boards = boards.map((board) => ({
			id: board.id,
			name: board.name,
			pinCount: board.pin_count,
			enabled: existing.get(board.id) ?? false,
		}));

		await this.saveSettings();
	}

	async runSync(): Promise<void> {
		await this.syncEngine.sync();
	}

	setupAutoSync(): void {
		this.clearAutoSync();

		if (!this.settings.autoSync || this.settings.syncInterval === "manual") {
			return;
		}

		const intervalMs = SYNC_INTERVALS[this.settings.syncInterval];
		if (!intervalMs) return;

		this.autoSyncInterval = this.registerInterval(
			window.setInterval(() => {
				if (
					this.settings.connectedUsername &&
					this.settings.boards.some((b) => b.enabled) &&
					!this.syncEngine.isRunning
				) {
					this.runSync();
				}
			}, intervalMs)
		);
	}

	private clearAutoSync(): void {
		if (this.autoSyncInterval !== null) {
			window.clearInterval(this.autoSyncInterval);
			this.autoSyncInterval = null;
		}
	}

	async downloadAIModel(): Promise<void> {
		if (!this.aiTagger.isAvailable) {
			new Notice(
				"Pinterest: @huggingface/transformers not found. Install it to use AI features."
			);
			return;
		}

		await this.aiTagger.downloadModel((progress) => {
			// Could update a progress indicator in settings
		});

		this.settings.aiModelDownloaded = true;
		await this.saveSettings();
	}

	async deleteAIModel(): Promise<void> {
		await this.aiTagger.deleteModel();
		this.settings.aiModelDownloaded = false;
		await this.saveSettings();
		new Notice("Pinterest: AI model deleted");
	}
}
