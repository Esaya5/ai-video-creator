import {
  GatewayError,
  PaymentRequiredError,
  RateLimitError,
  downloadVideo,
  generateVideo,
  getVideo,
} from "@lovable.dev/ai-gateway";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/integrations/supabase/types";
import {
  buildModelPrompt,
  clampProgress,
  isActiveStatus,
  type VideoItem,
  type VideoRequest,
  type VideoStatus,
} from "./video-settings";

type Db = SupabaseClient<Database>;
type VideoRow = Database["public"]["Tables"]["videos"]["Row"];

export const VIDEO_MODEL = "google/gemini-omni-1.2-flash";
const BUCKET = "videos";
const ACTIVE: VideoStatus[] = ["queued", "in_progress", "saving"];
/** A save that has not finished after this long is treated as interrupted and retried. */
const STALE_SAVE_MS = 3 * 60 * 1000;
/** A row that never got a job this long after it was last touched is treated as failed. */
const STALE_START_MS = 2 * 60 * 1000;

const jobSchema = z.object({
  id: z.string(),
  status: z.enum(["queued", "in_progress", "completed", "failed"]),
  progress: z.number().optional(),
  error: z.object({ code: z.string().optional(), message: z.string().optional() }).nullish(),
});

export type { VideoRow, Db };
export type CreateResult = { ok: true; video: VideoItem } | { ok: false; error: string };

export function toItem(row: VideoRow): VideoItem {
  return {
    id: row.id,
    prompt: row.prompt,
    style: row.style,
    aspectRatio: row.aspect_ratio,
    durationSeconds: row.duration_seconds,
    resolution: row.resolution,
    hasStartImage: row.has_start_image,
    status: row.status as VideoStatus,
    progress: row.progress,
    storagePath: row.storage_path,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    filmId: row.film_id,
    sceneIndex: row.scene_index,
  };
}

export function friendlyError(error: unknown): string {
  if (error instanceof PaymentRequiredError) {
    return "You're out of AI credits. Add credits to your workspace, then try again.";
  }
  if (error instanceof RateLimitError) {
    return "Another video is still being made. Wait for it to finish, then try again.";
  }
  if (error instanceof GatewayError) {
    const remote = `${error.remote?.code ?? ""} ${error.message}`.toLowerCase();
    if (/safety|content_filter|policy|blocked|prohibited|moderation/.test(remote)) {
      return "This description was blocked by the video model's safety rules. Try rewording it.";
    }
    if (error.httpStatus === 400 || error.httpStatus === 422) {
      return "The video model couldn't use these settings. Try a different length or description.";
    }
  }
  return "The video couldn't be made this time. Please try again.";
}

export function jobFailureMessage(code: string | undefined, message: string | undefined): string {
  const text = `${code ?? ""} ${message ?? ""}`.toLowerCase();
  if (/safety|content_filter|policy|blocked|prohibited|moderation/.test(text)) {
    return "This description was blocked by the video model's safety rules. Try rewording it.";
  }
  return "The video model couldn't finish this clip. Try again or adjust the description.";
}

export async function updateVideo(db: Db, id: string, patch: Database["public"]["Tables"]["videos"]["Update"]) {
  const { data, error } = await db.from("videos").update(patch).eq("id", id).select().single();
  if (error) throw new Error(`Could not update video ${id}: ${error.message}`);
  return data;
}

export async function claimStudio(db: Db): Promise<boolean> {
  const { data, error } = await db.rpc("claim_studio");
  if (error) throw new Error(`Could not check studio access: ${error.message}`);
  return data === true;
}

export async function listVideos(
  db: Db,
  limit: number,
): Promise<{ videos: VideoItem[]; hasMore: boolean }> {
  const { data, error } = await db
    .from("videos")
    .select("*")
    .is("film_id", null)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(0, limit);
  if (error) throw new Error(`Could not load videos: ${error.message}`);
  return { videos: data.slice(0, limit).map(toItem), hasMore: data.length > limit };
}

