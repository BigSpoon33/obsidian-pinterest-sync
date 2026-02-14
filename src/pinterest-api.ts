import { requestUrl, Notice } from "obsidian";
import type {
	PinterestBoard,
	PinterestPin,
	PinterestPaginatedResponse,
	PinterestSyncSettings,
	PinterestUserAccount,
} from "./types";
import type { PinterestAuth } from "./pinterest-auth";

const API_BASE = "https://api.pinterest.com/v5";
const MAX_PAGE_SIZE = 250;
const RATE_LIMIT_DELAY_MS = 50; // ~20 req/sec to stay well under 50/sec limit

export class PinterestAPI {
	constructor(
		private auth: PinterestAuth,
		private settings: PinterestSyncSettings,
		private saveSettings: () => Promise<void>
	) {}

	private async request<T>(
		endpoint: string,
		params: Record<string, string> = {}
	): Promise<T> {
		const token = await this.auth.ensureValidToken(this.settings, this.saveSettings);

		const url = new URL(`${API_BASE}${endpoint}`);
		for (const [key, value] of Object.entries(params)) {
			url.searchParams.set(key, value);
		}

		let lastError: Error | null = null;
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				await sleep(RATE_LIMIT_DELAY_MS);

				const response = await requestUrl({
					url: url.toString(),
					method: "GET",
					headers: { Authorization: `Bearer ${token}` },
				});

				return response.json as T;
			} catch (err: unknown) {
				const error = err as { status?: number; message?: string };
				if (error.status === 429) {
					// Rate limited - exponential backoff
					const delay = Math.pow(2, attempt + 1) * 1000;
					new Notice(`Pinterest: Rate limited, waiting ${delay / 1000}s...`);
					await sleep(delay);
					lastError = err as Error;
					continue;
				}
				if (error.status === 401) {
					// Token might have expired during request
					try {
						await this.auth.ensureValidToken(this.settings, this.saveSettings);
						lastError = err as Error;
						continue;
					} catch {
						throw new Error("Pinterest session expired. Please reconnect.");
					}
				}
				throw err;
			}
		}
		throw lastError || new Error("Request failed after retries");
	}

	async getUserAccount(): Promise<PinterestUserAccount> {
		return this.request<PinterestUserAccount>("/user_account");
	}

	async listBoards(): Promise<PinterestBoard[]> {
		const boards: PinterestBoard[] = [];
		let bookmark: string | null = null;

		do {
			const params: Record<string, string> = {
				page_size: String(MAX_PAGE_SIZE),
				privacy: "PUBLIC,SECRET,PROTECTED",
			};
			if (bookmark) params.bookmark = bookmark;

			const response = await this.request<PinterestPaginatedResponse<PinterestBoard>>(
				"/boards",
				params
			);

			boards.push(...response.items);
			bookmark = response.bookmark;
		} while (bookmark);

		return boards;
	}

	async listBoardPins(
		boardId: string,
		onProgress?: (count: number) => void
	): Promise<PinterestPin[]> {
		const pins: PinterestPin[] = [];
		let bookmark: string | null = null;

		do {
			const params: Record<string, string> = {
				page_size: String(MAX_PAGE_SIZE),
			};
			if (bookmark) params.bookmark = bookmark;

			const response = await this.request<PinterestPaginatedResponse<PinterestPin>>(
				`/boards/${boardId}/pins`,
				params
			);

			pins.push(...response.items);
			bookmark = response.bookmark;
			onProgress?.(pins.length);
		} while (bookmark);

		return pins;
	}
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
