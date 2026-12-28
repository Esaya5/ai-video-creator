import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  createFileRoute,
  notFound,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Download,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { filmStatusLabel } from "@/components/studio/FilmCard";
import { StudioHeader } from "@/components/studio/StudioHeader";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useGenerationDriver } from "@/hooks/use-generation-driver";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { downloadStoredVideo } from "@/lib/video-files";
import {
  SCENE_SECONDS,
  formatLength,
  isActiveStatus,
  type FilmDetail,
  type VideoItem,
} from "@/lib/video-settings";
import {
  getFilmDetail,
  pauseFilm,
  removeFilm,
  retryFilmScene,
} from "@/lib/videos.functions";

const URL_LIFETIME_SECONDS = 60 * 60;

const filmQuery = (id: string) =>
  queryOptions({
    queryKey: ["film", id],
    queryFn: async () => {
      const film = await getFilmDetail({ data: { id } });
      if (!film) throw notFound();
      return film;
    },
  });

export const Route = createFileRoute("/_authenticated/films/$filmId")({
  head: () => ({
    meta: [
      { title: "Long video — AI Video Creator" },
      { name: "description", content: "Watch your long video and follow its scenes as they are made." },
      { property: "og:title", content: "Long video — AI Video Creator" },
      {
        property: "og:description",
        content: "Watch your long video and follow its scenes as they are made.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context, params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.filmId)) throw notFound();
    return context.queryClient.ensureQueryData(filmQuery(params.filmId));
  },
  pendingComponent: () => (
    <div className="flex min-h-screen items-center justify-center">
      <Loader2 className="size-6 animate-spin text-primary" aria-label="Loading" />
    </div>
  ),
  errorComponent: FilmError,
  notFoundComponent: FilmMissing,
  component: FilmPage,
});

function FilmError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  console.error(error);
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-xl font-semibold">This video didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">Check your connection and try again.</p>
        <Button
          className="mt-6"
          onClick={() => {
            void router.invalidate();
            reset();
          }}
        >
          Try again
        </Button>
      </div>
    </div>
  );
}

function FilmMissing() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-xl font-semibold">This long video doesn't exist</h1>
        <p className="mt-2 text-sm text-muted-foreground">It may have been deleted.</p>
        <Button asChild className="mt-6">
          <Link to="/studio">Back to the studio</Link>
        </Button>
      </div>
    </div>
  );
}

const FRAME: Record<string, string> = {
  "16:9": "aspect-video",
  "9:16": "aspect-[9/16] max-h-[70vh] mx-auto",
  "1:1": "aspect-square max-h-[70vh] mx-auto",
};

