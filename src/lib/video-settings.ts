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
export type VideoStatus = "queued" | "in_progress" | "saving" | "completed" | "failed";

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
