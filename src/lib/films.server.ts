import {
  GatewayError,
  PaymentRequiredError,
  RateLimitError,
  generateVideo,
  streamResponse,
} from "@lovable.dev/ai-gateway";
import { z } from "zod";

import type { Database } from "@/integrations/supabase/types";
import {
  SCENE_SECONDS,
  buildScenePrompt,
  clampProgress,
  isActiveStatus,
  isAspectRatio,
  isResolution,
  isVideoStyle,
  sceneCount,
  type FilmDetail,
  type FilmItem,
  type FilmRequest,
  type FilmStatus,
  type VideoItem,
  type VideoStatus,
} from "./video-settings";
import {
  VIDEO_MODEL,
  claimStudio,
  friendlyError,
  jobFailureMessage,
  refreshVideo,
  toItem,
  updateVideo,
  type Db,
  type VideoRow,
} from "./videos.server";

type FilmRow = Database["public"]["Tables"]["films"]["Row"];

const PLANNER_MODEL = "openai/gpt-6-astra";
const BUCKET = "videos";
const ACTIVE: VideoStatus[] = ["queued", "in_progress", "saving"];
/** A long video pauses itself after this many scenes fail in a row. */
const MAX_FAILURES_IN_A_ROW = 3;

const planSchema = z.object({
  title: z.string().trim().min(1).max(120),
  look: z.string().trim().max(1500),
  scenes: z.array(z.object({ description: z.string().trim().min(1).max(1200) })).min(1),
});
type FilmPlan = z.infer<typeof planSchema>;

export type FilmCreateResult = { ok: true; filmId: string } | { ok: false; error: string };
export type ActionResult = { ok: true } | { ok: false; error: string };
export interface TickResult {
  /** True while a video is being made or a long video still has scenes to make. */
  busy: boolean;
  /** Changes whenever something the lists show has changed. */
  stamp: string;
  /** A video that finished or failed during this check. */
  finished: VideoItem | null;
  /** Something the user should be told, such as a long video pausing itself. */
  notice: string | null;
}

async function planFilm(input: FilmRequest): Promise<FilmPlan> {
  const scenes = sceneCount(input.lengthSeconds);
  const stream = await streamResponse({
    model: PLANNER_MODEL,
    instructions: [
      "You plan short films for a text-to-video model. Each scene becomes one separate 10-second shot, generated on its own with no memory of the other shots.",
      `Split the user's story into exactly ${scenes} scenes that tell it from start to finish at an even pace.`,
      "Each scene description: at most 60 words of concrete visuals in English — who or what is in the shot, what happens, where, the camera movement and the lighting. Refer to recurring characters by the same short name every time. No dialogue, no captions, no on-screen text.",
      "look: at most 90 words in English describing what must stay the same in every shot — each recurring character's appearance (age, hair, clothing, build), the main setting and the colour palette. It is added to every scene.",
      "title: at most 6 words, in the language of the story.",
    ].join("\n"),
    input: [{ role: "user", content: input.story }],
    text: {
      format: {
        type: "json_schema",
        name: "film_plan",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["title", "look", "scenes"],
          properties: {
            title: { type: "string" },
            look: { type: "string" },
            scenes: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["description"],
                properties: { description: { type: "string" } },
              },
            },
          },
        },
      },
    },
  });

  let text = "";
  let completed = false;
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") text += event.delta;
    if (event.type === "response.completed") completed = true;
  }
  if (!completed) throw new Error("The story plan was cut short");
  const plan = planSchema.parse(JSON.parse(text));
  return { ...plan, scenes: plan.scenes.slice(0, scenes) };
}

function toFilmItem(
  row: FilmRow,
  counts: { total: number; completed: number; failed: number } | undefined,
  rendering: boolean,
): FilmItem {
  return {
    id: row.id,
    title: row.title,
    story: row.story,
    style: row.style,
    aspectRatio: row.aspect_ratio,
    resolution: row.resolution,
    targetSeconds: row.target_seconds,
    status: row.status as FilmStatus,
    totalScenes: counts?.total ?? 0,
    completedScenes: counts?.completed ?? 0,
    failedScenes: counts?.failed ?? 0,
    rendering,
    createdAt: row.created_at,
  };
}

