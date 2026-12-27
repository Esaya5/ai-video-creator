import { z } from "zod";

export const ASPECT_RATIOS = [
  { value: "16:9", label: "Landscape", hint: "YouTube, websites" },
  { value: "9:16", label: "Portrait", hint: "Reels, TikTok, Shorts" },
  { value: "1:1", label: "Square", hint: "Feed posts" },
] as const;

export const RESOLUTIONS = [
  { value: "720p", label: "HD", hint: "Faster" },
  { value: "1080p", label: "Full HD", hint: "Sharper" },
] as const;

export const MIN_SECONDS = 3;
export const MAX_SECONDS = 10;
export const DEFAULT_SECONDS = 6;
export const MAX_PROMPT_LENGTH = 2000;

export const VIDEO_STYLES = [
  {
    id: "cinematic",
    label: "Cinematic",
    direction:
      "Cinematic film look, shallow depth of field, dramatic natural lighting, smooth camera movement.",
  },
  {
    id: "anime",
    label: "Anime",
    direction: "Hand-drawn anime style, expressive linework, vivid painted backgrounds.",
  },
  {
    id: "3d",
    label: "3D animation",
    direction: "Stylised 3D animated film look, soft global lighting, rich textures.",
  },
  {
    id: "documentary",
    label: "Documentary",
    direction: "Realistic documentary footage, handheld camera, natural light, true-to-life colour.",
  },
  {
    id: "retro",
    label: "Retro film",
    direction: "Vintage 16mm film look, visible grain, warm faded colours, gentle light leaks.",
  },
  {
    id: "product",
    label: "Product shot",
    direction: "Clean studio product shot, soft key light, seamless backdrop, slow elegant camera move.",
  },
] as const;

export type AspectRatio = (typeof ASPECT_RATIOS)[number]["value"];
export type Resolution = (typeof RESOLUTIONS)[number]["value"];
export type VideoStyleId = (typeof VIDEO_STYLES)[number]["id"];
export type VideoStatus = "pending" | "queued" | "in_progress" | "saving" | "completed" | "failed";

const aspectValues = ASPECT_RATIOS.map((a) => a.value) as [AspectRatio, ...AspectRatio[]];
const resolutionValues = RESOLUTIONS.map((r) => r.value) as [Resolution, ...Resolution[]];
const styleValues = VIDEO_STYLES.map((s) => s.id) as [VideoStyleId, ...VideoStyleId[]];

export const videoRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(3, "Describe your video in a few words.")
    .max(MAX_PROMPT_LENGTH, `Keep the description under ${MAX_PROMPT_LENGTH} characters.`),
  style: z.enum(styleValues).nullable(),
  aspectRatio: z.enum(aspectValues),
  durationSeconds: z.number().int().min(MIN_SECONDS).max(MAX_SECONDS),
  resolution: z.enum(resolutionValues),
  startImage: z
    .object({
      // Base64 of a JPEG the browser already scaled down; ~3 MB of image at most.
      data: z.string().min(1).max(4_200_000),
      mimeType: z.literal("image/jpeg"),
    })
    .nullable(),
});

export type VideoRequest = z.infer<typeof videoRequestSchema>;

export interface VideoItem {
  id: string;
  prompt: string;
  style: string | null;
  aspectRatio: string;
  durationSeconds: number;
  resolution: string;
  hasStartImage: boolean;
  status: VideoStatus;
  progress: number;
  storagePath: string | null;
  errorMessage: string | null;
  createdAt: string;
  /** Set when this video is a scene of a long video. */
  filmId: string | null;
  sceneIndex: number | null;
}

/** A video that is still being made. Only one may exist at a time. */
export function isActiveStatus(status: VideoStatus): boolean {
  return status === "queued" || status === "in_progress" || status === "saving";
}

/** The text sent to the video model: the user's description plus the chosen style's direction. */
export function buildModelPrompt(prompt: string, style: VideoStyleId | null): string {
  const direction = VIDEO_STYLES.find((s) => s.id === style)?.direction;
  const text = prompt.trim();
  return direction ? `${text}\n\nStyle: ${direction}` : text;
}

export function clampProgress(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function isAspectRatio(value: string): value is AspectRatio {
  return aspectValues.some((v) => v === value);
}
export function isResolution(value: string): value is Resolution {
  return resolutionValues.some((v) => v === value);
}
export function isVideoStyle(value: string | null): value is VideoStyleId {
  return styleValues.some((v) => v === value);
}

// ---------------------------------------------------------------------------
// Long videos: a story split into scenes that are made one after another.
// ---------------------------------------------------------------------------

/** Every scene of a long video is one clip of this length. */
export const SCENE_SECONDS = 10;
export const MAX_FILM_SECONDS = 600;
export const MAX_STORY_LENGTH = 4000;

export const FILM_LENGTHS = [
  { seconds: 30, label: "30 sec" },
  { seconds: 60, label: "1 min" },
  { seconds: 120, label: "2 min" },
  { seconds: 300, label: "5 min" },
  { seconds: 600, label: "10 min" },
] as const;

/** Approximate credits per second of video, from the video model's price list. */
export const CREDITS_PER_SECOND: Record<Resolution, number> = { "720p": 0.28, "1080p": 0.42 };

export function sceneCount(totalSeconds: number): number {
  return Math.ceil(totalSeconds / SCENE_SECONDS);
}

export function estimateCredits(totalSeconds: number, resolution: Resolution): number {
  return Math.round(totalSeconds * CREDITS_PER_SECOND[resolution]);
}

export function formatLength(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds} sec`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} sec`;
}

export const filmRequestSchema = z.object({
  story: z
    .string()
    .trim()
    .min(10, "Write a sentence or two about your story.")
    .max(MAX_STORY_LENGTH, `Keep the story under ${MAX_STORY_LENGTH} characters.`),
  lengthSeconds: z
    .number()
    .int()
    .refine((n) => FILM_LENGTHS.some((l) => l.seconds === n), "Choose one of the offered lengths."),
  style: z.enum(styleValues).nullable(),
  aspectRatio: z.enum(aspectValues),
  resolution: z.enum(resolutionValues),
});
export type FilmRequest = z.infer<typeof filmRequestSchema>;

export type FilmStatus = "active" | "paused" | "completed";

export interface FilmItem {
  id: string;
  title: string;
  story: string;
  style: string | null;
  aspectRatio: string;
  resolution: string;
  targetSeconds: number;
  status: FilmStatus;
  totalScenes: number;
  completedScenes: number;
  failedScenes: number;
  /** True while one of its scenes is being made right now. */
  rendering: boolean;
  createdAt: string;
}

export interface FilmDetail extends FilmItem {
  scenes: VideoItem[];
}

/** The text sent to the video model for one scene: the film's shared look, the scene, the style. */
export function buildScenePrompt(look: string, scene: string, style: VideoStyleId | null): string {
  const shared = look.trim();
  return buildModelPrompt(shared ? `${shared}\n\nThis shot: ${scene.trim()}` : scene, style);
}
