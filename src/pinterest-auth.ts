import { requestUrl, Notice } from "obsidian";
import * as http from "http";
import * as crypto from "crypto";
import type { PinterestTokenResponse, PinterestSyncSettings } from "./types";

const OAUTH_PORT = 19781;
const REDIRECT_URI = `http://localhost:${OAUTH_PORT}/callback`;
const AUTH_BASE_URL = "https://www.pinterest.com/oauth/";
const TOKEN_URL = "https://api.pinterest.com/v5/oauth/token";
const SCOPES = "boards:read,pins:read,user_accounts:read";
const SERVER_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

export class PinterestAuth {
	private server: http.Server | null = null;
	private serverTimeout: ReturnType<typeof setTimeout> | null = null;

	async startOAuthFlow(
		settings: PinterestSyncSettings,
		onTokens: (tokens: PinterestTokenResponse) => Promise<void>
	): Promise<void> {
		if (!settings.clientId || !settings.clientSecret) {
			new Notice("Pinterest: Set Client ID and Client Secret first");
			return;
		}

		if (this.server) {
			this.stopServer();
		}

		const state = crypto.randomBytes(32).toString("hex");

		return new Promise((resolve, reject) => {
			this.server = http.createServer(async (req, res) => {
				if (!req.url?.startsWith("/callback")) {
					res.writeHead(404);
					res.end("Not found");
					return;
				}

				const url = new URL(req.url, `http://localhost:${OAUTH_PORT}`);
				const code = url.searchParams.get("code");
				const returnedState = url.searchParams.get("state");

				if (returnedState !== state) {
					res.writeHead(400);
					res.end("Invalid state parameter - possible CSRF attack");
					this.stopServer();
					reject(new Error("OAuth state mismatch"));
					return;
				}

				if (!code) {
					const error = url.searchParams.get("error") || "No code received";
					res.writeHead(400);
					res.end(`Authentication failed: ${error}`);
					this.stopServer();
					reject(new Error(error));
					return;
				}

				res.writeHead(200, { "Content-Type": "text/html" });
				res.end(`
					<html><body style="font-family: system-ui; text-align: center; padding: 60px;">
						<h2>Pinterest Connected!</h2>
						<p>You can close this window and return to Obsidian.</p>
					</body></html>
				`);

				try {
					const tokens = await this.exchangeCodeForTokens(
						code,
						settings.clientId,
						settings.clientSecret
					);
					await onTokens(tokens);
					new Notice("Pinterest: Connected successfully!");
					resolve();
				} catch (err) {
					new Notice(`Pinterest: Authentication failed - ${err}`);
					reject(err);
				} finally {
					this.stopServer();
				}
			});

			this.server.listen(OAUTH_PORT, () => {
				const authUrl =
					`${AUTH_BASE_URL}?` +
					`client_id=${encodeURIComponent(settings.clientId)}` +
					`&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
					`&response_type=code` +
					`&scope=${encodeURIComponent(SCOPES)}` +
					`&state=${state}`;

				window.open(authUrl);
				new Notice("Pinterest: Opening browser for authentication...");
			});

			this.server.on("error", (err) => {
				new Notice(`Pinterest: Could not start auth server - ${err.message}`);
				this.stopServer();
				reject(err);
			});

			// Auto-shutdown after timeout
			this.serverTimeout = setTimeout(() => {
				if (this.server) {
					new Notice("Pinterest: Authentication timed out");
					this.stopServer();
					reject(new Error("OAuth timeout"));
				}
			}, SERVER_TIMEOUT_MS);
		});
	}

	private async exchangeCodeForTokens(
		code: string,
		clientId: string,
		clientSecret: string
	): Promise<PinterestTokenResponse> {
		const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

		const response = await requestUrl({
			url: TOKEN_URL,
			method: "POST",
			headers: {
				Authorization: `Basic ${credentials}`,
				"Content-Type": "application/x-www-form-urlencoded",
			},
			body: `grant_type=authorization_code&code=${encodeURIComponent(code)}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`,
		});

		return response.json as PinterestTokenResponse;
	}

	async refreshAccessToken(settings: PinterestSyncSettings): Promise<PinterestTokenResponse> {
		const credentials = Buffer.from(
			`${settings.clientId}:${settings.clientSecret}`
		).toString("base64");

		const response = await requestUrl({
			url: TOKEN_URL,
			method: "POST",
			headers: {
				Authorization: `Basic ${credentials}`,
				"Content-Type": "application/x-www-form-urlencoded",
			},
			body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(settings.refreshToken)}`,
		});

		return response.json as PinterestTokenResponse;
	}

	async ensureValidToken(
		settings: PinterestSyncSettings,
		saveSettings: () => Promise<void>
	): Promise<string> {
		if (!settings.accessToken) {
			throw new Error("Not connected to Pinterest");
		}

		// Refresh if token expires within 5 minutes
		if (Date.now() >= settings.tokenExpiresAt - 5 * 60 * 1000) {
			try {
				const tokens = await this.refreshAccessToken(settings);
				settings.accessToken = tokens.access_token;
				settings.refreshToken = tokens.refresh_token;
				settings.tokenExpiresAt = Date.now() + tokens.expires_in * 1000;
				await saveSettings();
			} catch {
				// Refresh failed - clear tokens so user re-authenticates
				settings.accessToken = "";
				settings.refreshToken = "";
				settings.tokenExpiresAt = 0;
				settings.connectedUsername = "";
				await saveSettings();
				throw new Error("Pinterest session expired. Please reconnect.");
			}
		}

		return settings.accessToken;
	}

	stopServer(): void {
		if (this.serverTimeout) {
			clearTimeout(this.serverTimeout);
			this.serverTimeout = null;
		}
		if (this.server) {
			this.server.close();
			this.server = null;
		}
	}
}