export async function createFilm(db: Db, input: FilmRequest): Promise<FilmCreateResult> {
  if (!(await claimStudio(db))) {
    return { ok: false, error: "This studio is private. Only its owner can make videos." };
  }

  let plan: FilmPlan;
  try {
    plan = await planFilm(input);
  } catch (error) {
    console.error("[films] planning failed", error);
    if (error instanceof PaymentRequiredError) {
      return {
        ok: false,
        error: "You're out of AI credits. Add credits to your workspace, then try again.",
      };
    }
    const filtered = error instanceof GatewayError && error.remote?.code === "content_filter";
    return {
      ok: false,
      error: filtered
        ? "This story was blocked by the AI's safety rules. Try rewording it."
        : "The story couldn't be turned into scenes this time. Please try again.",
    };
  }

  const { data: film, error: filmError } = await db
    .from("films")
    .insert({
      title: plan.title,
      story: input.story,
      look: plan.look,
      style: input.style,
      aspect_ratio: input.aspectRatio,
      resolution: input.resolution,
      target_seconds: plan.scenes.length * SCENE_SECONDS,
    })
    .select()
    .single();
  if (filmError) throw new Error(`Could not save the long video: ${filmError.message}`);

  const { error: scenesError } = await db.from("videos").insert(
    plan.scenes.map((scene, index) => ({
      film_id: film.id,
      scene_index: index,
      prompt: scene.description,
      style: input.style,
      aspect_ratio: input.aspectRatio,
      duration_seconds: SCENE_SECONDS,
      resolution: input.resolution,
      status: "pending",
    })),
  );
  if (scenesError) {
    await db.from("films").delete().eq("id", film.id);
    throw new Error(`Could not save the scenes: ${scenesError.message}`);
  }
  return { ok: true, filmId: film.id };
}

async function activeSceneFilmIds(db: Db): Promise<Set<string>> {
  const { data, error } = await db
    .from("videos")
    .select("film_id")
    .in("status", ACTIVE)
    .not("film_id", "is", null);
  if (error) throw new Error(`Could not check running scenes: ${error.message}`);
  return new Set(data.flatMap((r) => (r.film_id ? [r.film_id] : [])));
}

export async function listFilms(db: Db): Promise<FilmItem[]> {
  const { data: films, error } = await db
    .from("films")
    .select("*")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(50);
  if (error) throw new Error(`Could not load long videos: ${error.message}`);
  if (films.length === 0) return [];

  const { data: progress, error: progressError } = await db
    .from("film_progress")
    .select("*")
    .in(
      "film_id",
      films.map((f) => f.id),
    );
  if (progressError) throw new Error(`Could not load progress: ${progressError.message}`);
  const rendering = await activeSceneFilmIds(db);
  const byFilm = new Map(
    progress.map((p) => [
      p.film_id,
      { total: p.total ?? 0, completed: p.completed ?? 0, failed: p.failed ?? 0 },
    ]),
  );
  return films.map((f) => toFilmItem(f, byFilm.get(f.id), rendering.has(f.id)));
}

