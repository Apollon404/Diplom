export type StoryStatus = "draft" | "ready" | "approved" | "on_air" | "archived";
export interface Story {
    id: number;
    slug: string;
    title: string;
    summary?: string | null;
    status: StoryStatus;
    assigned_to?: string | null;
    rundown_notes?: string | null;
    due_at?: string | null;
    created_at: string;
    updated_at: string;
    last_edited_by?: string | null;
    locked_by?: string | null;
    locked_at?: string | null;
}
export interface StoryPayload {
    title: string;
    summary?: string;
    status?: StoryStatus;
    assigned_to?: string;
    rundown_notes?: string;
}
export interface Rundown {
    id: number;
    name: string;
    description?: string | null;
    broadcast_at?: string | null;
    created_at: string;
    items?: RundownItem[];
}
export interface RundownItem {
    id: number;
    story_id: number;
    rundown_id: number;
    position: number;
    duration_seconds?: number | null;
}
export interface MediaAsset {
    id: number;
    story_id?: number | null;
    filename: string;
    storage_key: string;
    lowres_storage_key?: string | null;
    mime_type?: string | null;
    duration_seconds?: number | null;
    uploaded_at: string;
    download_url?: string;
    is_duplicate?: boolean;
    duplicate_asset_id?: number | null;
}
export interface DuplicateAlert {
    id: number;
    new_file_path: string;
    new_filename: string;
    existing_asset_id: number;
    checksum: string;
    status: string;
    created_at: string;
    resolved_at?: string | null;
}
export type UserRole = "administrator" | "redactor" | "journalist";
export interface User {
    id: number;
    full_name: string;
    email: string;
    role: UserRole;
    is_active: boolean;
    created_at: string;
}