export async function createVideo(db: Db, input: VideoRequest): Promise<CreateResult> {
  if (!(await claimStudio(db))) {
    return { ok: false, error: "This studio is private. Only its owner can make videos." };
  }

  const { data: active, error: activeError } = await db
    .from("videos")
    .select("id")
    .in("status", ACTIVE)
    .limit(1);
  if (activeError) throw new Error(`Could not check running videos: ${activeError.message}`);
  if (active.length > 0) {
    return { ok: false, error: "A video is already being made. Wait for it to finish first." };
  }

  const { data: row, error: insertError } = await db
    .from("videos")
    .insert({
      prompt: input.prompt,
      style: input.style,
      aspect_ratio: input.aspectRatio,
      duration_seconds: input.durationSeconds,
      resolution: input.resolution,
      has_start_image: input.startImage !== null,
    })
    .select()
    .single();
  if (insertError) throw new Error(`Could not save the video request: ${insertError.message}`);

  const text = buildModelPrompt(input.prompt, input.style);
  try {
    const job = await generateVideo({
      model: VIDEO_MODEL,
      input: input.startImage
        ? [
            { type: "text", text },
            { type: "image", data: input.startImage.data, mime_type: input.startImage.mimeType },
          ]
        : text,
      response_format: {
        type: "video",
        duration: `${input.durationSeconds}s`,
        resolution: input.resolution,
        aspect_ratio: input.aspectRatio,
      },
      ...(input.startImage ? { generation_config: { video_config: { task: "image_to_video" } } } : {}),
    });

    if (job.status === "failed") {
      const failed = await updateVideo(db, row.id, {
        status: "failed",
        job_id: job.id,
        error_message: jobFailureMessage(job.error?.code, job.error?.message),
      });
      return { ok: true, video: toItem(failed) };
    }
    const started = await updateVideo(db, row.id, {
      job_id: job.id,
      status: job.status === "completed" ? "in_progress" : job.status,
      progress: job.status === "completed" ? 99 : clampProgress(job.progress),
    });
    return { ok: true, video: toItem(started) };
  } catch (error) {
    console.error("[videos] generateVideo failed", error);
    const message = friendlyError(error);
    await updateVideo(db, row.id, { status: "failed", error_message: message });
    return { ok: false, error: message };
  }
}

async function saveCompleted(db: Db, userId: string, row: VideoRow, jobId: string) {
  // Claim the save so two status checks never download the same clip twice.
  const staleBefore = new Date(Date.now() - STALE_SAVE_MS).toISOString();
  const { data: claimed, error: claimError } = await db
    .from("videos")
    .update({ status: "saving", progress: 99 })
    .eq("id", row.id)
    .or(`status.in.(queued,in_progress),and(status.eq.saving,updated_at.lt.${staleBefore})`)
    .select();
  if (claimError) throw new Error(`Could not claim video ${row.id}: ${claimError.message}`);
  if (claimed.length === 0) return null;

  try {
    const file = await downloadVideo(jobId);
    const contentType = file.contentType.startsWith("video/") ? file.contentType : "video/mp4";
    const bytes = await file.arrayBuffer();
    const path = `${userId}/${row.id}.mp4`;
    const { error: uploadError } = await db.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType, upsert: true });
    if (uploadError) throw new Error(uploadError.message);
    return await updateVideo(db, row.id, {
      status: "completed",
      progress: 100,
      storage_path: path,
      completed_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[videos] saving the finished clip failed", error);
    // Hand the clip back so the next status check tries the save again.
    return await updateVideo(db, row.id, { status: "in_progress", progress: 99 });
  }
}

export async function refreshVideo(db: Db, userId: string, id: string): Promise<VideoItem | null> {
  const { data: row, error } = await db.from("videos").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load video ${id}: ${error.message}`);
  if (!row) return null;
  if (!isActiveStatus(row.status as VideoStatus)) return toItem(row);

  if (!row.job_id) {
    if (Date.now() - new Date(row.updated_at).getTime() > STALE_START_MS) {
      const failed = await updateVideo(db, id, {
        status: "failed",
        error_message: "This video never started. Please try again.",
      });
      return toItem(failed);
    }
    return toItem(row);
  }

  if (
    row.status === "saving" &&
    Date.now() - new Date(row.updated_at).getTime() < STALE_SAVE_MS
  ) {
    return toItem(row);
  }

  let job: z.infer<typeof jobSchema>;
  try {
    job = jobSchema.parse(await getVideo(row.job_id));
  } catch (statusError) {
    console.error("[videos] status check failed", statusError);
    return toItem(row);
  }

  if (job.status === "failed") {
    const failed = await updateVideo(db, id, {
      status: "failed",
      error_message: jobFailureMessage(job.error?.code ?? undefined, job.error?.message ?? undefined),
    });
    return toItem(failed);
  }
  if (job.status === "completed") {
    const saved = await saveCompleted(db, userId, row, row.job_id);
    if (saved) return toItem(saved);
    const { data: latest } = await db.from("videos").select("*").eq("id", id).maybeSingle();
    return latest ? toItem(latest) : null;
  }

  const progress = Math.max(row.progress, Math.min(98, clampProgress(job.progress)));
  if (progress === row.progress && job.status === row.status) return toItem(row);
  const next = await updateVideo(db, id, { status: job.status, progress });
  return toItem(next);
}

export async function deleteVideo(
  db: Db,
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: row, error } = await db.from("videos").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load video ${id}: ${error.message}`);
  if (!row) return { ok: true };
  if (row.film_id) {
    return { ok: false, error: "This scene belongs to a long video. Delete the long video instead." };
  }
  if (isActiveStatus(row.status as VideoStatus)) {
    return { ok: false, error: "This video is still being made. You can delete it once it finishes." };
  }
  if (row.storage_path) {
    const { error: removeError } = await db.storage.from(BUCKET).remove([row.storage_path]);
    if (removeError) throw new Error(`Could not delete the video file: ${removeError.message}`);
  }
  const { error: deleteError } = await db.from("videos").delete().eq("id", id);
  if (deleteError) throw new Error(`Could not delete video ${id}: ${deleteError.message}`);
  return { ok: true };
}
