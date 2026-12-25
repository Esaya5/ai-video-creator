import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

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
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { VIDEO_STYLES, isActiveStatus, type VideoItem } from "@/lib/video-settings";

const URL_LIFETIME_SECONDS = 60 * 60;

const FRAME: Record<string, string> = {
  "16:9": "aspect-video",
  "9:16": "aspect-[9/16]",
  "1:1": "aspect-square",
};

function statusText(video: VideoItem): string {
  if (video.status === "queued") return "Waiting to start…";
  if (video.status === "saving") return "Saving your video…";
  return "Making your video…";
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function VideoCard({
  video,
  onReuse,
  onDelete,
  deleting,
}: {
  video: VideoItem;
  onReuse: (video: VideoItem) => void;
  onDelete: (video: VideoItem) => void;
  deleting: boolean;
}) {
  const [downloading, setDownloading] = useState(false);
  const path = video.storagePath;
  const active = isActiveStatus(video.status);

  const urlQuery = useQuery({
    queryKey: ["video-url", path],
    enabled: path !== null,
    staleTime: (URL_LIFETIME_SECONDS - 600) * 1000,
    refetchInterval: (URL_LIFETIME_SECONDS - 600) * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!path) throw new Error("No file");
      const { data, error } = await supabase.storage
        .from("videos")
        .createSignedUrl(path, URL_LIFETIME_SECONDS);
      if (error) throw error;
      return data.signedUrl;
    },
  });

  async function download() {
    if (!path) return;
    setDownloading(true);
    try {
      const name = `ai-video-${video.createdAt.slice(0, 10)}-${video.id.slice(0, 6)}.mp4`;
      const { data, error } = await supabase.storage
        .from("videos")
        .createSignedUrl(path, 120, { download: name });
      if (error) throw error;
      const a = document.createElement("a");
      a.href = data.signedUrl;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      console.error(e);
      toast.error("The download couldn't start. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  const styleLabel = VIDEO_STYLES.find((s) => s.id === video.style)?.label;
  const portrait = video.aspectRatio === "9:16";

  return (
    <article
      data-testid="video-card"
      data-status={video.status}
      className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div className="flex justify-center bg-background/60">
        <div
          className={cn(
            "relative w-full",
            FRAME[video.aspectRatio] ?? "aspect-video",
            portrait && "max-w-[56%]",
          )}
        >
          {active ? (
            <div
              role="status"
              className="bg-stage shimmer absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center"
            >
              <Loader2 className="size-6 animate-spin text-primary" />
              <p className="text-sm font-medium">{statusText(video)}</p>
              <div
                role="progressbar"
                aria-label="Video progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={video.progress}
                className="h-1.5 w-2/3 max-w-48 overflow-hidden rounded-full bg-background/60"
              >
                <div
                  className="bg-brand h-full rounded-full transition-[width] duration-700"
                  style={{ width: `${Math.max(4, video.progress)}%` }}
                />
              </div>
              <p className="text-xs text-foreground/70 tabular-nums">{video.progress}%</p>
            </div>
          ) : video.status === "failed" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center">
              <AlertTriangle className="size-6 text-destructive" />
              <p className="text-sm text-muted-foreground">
                {video.errorMessage ?? "This video couldn't be made."}
              </p>
            </div>
          ) : urlQuery.data ? (
            <video
              src={urlQuery.data}
              controls
              loop
              playsInline
              preload="metadata"
              className="absolute inset-0 size-full bg-background object-contain"
            />
          ) : urlQuery.isError ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center">
              <p className="text-sm text-muted-foreground">This video couldn't be loaded.</p>
              <Button size="sm" variant="outline" onClick={() => void urlQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : (
            <div className="shimmer absolute inset-0 bg-muted" />
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <p className="line-clamp-3 text-sm" title={video.prompt}>
          {video.prompt}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          {[
            styleLabel,
            `${video.durationSeconds}s`,
            video.aspectRatio,
            video.resolution,
            video.hasStartImage ? "from a picture" : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{formatDate(video.createdAt)}</p>

        <div className="mt-4 flex flex-wrap items-center gap-2 pt-1">
          {video.status === "completed" ? (
            <Button size="sm" onClick={() => void download()} disabled={downloading}>
              {downloading ? <Loader2 className="animate-spin" /> : <Download />}
              Download
            </Button>
          ) : null}
          <Button size="sm" variant="outline" onClick={() => onReuse(video)}>
            <RotateCcw />
            {video.status === "failed" ? "Try again" : "Reuse"}
          </Button>
          {!active ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Delete video"
                  disabled={deleting}
                  className="ml-auto text-muted-foreground hover:text-destructive"
                >
                  {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this video?</AlertDialogTitle>
                  <AlertDialogDescription>
                    The clip is removed from your library for good. This can't be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onDelete(video)}>Delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </div>
      </div>
    </article>
  );
}
