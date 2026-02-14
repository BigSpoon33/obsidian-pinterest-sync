// Pinterest API response types

export interface PinterestBoard {
	id: string;
	name: string;
	description: string;
	pin_count: number;
	privacy: "PUBLIC" | "PROTECTED" | "SECRET";
	owner: { username: string };
	image_cover_url?: string;
}

export interface PinterestImage {
	width: number;
	height: number;
	url: string;
}

export interface PinterestPin {
	id: string;
	title: string;
	description: string;
	link: string;
	board_id: string;
	created_at: string;
	media: {
		media_type: "image" | "video" | "multiple_images";
		images?: Record<string, PinterestImage>;
	};
	dominant_color?: string;
}

export interface PinterestPaginatedResponse<T> {
	items: T[];
	bookmark: string | null;
}

export interface PinterestTokenResponse {
	access_token: string;
	refresh_token: string;
	token_type: string;
	expires_in: number;
	scope: string;
}

export interface PinterestUserAccount {
	username: string;
	profile_image: string;
	account_type: string;
}

// Plugin settings

export type ImageResolution = "original" | "1200x" | "600x" | "400x300" | "236x";

export type SyncInterval = "hourly" | "6h" | "daily" | "weekly" | "manual";

export interface BoardSelection {
	id: string;
	name: string;
	pinCount: number;
	enabled: boolean;
}

export interface PinterestSyncSettings {
	// Auth
	clientId: string;
	clientSecret: string;
	accessToken: string;
	refreshToken: string;
	tokenExpiresAt: number;
	connectedUsername: string;

	// Board selection
	boards: BoardSelection[];

	// Download
	attachmentsFolder: string;
	notesFolder: string;
	imageResolution: ImageResolution;
	createNotePerImage: boolean;

	// Sync
	autoSync: boolean;
	syncInterval: SyncInterval;
	lastSyncTimestamp: number;

	// AI
	aiEnabled: boolean;
	aiModelDownloaded: boolean;
}

export const DEFAULT_SETTINGS: PinterestSyncSettings = {
	clientId: "",
	clientSecret: "",
	accessToken: "",
	refreshToken: "",
	tokenExpiresAt: 0,
	connectedUsername: "",

	boards: [],

	attachmentsFolder: "Pinterest/Images",
	notesFolder: "Pinterest/Pins",
	imageResolution: "original",
	createNotePerImage: true,

	autoSync: false,
	syncInterval: "daily",
	lastSyncTimestamp: 0,

	aiEnabled: false,
	aiModelDownloaded: false,
};

// Sync manifest

export interface SyncedPin {
	pinId: string;
	boardId: string;
	boardName: string;
	imagePath: string;
	notePath: string | null;
	downloadedAt: number;
	aiProcessed: boolean;
	aiCaption?: string;
	aiTags?: string[];
}

export interface SyncManifest {
	version: number;
	lastSync: number;
	pins: Record<string, SyncedPin>;
}

// Runtime types

export interface AITagResult {
	caption: string;
	tags: string[];
}

export type SyncPhase = "fetching" | "downloading" | "ai-processing" | "creating-notes" | "complete" | "error";

export interface SyncProgress {
	phase: SyncPhase;
	current: number;
	total: number;
	detail: string;
	cancelled: boolean;
}
