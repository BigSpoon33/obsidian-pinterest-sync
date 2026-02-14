import { App, Modal } from "obsidian";
import type { SyncProgress } from "./types";

export class ProgressModal extends Modal {
	private phaseEl: HTMLElement;
	private barInner: HTMLElement;
	private detailEl: HTMLElement;
	private statsEl: HTMLElement;

	constructor(
		app: App,
		private progress: SyncProgress,
		private onCancel: () => void
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("pinterest-sync-progress-modal");

		contentEl.createEl("h3", { text: "Pinterest Sync" });

		const container = contentEl.createDiv("progress-container");

		this.phaseEl = container.createDiv("progress-phase");

		const barOuter = container.createDiv("progress-bar-outer");
		this.barInner = barOuter.createDiv("progress-bar-inner");

		this.detailEl = container.createDiv("progress-detail");
		this.statsEl = container.createDiv("progress-stats");

		const cancelBtn = contentEl.createEl("button", {
			cls: "cancel-button",
			text: "Cancel",
		});
		cancelBtn.addEventListener("click", () => {
			this.onCancel();
			cancelBtn.setText("Cancelling...");
			cancelBtn.setAttr("disabled", "true");
		});

		this.updateDisplay();
	}

	updateDisplay(): void {
		if (!this.phaseEl) return;

		const phaseLabels: Record<string, string> = {
			fetching: "Fetching pins...",
			downloading: "Downloading images...",
			"ai-processing": "AI processing...",
			"creating-notes": "Creating notes...",
			complete: "Complete",
			error: "Error",
		};

		this.phaseEl.setText(phaseLabels[this.progress.phase] || this.progress.phase);
		this.detailEl.setText(this.progress.detail);

		if (this.progress.total > 0) {
			const pct = Math.round((this.progress.current / this.progress.total) * 100);
			this.barInner.style.width = `${pct}%`;
			this.statsEl.setText(`${this.progress.current} / ${this.progress.total}`);
		} else {
			this.barInner.style.width = "0%";
			this.statsEl.setText("");
		}

		if (this.progress.phase === "complete" || this.progress.phase === "error") {
			this.barInner.style.width = "100%";
			const cancelBtn = this.contentEl.querySelector(".cancel-button");
			if (cancelBtn) {
				(cancelBtn as HTMLButtonElement).setText("Close");
				(cancelBtn as HTMLButtonElement).removeAttribute("disabled");
				(cancelBtn as HTMLButtonElement).onclick = () => this.close();
			}
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