function FilmPage() {
  const { filmId } = Route.useParams();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { data: film } = useQuery({ ...filmQuery(filmId), initialData: Route.useLoaderData() });

  const pause = useServerFn(pauseFilm);
  const retry = useServerFn(retryFilmScene);
  const remove = useServerFn(removeFilm);

  useGenerationDriver(film.rendering || film.status === "active");

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["film", filmId] });
    await queryClient.invalidateQueries({ queryKey: ["films"] });
  }

  const togglePause = useMutation({
    mutationFn: () => pause({ data: { id: filmId, paused: film.status === "active" } }),
    onSuccess: refresh,
    onError: () => toast.error("That didn't work. Please try again."),
  });
  const retryScene = useMutation({
    mutationFn: (id: string) => retry({ data: { id } }),
    onSuccess: async (result) => {
      if (!result.ok) toast.error(result.error);
      await refresh();
    },
    onError: () => toast.error("The scene couldn't be retried. Please try again."),
  });
  const del = useMutation({
    mutationFn: () => remove({ data: { id: filmId } }),
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      queryClient.removeQueries({ queryKey: ["film", filmId] });
      await queryClient.invalidateQueries({ queryKey: ["films"] });
      await navigate({ to: "/studio" });
    },
    onError: () => toast.error("The long video couldn't be deleted. Please try again."),
  });

  const ready = film.scenes.filter((s) => s.status === "completed" && s.storagePath !== null);
  const [current, setCurrent] = useState<string | null>(null);
  const [autoPlay, setAutoPlay] = useState(false);
  const currentScene = ready.find((s) => s.id === current) ?? ready[0];
  const failed = film.scenes.filter((s) => s.status === "failed");
  const percent =
    film.totalScenes === 0 ? 0 : Math.round((film.completedScenes / film.totalScenes) * 100);

  return (
    <div className="min-h-screen">
      <StudioHeader />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Link
          to="/studio"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Studio
        </Link>

        <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-balance sm:text-3xl">{film.title}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {formatLength(film.targetSeconds)} · {film.aspectRatio} · {film.resolution}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {film.status !== "completed" ? (
              <Button
                variant="outline"
                size="sm"
                disabled={togglePause.isPending}
                onClick={() => togglePause.mutate()}
              >
                {film.status === "active" ? <Pause /> : <Play />}
                {film.status === "active" ? "Pause" : "Resume"}
              </Button>
            ) : null}
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" disabled={del.isPending}>
                  {del.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />}
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this long video?</AlertDialogTitle>
                  <AlertDialogDescription>
                    All of its scenes are removed for good. This can't be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction onClick={() => del.mutate()}>Delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="inline-flex min-w-0 items-center gap-2" data-testid="film-status">
              {film.rendering ? <Loader2 className="size-4 shrink-0 animate-spin text-primary" /> : null}
              <span className="truncate font-medium">{filmStatusLabel(film)}</span>
            </span>
            <span className="shrink-0 text-muted-foreground tabular-nums">
              {film.completedScenes} of {film.totalScenes} scenes ready
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Long video progress"
            aria-valuemin={0}
            aria-valuemax={film.totalScenes}
            aria-valuenow={film.completedScenes}
            className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="bg-brand h-full rounded-full transition-[width] duration-700"
              style={{ width: `${percent}%` }}
            />
          </div>
          {film.status === "active" ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Scenes are made one at a time while the studio is open. You can watch the finished
              ones below while the rest are made.
            </p>
          ) : null}
          {failed.length > 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              {failed.length} {failed.length === 1 ? "scene" : "scenes"} couldn't be made. Use
              Retry on each one in the list below.
            </p>
          ) : null}
        </div>

        {currentScene ? (
          <FilmPlayer
            film={film}
            ready={ready}
            current={currentScene}
            autoPlay={autoPlay}
            onPlayingChange={setAutoPlay}
            onSelect={setCurrent}
          />
        ) : (
          <div className="bg-stage shimmer mt-6 flex aspect-video flex-col items-center justify-center gap-3 rounded-2xl border border-border p-6 text-center">
            <Loader2 className="size-6 animate-spin text-primary" />
            <p className="text-sm font-medium">
              {film.status === "paused"
                ? "Paused before the first scene. Press Resume to continue."
                : "The first scene is being made…"}
            </p>
          </div>
        )}

        <section aria-labelledby="scenes-heading" className="mt-10">
          <h2 id="scenes-heading" className="text-xl font-semibold">
            Scenes
          </h2>
          <ol className="mt-5 grid gap-3">
            {film.scenes.map((scene) => (
              <SceneRow
                key={scene.id}
                scene={scene}
                filmTitle={film.title}
                isCurrent={currentScene?.id === scene.id}
                onPlay={() => {
                  setCurrent(scene.id);
                  setAutoPlay(true);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                onRetry={() => retryScene.mutate(scene.id)}
                retrying={retryScene.isPending && retryScene.variables === scene.id}
              />
            ))}
          </ol>
        </section>
      </main>
    </div>
  );
}

