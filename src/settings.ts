import { App, PluginSettingTab, Setting, Notice } from "obsidian";
import type PinterestSyncPlugin from "./main";
import type { ImageResolution, SyncInterval } from "./types";

export class PinterestSyncSettingTab extends PluginSettingTab {
	plugin: PinterestSyncPlugin;

	constructor(app: App, plugin: PinterestSyncPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass("pinterest-sync-settings");

		this.renderAuthSection(containerEl);
		this.renderBoardSection(containerEl);
		this.renderDownloadSection(containerEl);
		this.renderSyncSection(containerEl);
		this.renderAISection(containerEl);
	}

	private renderAuthSection(containerEl: HTMLElement): void {
		this.sectionHeader(containerEl, "Authentication");

		// Connection status
		const statusEl = containerEl.createDiv("connection-status");
		if (this.plugin.settings.connectedUsername) {
			statusEl.addClass("connected");
			statusEl.setText(`Connected as ${this.plugin.settings.connectedUsername}`);
		} else {
			statusEl.addClass("disconnected");
			statusEl.setText("Not connected");
		}

		new Setting(containerEl)
			.setName("Client ID")
			.setDesc("From your Pinterest developer app")
			.addText((text) =>
				text
					.setPlaceholder("Pinterest App ID")
					.setValue(this.plugin.settings.clientId)
					.onChange(async (value) => {
						this.plugin.settings.clientId = value.trim();
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Client Secret")
			.setDesc("From your Pinterest developer app")
			.addText((text) => {
				text
					.setPlaceholder("Pinterest App Secret")
					.setValue(this.plugin.settings.clientSecret)
					.onChange(async (value) => {
						this.plugin.settings.clientSecret = value.trim();
						await this.plugin.saveSettings();
					});
				text.inputEl.type = "password";
			});

		const authSetting = new Setting(containerEl).setName("Connection");

		if (this.plugin.settings.connectedUsername) {
			authSetting.addButton((btn) =>
				btn
					.setButtonText("Disconnect")
					.setWarning()
					.onClick(async () => {
						this.plugin.settings.accessToken = "";
						this.plugin.settings.refreshToken = "";
						this.plugin.settings.tokenExpiresAt = 0;
						this.plugin.settings.connectedUsername = "";
						this.plugin.settings.boards = [];
						await this.plugin.saveSettings();
						this.display();
						new Notice("Pinterest: Disconnected");
					})
			);
		} else {
			authSetting
				.setDesc(
					"Register http://localhost:19781/callback as the redirect URI in your Pinterest app"
				)
				.addButton((btn) =>
					btn
						.setButtonText("Connect to Pinterest")
						.setCta()
						.onClick(async () => {
							try {
								await this.plugin.connectToPinterest();
								this.display();
							} catch (err) {
								new Notice(`Pinterest: Connection failed - ${err}`);
							}
						})
				);
		}
	}

	private renderBoardSection(containerEl: HTMLElement): void {
		this.sectionHeader(containerEl, "Board Selection");

		new Setting(containerEl)
			.setName("Refresh boards")
			.setDesc("Fetch your Pinterest boards")
			.addButton((btn) =>
				btn
					.setButtonText("Refresh")
					.onClick(async () => {
						if (!this.plugin.settings.connectedUsername) {
							new Notice("Pinterest: Connect first");
							return;
						}
						try {
							btn.setButtonText("Loading...");
							btn.setDisabled(true);
							await this.plugin.refreshBoards();
							this.display();
							new Notice(`Pinterest: Found ${this.plugin.settings.boards.length} boards`);
						} catch (err) {
							new Notice(`Pinterest: Failed to fetch boards - ${err}`);
						}
					})
			);

		if (this.plugin.settings.boards.length > 0) {
			const boardList = containerEl.createDiv("board-list");
			for (const board of this.plugin.settings.boards) {
				const item = boardList.createDiv("board-item");
				const info = item.createDiv("board-info");
				info.createDiv({ cls: "board-name", text: board.name });
				info.createDiv({
					cls: "board-pin-count",
					text: `${board.pinCount} pins`,
				});

				const toggle = item.createEl("input", { type: "checkbox" });
				toggle.checked = board.enabled;
				toggle.addEventListener("change", async () => {
					board.enabled = toggle.checked;
					await this.plugin.saveSettings();
				});
			}
		}
	}

	private renderDownloadSection(containerEl: HTMLElement): void {
		this.sectionHeader(containerEl, "Download");

		new Setting(containerEl)
			.setName("Attachments folder")
			.setDesc("Where to save downloaded images")
			.addText((text) =>
				text
					.setPlaceholder("Pinterest/Images")
					.setValue(this.plugin.settings.attachmentsFolder)
					.onChange(async (value) => {
						this.plugin.settings.attachmentsFolder = value.trim() || "Pinterest/Images";
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Notes folder")
			.setDesc("Where to create pin notes")
			.addText((text) =>
				text
					.setPlaceholder("Pinterest/Pins")
					.setValue(this.plugin.settings.notesFolder)
					.onChange(async (value) => {
						this.plugin.settings.notesFolder = value.trim() || "Pinterest/Pins";
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Image resolution")
			.setDesc("Preferred resolution for downloaded images")
			.addDropdown((dropdown) =>
				dropdown
					.addOptions({
						original: "Original",
						"1200x": "Large (1200px)",
						"600x": "Medium (600px)",
						"400x300": "Small (400x300)",
						"236x": "Thumbnail (236px)",
					})
					.setValue(this.plugin.settings.imageResolution)
					.onChange(async (value) => {
						this.plugin.settings.imageResolution = value as ImageResolution;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Create note per image")
			.setDesc("Generate a markdown note for each downloaded image")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.createNotePerImage)
					.onChange(async (value) => {
						this.plugin.settings.createNotePerImage = value;
						await this.plugin.saveSettings();
					})
			);
	}

	private renderSyncSection(containerEl: HTMLElement): void {
		this.sectionHeader(containerEl, "Sync");

		new Setting(containerEl)
			.setName("Auto sync")
			.setDesc("Automatically sync on a schedule")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.autoSync).onChange(async (value) => {
					this.plugin.settings.autoSync = value;
					await this.plugin.saveSettings();
					this.plugin.setupAutoSync();
				})
			);

		new Setting(containerEl)
			.setName("Sync interval")
			.setDesc("How often to auto-sync")
			.addDropdown((dropdown) =>
				dropdown
					.addOptions({
						hourly: "Every hour",
						"6h": "Every 6 hours",
						daily: "Once a day",
						weekly: "Once a week",
						manual: "Manual only",
					})
					.setValue(this.plugin.settings.syncInterval)
					.onChange(async (value) => {
						this.plugin.settings.syncInterval = value as SyncInterval;
						await this.plugin.saveSettings();
						this.plugin.setupAutoSync();
					})
			);

		const syncNowSetting = new Setting(containerEl).setName("Sync now");

		if (this.plugin.settings.lastSyncTimestamp > 0) {
			const lastSync = new Date(this.plugin.settings.lastSyncTimestamp);
			syncNowSetting.setDesc(`Last sync: ${lastSync.toLocaleString()}`);
		} else {
			syncNowSetting.setDesc("Never synced");
		}

		syncNowSetting.addButton((btn) =>
			btn
				.setButtonText("Sync Now")
				.setCta()
				.onClick(async () => {
					if (!this.plugin.settings.connectedUsername) {
						new Notice("Pinterest: Connect first");
						return;
					}
					const enabled = this.plugin.settings.boards.filter((b) => b.enabled);
					if (enabled.length === 0) {
						new Notice("Pinterest: Select at least one board");
						return;
					}
					await this.plugin.runSync();
					this.display();
				})
		);
	}

	private renderAISection(containerEl: HTMLElement): void {
		this.sectionHeader(containerEl, "AI Image Recognition");

		new Setting(containerEl)
			.setName("Enable AI tagging")
			.setDesc(
				"Use local AI to generate captions and tags for images. Requires ~350MB model download."
			)
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.aiEnabled).onChange(async (value) => {
					this.plugin.settings.aiEnabled = value;
					await this.plugin.saveSettings();
				})
			);

		const modelSetting = new Setting(containerEl).setName("AI model");

		if (this.plugin.settings.aiModelDownloaded) {
			modelSetting.setDesc("Model downloaded and ready");
			modelSetting.addButton((btn) =>
				btn
					.setButtonText("Delete Model")
					.setWarning()
					.onClick(async () => {
						await this.plugin.deleteAIModel();
						this.display();
					})
			);
		} else {
			modelSetting.setDesc("Model not yet downloaded (~350MB, runs locally)");
			modelSetting.addButton((btn) =>
				btn
					.setButtonText("Download Model")
					.onClick(async () => {
						btn.setButtonText("Downloading...");
						btn.setDisabled(true);
						try {
							await this.plugin.downloadAIModel();
							this.display();
							new Notice("Pinterest: AI model downloaded");
						} catch (err) {
							new Notice(`Pinterest: Model download failed - ${err}`);
							btn.setButtonText("Download Model");
							btn.setDisabled(false);
						}
					})
			);
		}
	}

	private sectionHeader(containerEl: HTMLElement, title: string): void {
		containerEl.createEl("div", { cls: "section-header", text: title });
	}
}
