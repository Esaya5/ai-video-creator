import { Link } from "@tanstack/react-router";
import { ArrowRight, Loader2 } from "lucide-react";

import { formatLength, type FilmItem } from "@/lib/video-settings";

export function filmStatusLabel(film: FilmItem): string {
  if (film.status === "completed") {
    return film.failedScenes > 0
      ? `Finished · ${film.failedScenes} ${film.failedScenes === 1 ? "scene" : "scenes"} to retry`
      : "Finished";
  }
  if (film.status === "paused") return film.rendering ? "Pausing after this scene" : "Paused";
  return film.rendering ? "Making a scene…" : "Waiting for its turn";
}

export function FilmCard({ film }: { film: FilmItem }) {
  const percent =
    film.totalScenes === 0 ? 0 : Math.round((film.completedScenes / film.totalScenes) * 100);
  return (
    <Link
      to="/films/$filmId"
      params={{ filmId: film.id }}
      data-testid="film-card"
      className="group block rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-sans text-base font-semibold tracking-normal">
            {film.title}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {formatLength(film.targetSeconds)} · {film.aspectRatio} · {film.resolution}
          </p>
        </div>
        <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
      </div>
      <div
        role="progressbar"
        aria-label={`${film.title} progress`}
        aria-valuemin={0}
        aria-valuemax={film.totalScenes}
        aria-valuenow={film.completedScenes}
        className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="bg-brand h-full rounded-full transition-[width] duration-700"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {film.rendering ? <Loader2 className="size-3 shrink-0 animate-spin text-primary" /> : null}
          <span className="truncate">{filmStatusLabel(film)}</span>
        </span>
        <span className="shrink-0 tabular-nums">
          {film.completedScenes} of {film.totalScenes} scenes
        </span>
      </div>
    </Link>
  );
}