function FilmPlayer({
  film,
  ready,
  current,
  autoPlay,
  onPlayingChange,
  onSelect,
}: {
  film: FilmDetail;
  ready: VideoItem[];
  current: VideoItem;
  autoPlay: boolean;
  onPlayingChange: (playing: boolean) => void;
  onSelect: (id: string) => void;
}) {
  const paths = ready.flatMap((s) => (s.storagePath ? [s.storagePath] : []));
  const urls = useQuery({
    queryKey: ["film-urls", film.id, paths.length],
    enabled: paths.length > 0,
    staleTime: (URL_LIFETIME_SECONDS - 600) * 1000,
    refetchInterval: (URL_LIFETIME_SECONDS - 600) * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from("videos")
        .createSignedUrls(paths, URL_LIFETIME_SECONDS);
      if (error) throw error;
      const map: Record<string, string> = {};
      for (const item of data) {
        if (item.path && item.signedUrl) map[item.path] = item.signedUrl;
      }
      return map;
    },
  });

  const position = ready.findIndex((s) => s.id === current.id);
  const next = ready[position + 1];
  const src = current.storagePath ? urls.data?.[current.storagePath] : undefined;

  return (
    <div className="mt-6">
      <div className="overflow-hidden rounded-2xl border border-border bg-background/60">
        <div className={cn("relative w-full", FRAME[film.aspectRatio] ?? "aspect-video")}>
          {src ? (
            <video
              key={current.id}
              data-testid="film-player"
              src={src}
              controls
              playsInline
              autoPlay={autoPlay}
              preload="auto"
              onPlay={() => onPlayingChange(true)}
              onEnded={() => {
                if (next) onSelect(next.id);
                else onPlayingChange(false);
              }}
              className="absolute inset-0 size-full bg-background object-contain"
            />
          ) : urls.isError ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center">
              <p className="text-sm text-muted-foreground">The video couldn't be loaded.</p>
              <Button size="sm" variant="outline" onClick={() => void urls.refetch()}>
                Try again
              </Button>
            </div>
          ) : (
            <div className="shimmer absolute inset-0 bg-muted" />
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground">
          Scene {(current.sceneIndex ?? 0) + 1} of {film.totalScenes}
          {ready.length < film.totalScenes
            ? ` · ${formatLength(ready.length * SCENE_SECONDS)} ready to watch`
            : ""}
        </p>
        <p className="text-xs text-muted-foreground">Scenes play one after another on their own.</p>
      </div>
    </div>
  );
}

function SceneRow({
  scene,
  filmTitle,
  isCurrent,
  onPlay,
  onRetry,
  retrying,
}: {
  scene: VideoItem;
  filmTitle: string;
  isCurrent: boolean;
  onPlay: () => void;
  onRetry: () => void;
  retrying: boolean;
}) {
  const [downloading, setDownloading] = useState(false);
  const number = (scene.sceneIndex ?? 0) + 1;
  const active = isActiveStatus(scene.status);

  async function download() {
    if (!scene.storagePath) return;
    setDownloading(true);
    try {
      const slug = filmTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "video";
      await downloadStoredVideo(
        scene.storagePath,
        `${slug}-scene-${String(number).padStart(2, "0")}.mp4`,
      );
    } catch (e) {
      console.error(e);
      toast.error("The download couldn't start. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <li
      data-testid="scene-row"
      data-status={scene.status}
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 rounded-xl border bg-card p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center",
        isCurrent ? "border-primary/60" : "border-border",
      )}
    >
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular-nums",
          scene.status === "completed" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
        )}
      >
        {number}
      </span>
      <div className="min-w-0">
        <p className="text-sm">{scene.prompt}</p>
        <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          {scene.status === "completed" ? (
            <>
              <Check className="size-3.5 text-primary" /> Ready
            </>
          ) : scene.status === "failed" ? (
            <>
              <AlertTriangle className="size-3.5 text-destructive" />
              {scene.errorMessage ?? "This scene couldn't be made."}
            </>
          ) : active ? (
            <>
              <Loader2 className="size-3.5 animate-spin text-primary" />
              {scene.status === "saving" ? "Saving…" : `Being made… ${scene.progress}%`}
            </>
          ) : (
            <>
              <Clock className="size-3.5" /> Waiting for its turn
            </>
          )}
        </p>
      </div>
      <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1">
        {scene.status === "completed" ? (
          <>
            <Button size="sm" variant="outline" onClick={onPlay} aria-label={`Play scene ${number}`}>
              <Play /> Play
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={downloading}
              onClick={() => void download()}
              aria-label={`Download scene ${number}`}
            >
              {downloading ? <Loader2 className="animate-spin" /> : <Download />}
            </Button>
          </>
        ) : null}
        {scene.status === "failed" ? (
          <Button size="sm" variant="outline" disabled={retrying} onClick={onRetry}>
            {retrying ? <Loader2 className="animate-spin" /> : <RotateCcw />} Retry
          </Button>
        ) : null}
      </div>
    </li>
  );
}
