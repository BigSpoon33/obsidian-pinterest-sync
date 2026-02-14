# Privacy Policy - Obsidian Pinterest Sync

**Last updated:** 2026-02-13

## Overview

Obsidian Pinterest Sync is a local-first Obsidian plugin that syncs your Pinterest boards into your vault. It is designed to keep your data on your machine.

## Data Collection

This plugin **does not collect, transmit, or store any user data** on external servers. There is no telemetry, analytics, or tracking of any kind.

## Pinterest API Access

- The plugin connects to the Pinterest API (api.pinterest.com) solely to read your boards and pins using credentials you provide.
- Your Pinterest OAuth tokens (access token and refresh token) are stored **locally** in your Obsidian vault's plugin data directory (`data.json`). They are never sent anywhere other than Pinterest's own API.
- The plugin requests read-only scopes: `boards:read`, `pins:read`, and `user_accounts:read`. It cannot modify your Pinterest account.

## Local OAuth Flow

- During authentication, a temporary local HTTP server runs on `localhost:19781` to receive the OAuth callback from Pinterest. This server only listens on your local machine and shuts down immediately after authentication completes (or after a 5-minute timeout).

## Downloaded Content

- Images downloaded from Pinterest are stored locally in your Obsidian vault.
- Markdown notes generated from pins are stored locally in your Obsidian vault.
- A sync manifest (`sync-manifest.json`) tracking which pins have been downloaded is stored locally in the plugin's data directory.

## AI Image Recognition (Optional)

- If enabled, image captioning runs **entirely locally** using Transformers.js (WASM-based inference in Electron).
- The AI model (~350MB) is downloaded once from Hugging Face and cached in the plugin directory. No images are ever sent to any external AI service.

## Third-Party Services

The only external services this plugin communicates with are:

| Service | Purpose | Data Sent |
|---------|---------|-----------|
| Pinterest API (`api.pinterest.com`) | Read boards and pins | OAuth tokens (issued by Pinterest) |
| Hugging Face Hub (`huggingface.co`) | One-time AI model download (optional) | None (anonymous download) |

## Data Deletion

- Disconnect from Pinterest in plugin settings to clear stored tokens.
- Disable and delete the plugin to remove all plugin data.
- Downloaded images and notes remain in your vault until you delete them manually.

## Contact

For questions or concerns, open an issue on the [GitHub repository](https://github.com/shuma-bot/obsidian-pinterest-sync).
