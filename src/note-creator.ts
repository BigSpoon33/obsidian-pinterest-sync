import type { Vault } from "obsidian";
import type { PinterestPin, AITagResult, BoardSelection } from "./types";
import { slugify } from "./image-downloader";

export class NoteCreator {
	constructor(
		private vault: Vault,
		private notesFolder: string
	) {}

	async createNote(
		pin: PinterestPin,
		board: BoardSelection,
		imagePath: string,
		aiResult?: AITagResult
	): Promise<string> {
		const boardSlug = slugify(board.name);
		const folder = `${this.notesFolder}/${boardSlug}`;
		await this.ensureFolder(folder);

		const notePath = `${folder}/${pin.id}.md`;

		// Skip if note already exists
		if (await this.vault.adapter.exists(notePath)) {
			return notePath;
		}

		const content = this.buildNoteContent(pin, board, imagePath, aiResult);
		await this.vault.create(notePath, content);
		return notePath;
	}

	private buildNoteContent(
		pin: PinterestPin,
		board: BoardSelection,
		imagePath: string,
		aiResult?: AITagResult
	): string {
		const frontmatter: Record<string, unknown> = {
			pinterest_pin_id: pin.id,
			pinterest_board: board.name,
			pinterest_url: `https://www.pinterest.com/pin/${pin.id}/`,
			downloaded: new Date().toISOString().split("T")[0],
		};

		if (aiResult) {
			frontmatter.ai_title = aiResult.caption;
			frontmatter.ai_tags = aiResult.tags;
		}

		const boardTag = slugify(board.name);
		frontmatter.tags = ["pinterest", boardTag];

		const title = aiResult?.caption || pin.title || `Pin ${pin.id}`;
		const lines: string[] = [
			"---",
			...Object.entries(frontmatter).map(([key, value]) => {
				if (Array.isArray(value)) {
					return `${key}: [${value.map((v) => JSON.stringify(v)).join(", ")}]`;
				}
				if (typeof value === "string" && value.includes(":")) {
					return `${key}: "${value}"`;
				}
				return `${key}: ${JSON.stringify(value)}`;
			}),
			"---",
			"",
			`# ${title}`,
			"",
			`![[${imagePath}]]`,
			"",
			`**Board:** ${board.name}`,
			`**Source:** [View on Pinterest](https://www.pinterest.com/pin/${pin.id}/)`,
		];

		if (pin.description) {
			lines.push("", `> ${pin.description}`);
		}

		if (pin.link) {
			lines.push("", `**Original link:** ${pin.link}`);
		}

		lines.push("");
		return lines.join("\n");
	}

	private async ensureFolder(path: string): Promise<void> {
		if (!(await this.vault.adapter.exists(path))) {
			await this.vault.createFolder(path);
		}
	}
}
