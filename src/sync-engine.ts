import { Notice } from "obsidian";
import type PinterestSyncPlugin from "./main";
import type { PinterestPin, SyncProgress, BoardSelection, SyncedPin } from "./types";
import { ImageDownloader, slugify } from "./image-downloader";
import { NoteCreator } from "./note-creator";
import { ProgressModal } from "./progress-ui";

export class SyncEngine {
	private running = false;

	constructor(private plugin: PinterestSyncPlugin) {}

	get isRunning(): boolean {
		return this.running;
	}

	async sync(): Promise<void> {
		if (this.running) {
			new Notice("Pinterest: Sync already in progress");
			return;
		}

		const enabledBoards = this.plugin.settings.boards.filter((b) => b.enabled);
		if (enabledBoards.length === 0) {
			new Notice("Pinterest: No boards selected");
			return;
		}

		this.running = true;
		const progress: SyncProgress = {
			phase: "fetching",
			current: 0,
			total: 0,
			detail: "Starting sync...",
			cancelled: false,
		};

		const modal = new ProgressModal(this.plugin.app, progress, () => {
			progress.cancelled = true;
		});
		modal.open();

		try {
			await this.plugin.manifest_manager.load();

			let totalNew = 0;
			let totalDownloaded = 0;
			let totalNotes = 0;

			for (const board of enabledBoards) {
				if (progress.cancelled) break;

				// Phase 1: Fetch pins
				progress.phase = "fetching";
				progress.detail = `Fetching pins from "${board.name}"...`;
				progress.current = 0;
				progress.total = 0;
				modal.updateDisplay();

				const allPins = await this.plugin.api.listBoardPins(
					board.id,
					(count) => {
						progress.detail = `Fetching pins from "${board.name}"... (${count} found)`;
						modal.updateDisplay();
					}
				);

				// Phase 2: Filter to new pins only
				const newPins = allPins.filter(
					(pin) => !this.plugin.manifest_manager.hasPinId(pin.id)
				);

				if (newPins.length === 0) {
					progress.detail = `"${board.name}": No new pins`;
					modal.updateDisplay();
					continue;
				}

				totalNew += newPins.length;

				// Phase 3: Download images
				progress.phase = "downloading";
				progress.current = 0;
				progress.total = newPins.length;
				modal.updateDisplay();

				const downloader = new ImageDownloader(
					this.plugin.app.vault,
					this.plugin.settings.attachmentsFolder
				);

				const boardSlug = slugify(board.name);
				const downloadedPaths = await downloader.downloadPins(
					newPins,
					boardSlug,
					this.plugin.settings.imageResolution,
					progress,
					async () => {
						modal.updateDisplay();
						await this.plugin.manifest_manager.save();
					}
				);

				totalDownloaded += downloadedPaths.size;

				// Phase 4: AI processing (if enabled)
				const aiResults = new Map<string, { caption: string; tags: string[] }>();
				if (
					this.plugin.settings.aiEnabled &&
					this.plugin.settings.aiModelDownloaded &&
					!progress.cancelled
				) {
					progress.phase = "ai-processing";
					progress.current = 0;
					progress.total = downloadedPaths.size;
					modal.updateDisplay();

					let aiCount = 0;
					for (const [pinId, imagePath] of downloadedPaths) {
						if (progress.cancelled) break;

						try {
							const result = await this.plugin.aiTagger.tagImage(imagePath);
							if (result) {
								aiResults.set(pinId, result);
							}
						} catch (err) {
							console.error(`Pinterest: AI failed for ${pinId}:`, err);
						}

						aiCount++;
						progress.current = aiCount;
						progress.detail = `Processing image ${aiCount}/${downloadedPaths.size}`;
						modal.updateDisplay();
					}
				}

				// Phase 5: Create notes
				if (this.plugin.settings.createNotePerImage && !progress.cancelled) {
					progress.phase = "creating-notes";
					progress.current = 0;
					progress.total = downloadedPaths.size;
					modal.updateDisplay();

					const noteCreator = new NoteCreator(
						this.plugin.app.vault,
						this.plugin.settings.notesFolder
					);

					let noteCount = 0;
					for (const [pinId, imagePath] of downloadedPaths) {
						if (progress.cancelled) break;

						const pin = newPins.find((p) => p.id === pinId);
						if (!pin) continue;

						const aiResult = aiResults.get(pinId);
						const notePath = await noteCreator.createNote(
							pin,
							board,
							imagePath,
							aiResult
						);

						// Record in manifest
						const syncedPin: SyncedPin = {
							pinId: pin.id,
							boardId: board.id,
							boardName: board.name,
							imagePath,
							notePath,
							downloadedAt: Date.now(),
							aiProcessed: !!aiResult,
							aiCaption: aiResult?.caption,
							aiTags: aiResult?.tags,
						};
						this.plugin.manifest_manager.addPin(syncedPin);

						noteCount++;
						totalNotes++;
						progress.current = noteCount;
						progress.detail = `Creating note ${noteCount}/${downloadedPaths.size}`;
						modal.updateDisplay();
					}
				} else {
					// Still record in manifest even without notes
					for (const [pinId, imagePath] of downloadedPaths) {
						const pin = newPins.find((p) => p.id === pinId);
						if (!pin) continue;

						const aiResult = aiResults.get(pinId);
						const syncedPin: SyncedPin = {
							pinId: pin.id,
							boardId: board.id,
							boardName: board.name,
							imagePath,
							notePath: null,
							downloadedAt: Date.now(),
							aiProcessed: !!aiResult,
							aiCaption: aiResult?.caption,
							aiTags: aiResult?.tags,
						};
						this.plugin.manifest_manager.addPin(syncedPin);
					}
				}

				await this.plugin.manifest_manager.save();
			}

			// Update sync timestamp
			this.plugin.manifest_manager.updateLastSync();
			await this.plugin.manifest_manager.save();
			this.plugin.settings.lastSyncTimestamp = Date.now();
			await this.plugin.saveSettings();

			progress.phase = "complete";
			progress.detail = progress.cancelled
				? "Sync cancelled"
				: `Done! ${totalDownloaded} images, ${totalNotes} notes`;
			modal.updateDisplay();

			if (!progress.cancelled) {
				new Notice(
					`Pinterest: Synced ${totalDownloaded} images, ${totalNotes} notes from ${enabledBoards.length} board(s)`
				);
			}
		} catch (err) {
			progress.phase = "error";
			progress.detail = `Error: ${err}`;
			modal.updateDisplay();
			new Notice(`Pinterest: Sync failed - ${err}`);
			console.error("Pinterest sync error:", err);
		} finally {
			this.running = false;
		}
	}
}
