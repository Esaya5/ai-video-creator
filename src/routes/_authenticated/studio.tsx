import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Film, Loader2, Lock } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Composer, type ComposerState } from "@/components/studio/Composer";
import { FilmCard } from "@/components/studio/FilmCard";
import { FilmComposer, type FilmComposerState } from "@/components/studio/FilmComposer";
import { StudioHeader } from "@/components/studio/StudioHeader";
import { VideoCard } from "@/components/studio/VideoCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useGenerationDriver } from "@/hooks/use-generation-driver";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_SECONDS,
  MAX_SECONDS,
  MIN_SECONDS,
  isActiveStatus,
  isAspectRatio,
  isResolution,
  isVideoStyle,
  type VideoItem,
} from "@/lib/video-settings";
import {
  getFilms,
  getStudioAccess,
  getVideos,
  removeVideo,
  startFilm,
  startVideo,
} from "@/lib/videos.functions";

const PAGE_SIZE = 12;

const accessQuery = queryOptions({
  queryKey: ["studio-access"],
  queryFn: () => getStudioAccess(),
  staleTime: 5 * 60 * 1000,
});

const videosKey = (limit: number) => ["videos", limit] as const;

export const Route = createFileRoute("/_authenticated/studio")({
  head: () => ({
    meta: [
      { title: "Studio — AI Video Creator" },
      { name: "description", content: "Make new AI videos and browse the clips you've created." },
      { property: "og:title", content: "Studio — AI Video Creator" },
      { property: "og:description", content: "Make new AI videos and browse the clips you've created." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(accessQuery),
  pendingComponent: () => (
    <div className="flex min-h-screen items-center justify-center">
      <Loader2 className="size-6 animate-spin text-primary" aria-label="Loading" />
    </div>
  ),
  errorComponent: StudioError,
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center text-muted-foreground">
      Page not found
    </div>
  ),
  component: StudioPage,
});

function StudioError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  console.error(error);
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-xl font-semibold">The studio didn't load</h1>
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

function StudioPage() {
  const { data: access } = useSuspenseQuery(accessQuery);
  return (
    <div className="min-h-screen">
      <StudioHeader />
      {access.isOwner ? <Studio /> : <PrivateNotice />}
    </div>
  );
}

function PrivateNotice() {
  return (
    <main className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-accent">
        <Lock className="size-6 text-primary" />
      </span>
      <h1 className="mt-6 text-2xl font-semibold">This studio is private</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Only the owner's account can make and see videos here. If you're the owner, sign out and
        sign back in with the account you used the first time.
      </p>
    </main>
  );
}

const EMPTY_COMPOSER: ComposerState = {
  prompt: "",
  style: "cinematic",
  aspectRatio: "16:9",
  durationSeconds: DEFAULT_SECONDS,
  resolution: "720p",
  startImage: null,
};

const EMPTY_FILM: FilmComposerState = {
  story: "",
  lengthSeconds: 60,
  style: "cinematic",
  aspectRatio: "16:9",
  resolution: "720p",
};

function Studio() {
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [composer, setComposer] = useState<ComposerState>(EMPTY_COMPOSER);
  const composerRef = useRef<HTMLDivElement>(null);

  const navigate = Route.useNavigate();
  const [mode, setMode] = useState("clip");
  const [filmForm, setFilmForm] = useState<FilmComposerState>(EMPTY_FILM);

  const fetchVideos = useServerFn(getVideos);
  const fetchFilms = useServerFn(getFilms);
  const start = useServerFn(startVideo);
  const startLong = useServerFn(startFilm);
  const remove = useServerFn(removeVideo);

  const list = useQuery({
    queryKey: videosKey(limit),
    queryFn: () => fetchVideos({ data: { limit } }),
    placeholderData: keepPreviousData,
  });
  const filmsQuery = useQuery({ queryKey: ["films"], queryFn: () => fetchFilms() });
  const videos = list.data?.videos ?? [];
  const films = filmsQuery.data ?? [];
  const activeVideo = videos.find((v) => isActiveStatus(v.status));
  const filmAtWork = films.find((f) => f.rendering || f.status === "active");
  const busy = activeVideo !== undefined || filmAtWork !== undefined;

  // While anything is being made, keep checking on it and start the next scene when it's done.
  useGenerationDriver(busy);

  const create = useMutation({
    mutationFn: () =>
      start({
        data: {
          prompt: composer.prompt,
          style: composer.style,
          aspectRatio: composer.aspectRatio,
          durationSeconds: composer.durationSeconds,
          resolution: composer.resolution,
          startImage: composer.startImage
            ? { data: composer.startImage.data, mimeType: "image/jpeg" as const }
            : null,
        },
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["videos"] });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.video.status === "failed") {
        toast.error(result.video.errorMessage ?? "The video couldn't be made.");
        return;
      }
      toast.success("Your video is on its way.");
      setComposer((c) => ({ ...c, prompt: "", startImage: null }));
    },
    onError: (e) => {
      console.error(e);
      toast.error("The video couldn't be started. Please try again.");
    },
  });

  const createLong = useMutation({
    mutationFn: () => startLong({ data: filmForm }),
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["films"] });
      setFilmForm((f) => ({ ...f, story: "" }));
      toast.success("Your scenes are written. The first one is starting.");
      await navigate({ to: "/films/$filmId", params: { filmId: result.filmId } });
    },
    onError: (e) => {
      console.error(e);
      toast.error("The long video couldn't be started. Please try again.");
    },
  });

  const del = useMutation({
    mutationFn: (video: VideoItem) => remove({ data: { id: video.id } }),
    onSuccess: async (result) => {
      if (!result.ok) toast.error(result.error);
      await queryClient.invalidateQueries({ queryKey: ["videos"] });
    },
    onError: (e) => {
      console.error(e);
      toast.error("The video couldn't be deleted. Please try again.");
    },
  });

  function reuse(video: VideoItem) {
    setComposer((c) => ({
      ...c,
      prompt: video.prompt,
      style: isVideoStyle(video.style) ? video.style : null,
      aspectRatio: isAspectRatio(video.aspectRatio) ? video.aspectRatio : c.aspectRatio,
      durationSeconds: Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, video.durationSeconds)),
      resolution: isResolution(video.resolution) ? video.resolution : c.resolution,
    }));
    setMode("clip");
    composerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    toast("Settings copied into the form.");
  }

  return (
    <main className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[400px_minmax(0,1fr)]">
      <div ref={composerRef} className="scroll-mt-6 lg:sticky lg:top-6 lg:self-start">
        <div className="rounded-3xl border border-border bg-card p-5 shadow-panel sm:p-6">
          <h2 className="text-lg font-semibold">New video</h2>
          <Tabs value={mode} onValueChange={setMode} className="mt-4">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="clip">Short clip</TabsTrigger>
              <TabsTrigger value="film">Long video</TabsTrigger>
            </TabsList>
            <TabsContent value="clip" className="mt-5">
              <Composer
                state={composer}
                onChange={(patch) => setComposer((c) => ({ ...c, ...patch }))}
                onSubmit={() => create.mutate()}
                submitting={create.isPending}
                busy={busy}
                busyReason={
                  activeVideo
                    ? "A video is being made. You can start the next one when it finishes."
                    : "A long video is being made. Pause it to make a short clip."
                }
              />
            </TabsContent>
            <TabsContent value="film" className="mt-5">
              <FilmComposer
                state={filmForm}
                onChange={(patch) => setFilmForm((f) => ({ ...f, ...patch }))}
                onSubmit={() => createLong.mutate()}
                submitting={createLong.isPending}
              />
            </TabsContent>
          </Tabs>
        </div>
      </div>

      <div className="min-w-0">
        {films.length > 0 ? (
          <section aria-labelledby="films-heading" className="mb-10">
            <h2 id="films-heading" className="text-xl font-semibold">
              Long videos
            </h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {films.map((film) => (
                <FilmCard key={film.id} film={film} />
              ))}
            </div>
          </section>
        ) : null}

      <section aria-labelledby="library-heading" className="min-w-0">
        <div className="flex items-baseline justify-between">
          <h1 id="library-heading" className="text-xl font-semibold">
            Your videos
          </h1>
          {videos.length > 0 ? (
            <span className="text-sm text-muted-foreground">
              {videos.length}
              {list.data?.hasMore ? "+" : ""} {videos.length === 1 ? "clip" : "clips"}
            </span>
          ) : null}
        </div>

        {list.isPending ? (
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="shimmer aspect-[4/3] rounded-2xl bg-card" />
            ))}
          </div>
        ) : list.isError ? (
          <div className="mt-6 rounded-2xl border border-border bg-card p-10 text-center">
            <p className="text-sm text-muted-foreground">Your videos couldn't be loaded.</p>
            <Button className="mt-4" variant="outline" onClick={() => void list.refetch()}>
              Try again
            </Button>
          </div>
        ) : videos.length === 0 ? (
          <div className="mt-6 flex flex-col items-center rounded-3xl border border-dashed border-border px-6 py-20 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-accent">
              <Film className="size-6 text-primary" />
            </span>
            <h2 className="mt-5 text-lg font-semibold">No videos yet</h2>
            <p className="mt-2 max-w-xs text-sm text-muted-foreground">
              Describe a scene in the form and press Generate video. Your clip will show up here.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-6 grid items-start gap-5 sm:grid-cols-2">
              {videos.map((video) => (
                <VideoCard
                  key={video.id}
                  video={video}
                  onReuse={reuse}
                  onDelete={(v) => del.mutate(v)}
                  deleting={del.isPending && del.variables?.id === video.id}
                />
              ))}
            </div>
            {list.data?.hasMore ? (
              <div className="mt-8 flex justify-center">
                <Button
                  variant="outline"
                  disabled={list.isFetching}
                  onClick={() => setLimit((l) => l + PAGE_SIZE)}
                >
                  {list.isFetching ? <Loader2 className="animate-spin" /> : null}
                  Show more
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>
      </div>
    </main>
  );
}