export async function getFilm(db: Db, id: string): Promise<FilmDetail | null> {
  const { data: film, error } = await db.from("films").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load the long video: ${error.message}`);
  if (!film) return null;
  const { data: scenes, error: scenesError } = await db
    .from("videos")
    .select("*")
    .eq("film_id", id)
    .order("scene_index", { ascending: true })
    .limit(200);
  if (scenesError) throw new Error(`Could not load scenes: ${scenesError.message}`);
  const items = scenes.map(toItem);
  return {
    ...toFilmItem(
      film,
      {
        total: items.length,
        completed: items.filter((s) => s.status === "completed").length,
        failed: items.filter((s) => s.status === "failed").length,
      },
      items.some((s) => isActiveStatus(s.status)),
    ),
    scenes: items,
  };
}

export async function setFilmPaused(db: Db, id: string, paused: boolean): Promise<ActionResult> {
  const { error } = await db
    .from("films")
    .update({ status: paused ? "paused" : "active" })
    .eq("id", id)
    .in("status", paused ? ["active"] : ["paused"]);
  if (error) throw new Error(`Could not update the long video: ${error.message}`);
  return { ok: true };
}

export async function retryScene(db: Db, videoId: string): Promise<ActionResult> {
  const { data, error } = await db
    .from("videos")
    .update({ status: "pending", progress: 0, error_message: null, job_id: null })
    .eq("id", videoId)
    .eq("status", "failed")
    .not("film_id", "is", null)
    .select("film_id");
  if (error) throw new Error(`Could not retry the scene: ${error.message}`);
  const filmId = data[0]?.film_id;
  if (!filmId) return { ok: false, error: "This scene can't be retried right now." };
  const { error: filmError } = await db.from("films").update({ status: "active" }).eq("id", filmId);
  if (filmError) throw new Error(`Could not restart the long video: ${filmError.message}`);
  return { ok: true };
}

export async function deleteFilm(db: Db, id: string): Promise<ActionResult> {
  const { data: scenes, error } = await db
    .from("videos")
    .select("status, storage_path")
    .eq("film_id", id)
    .limit(200);
  if (error) throw new Error(`Could not load scenes: ${error.message}`);
  if (scenes.some((s) => isActiveStatus(s.status as VideoStatus))) {
    return {
      ok: false,
      error: "A scene is being made right now. Pause the long video and delete it once that scene finishes.",
    };
  }
  const paths = scenes.flatMap((s) => (s.storage_path ? [s.storage_path] : []));
  if (paths.length > 0) {
    const { error: removeError } = await db.storage.from(BUCKET).remove(paths);
    if (removeError) throw new Error(`Could not delete the video files: ${removeError.message}`);
  }
  const { error: deleteError } = await db.from("films").delete().eq("id", id);
  if (deleteError) throw new Error(`Could not delete the long video: ${deleteError.message}`);
  return { ok: true };
}

async function pauseFilm(db: Db, filmId: string) {
  const { error } = await db.from("films").update({ status: "paused" }).eq("id", filmId);
  if (error) throw new Error(`Could not pause the long video: ${error.message}`);
}

/** Starts one waiting scene. Returns a notice when the long video had to pause itself. */
async function startScene(db: Db, film: FilmRow, scene: VideoRow): Promise<string | null> {
  // Claim the scene so two checks never start it twice.
  const { data: claimed, error: claimError } = await db
    .from("videos")
    .update({ status: "queued", progress: 0, error_message: null })
    .eq("id", scene.id)
    .eq("status", "pending")
    .select("id");
  if (claimError) throw new Error(`Could not claim scene ${scene.id}: ${claimError.message}`);
  if (claimed.length === 0) return null;

  const style = isVideoStyle(film.style) ? film.style : null;
  try {
    const job = await generateVideo({
      model: VIDEO_MODEL,
      input: buildScenePrompt(film.look, scene.prompt, style),
      response_format: {
        type: "video",
        duration: `${scene.duration_seconds}s`,
        resolution: isResolution(film.resolution) ? film.resolution : "720p",
        aspect_ratio: isAspectRatio(film.aspect_ratio) ? film.aspect_ratio : "16:9",
      },
    });
    if (job.status === "failed") {
      await updateVideo(db, scene.id, {
        status: "failed",
        job_id: job.id,
        error_message: jobFailureMessage(job.error?.code, job.error?.message),
      });
    } else {
      await updateVideo(db, scene.id, {
        job_id: job.id,
        status: job.status === "completed" ? "in_progress" : job.status,
        progress: job.status === "completed" ? 99 : clampProgress(job.progress),
      });
      return null;
    }
  } catch (error) {
    console.error("[films] starting a scene failed", error);
    if (error instanceof RateLimitError) {
      // Another video is still running somewhere; the scene waits for the next check.
      await updateVideo(db, scene.id, { status: "pending" });
      return null;
    }
    if (error instanceof PaymentRequiredError) {
      await updateVideo(db, scene.id, { status: "pending" });
      await pauseFilm(db, film.id);
      return `"${film.title}" is paused: you're out of AI credits. Add credits, then press Resume.`;
    }
    await updateVideo(db, scene.id, { status: "failed", error_message: friendlyError(error) });
  }

  // The scene failed. Stop the long video when several in a row have failed.
  const index = scene.scene_index ?? 0;
  const { data: recent, error: recentError } = await db
    .from("videos")
    .select("status")
    .eq("film_id", film.id)
    .lte("scene_index", index)
    .order("scene_index", { ascending: false })
    .limit(MAX_FAILURES_IN_A_ROW);
  if (recentError) throw new Error(`Could not check recent scenes: ${recentError.message}`);
  if (recent.length === MAX_FAILURES_IN_A_ROW && recent.every((r) => r.status === "failed")) {
    await pauseFilm(db, film.id);
    return `"${film.title}" is paused because ${MAX_FAILURES_IN_A_ROW} scenes in a row couldn't be made. Open it to retry them.`;
  }
  return null;
}

/**
 * One step of the studio's work: check the video being made, and when nothing is being made,
 * start the next waiting scene of the oldest running long video.
 */
export async function runTick(db: Db, userId: string): Promise<TickResult> {
  const { data: active, error } = await db
    .from("videos")
    .select("id")
    .in("status", ACTIVE)
    .order("updated_at", { ascending: true })
    .limit(1);
  if (error) throw new Error(`Could not check running videos: ${error.message}`);

  let finished: VideoItem | null = null;
  const activeId = active[0]?.id;
  if (activeId) {
    const item = await refreshVideo(db, userId, activeId);
    if (item && isActiveStatus(item.status)) {
      return {
        busy: true,
        stamp: `${item.id}:${item.status}:${item.progress}`,
        finished: null,
        notice: null,
      };
    }
    finished = item;
  }

  const { data: films, error: filmsError } = await db
    .from("films")
    .select("*")
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(5);
  if (filmsError) throw new Error(`Could not load long videos: ${filmsError.message}`);

  for (const film of films) {
    const { data: next, error: nextError } = await db
      .from("videos")
      .select("*")
      .eq("film_id", film.id)
      .eq("status", "pending")
      .order("scene_index", { ascending: true })
      .limit(1);
    if (nextError) throw new Error(`Could not load the next scene: ${nextError.message}`);
    const scene = next[0];
    if (!scene) {
      const { error: doneError } = await db
        .from("films")
        .update({ status: "completed" })
        .eq("id", film.id);
      if (doneError) throw new Error(`Could not finish the long video: ${doneError.message}`);
      continue;
    }
    const notice = await startScene(db, film, scene);
    return { busy: true, stamp: `${scene.id}:started:${Date.now()}`, finished, notice };
  }

  return {
    busy: false,
    stamp: finished ? `${finished.id}:${finished.status}` : `idle:${films.length}`,
    finished,
    notice: null,
  };
}
