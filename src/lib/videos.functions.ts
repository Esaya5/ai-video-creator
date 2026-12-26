import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createFilm,
  deleteFilm,
  getFilm,
  listFilms,
  retryScene,
  runTick,
  setFilmPaused,
} from "./films.server";
import { filmRequestSchema, videoRequestSchema } from "./video-settings";
import {
  claimStudio,
  createVideo,
  deleteVideo,
  listVideos,
  refreshVideo,
} from "./videos.server";

const idInput = z.object({ id: z.string().uuid() });

/** Says whether the signed-in account owns the studio; the first account to ask becomes the owner. */
export const getStudioAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => ({ isOwner: await claimStudio(context.supabase) }));

export const getVideos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ limit: z.number().int().min(1).max(200) }).parse(d))
  .handler(async ({ context, data }) => listVideos(context.supabase, data.limit));

export const startVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => videoRequestSchema.parse(d))
  .handler(async ({ context, data }) => createVideo(context.supabase, data));

export const checkVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idInput.parse(d))
  .handler(async ({ context, data }) => refreshVideo(context.supabase, context.userId, data.id));

export const removeVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idInput.parse(d))
  .handler(async ({ context, data }) => deleteVideo(context.supabase, data.id));

/** Checks the video being made and starts the next waiting scene of a long video. */
export const tickStudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => runTick(context.supabase, context.userId));

export const getFilms = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => listFilms(context.supabase));

export const getFilmDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idInput.parse(d))
  .handler(async ({ context, data }) => getFilm(context.supabase, data.id));

export const startFilm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => filmRequestSchema.parse(d))
  .handler(async ({ context, data }) => createFilm(context.supabase, data));

export const pauseFilm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idInput.extend({ paused: z.boolean() }).parse(d))
  .handler(async ({ context, data }) => setFilmPaused(context.supabase, data.id, data.paused));

export const retryFilmScene = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idInput.parse(d))
  .handler(async ({ context, data }) => retryScene(context.supabase, data.id));

export const removeFilm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idInput.parse(d))
  .handler(async ({ context, data }) => deleteFilm(context.supabase, data.id));
