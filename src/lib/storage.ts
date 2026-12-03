import path from "node:path";
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";

function storageRootPath(): string {
  return path.resolve(process.env.STORAGE_DIR || "./storage");
}

export function storageRoot(): string {
  return storageRootPath();
}

export function userDir(userId: string): string {
  return path.join(storageRootPath(), "users", userId);
}

export function relativeStoragePath(absolutePath: string): string {
  return path.relative(storageRootPath(), absolutePath).replace(/\\/g, "/");
}

export function absoluteStoragePath(relativePath: string): string {
  const root = storageRootPath();
  const resolved = path.resolve(root, relativePath);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) throw new Error("Invalid storage path.");
  return resolved;
}

export function resolveStorageProvider(): "supabase" | "local" {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) return "supabase";
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY are required in production. Local filesystem storage is not allowed in production.",
    );
  }
  return "local";
}

function supabaseStorage() {
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "jobpilot";
  if (resolveStorageProvider() === "local") return null;
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { createClient } = require("@supabase/supabase-js");
  return { client: createClient(url, key), bucket };
}

export async function writeFile(relativePath: string, data: Buffer | string): Promise<string> {
  const storage = supabaseStorage();
  const buffer = typeof data === "string" ? Buffer.from(data) : data;
  if (storage) {
    const { error } = await storage.client.storage.from(storage.bucket).upload(relativePath, buffer, { upsert: true, contentType: contentTypeFor(relativePath) });
    if (error) throw new Error(error.message);
    return relativePath;
  }
  const absolute = absoluteStoragePath(relativePath);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, buffer);
  return relativePath;
}

export interface StorageKeyValidation {
  ok: boolean;
  key?: string;
  error?: string;
}

/** Validate a storage key before any read/write operation.
 *
 * Rejects absolute paths, `..` traversal segments, backslash separators,
 * null bytes, and empty or whitespace-only keys. Returns a normalised,
 * forward-slash key on success.
 */
export function validateStorageKey(relativePath: string): StorageKeyValidation {
  if (typeof relativePath !== "string" || relativePath.trim() === "") {
    return { ok: false, error: "storage key is empty" };
  }
  if (relativePath.includes("\0")) {
    return { ok: false, error: "storage key contains a null byte" };
  }
  if (relativePath.startsWith("/") || /^[A-Za-z]:[\\/]/.test(relativePath)) {
    return { ok: false, error: "storage key must be relative, not absolute" };
  }
  if (relativePath.includes("\\")) {
    return { ok: false, error: "storage key contains invalid backslash separator" };
  }
  const segments = relativePath.split("/");
  for (const segment of segments) {
    if (segment === "" || segment === "." || segment === "..") {
      return { ok: false, error: "storage key contains invalid path segment" };
    }
  }
  return { ok: true, key: relativePath };
}

export async function readFile(relativePath: string): Promise<Buffer> {
  const validation = validateStorageKey(relativePath);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  const key = validation.key;
  if (!key) {
    throw new Error("invalid storage key");
  }
  const storage = supabaseStorage();
  if (storage) {
    const { data, error } = await storage.client.storage.from(storage.bucket).download(key);
    if (error || !data) throw new Error(error?.message || "Unable to read file.");
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }
  return readFileSync(absoluteStoragePath(key));
}

export async function fileExists(relativePath: string): Promise<boolean> {
  const storage = supabaseStorage();
  if (storage) {
    const { data, error } = await storage.client.storage.from(storage.bucket).download(relativePath);
    if (error || !data) return false;
    return true;
  }
  try {
    return existsSync(absoluteStoragePath(relativePath));
  } catch {
    return false;
  }
}

export async function deleteFile(relativePath: string): Promise<void> {
  const validation = validateStorageKey(relativePath);
  if (!validation.ok || !validation.key) {
    throw new Error("Invalid storage path.");
  }

  const storage = supabaseStorage();
  if (storage) {
    const { error } = await storage.client.storage.from(storage.bucket).remove([validation.key]);
    if (error) throw new Error("Unable to delete stored file.");
    return;
  }
  try {
    rmSync(absoluteStoragePath(validation.key), { force: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new Error("Unable to delete stored file.");
    }
  }
}

function contentTypeFor(relativePath: string): string {
  const ext = path.extname(relativePath).toLowerCase();
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (ext === ".json") return "application/json";
  if (ext === ".txt") return "text/plain";
  return "application/octet-stream";
}



