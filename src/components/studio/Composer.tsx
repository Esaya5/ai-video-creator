import { ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { readImageAsJpeg } from "@/lib/image-file";
import { cn } from "@/lib/utils";
import {
  ASPECT_RATIOS,
  MAX_PROMPT_LENGTH,
  MAX_SECONDS,
  MIN_SECONDS,
  RESOLUTIONS,
  VIDEO_STYLES,
  type AspectRatio,
  type Resolution,
  type VideoStyleId,
} from "@/lib/video-settings";

export interface ComposerState {
  prompt: string;
  style: VideoStyleId | null;
  aspectRatio: AspectRatio;
  durationSeconds: number;
  resolution: Resolution;
  startImage: { data: string; previewUrl: string } | null;
}

const IDEAS = [
  "A paper boat drifting down a rain-soaked city street at night, neon reflections, slow tracking shot",
  "A golden retriever puppy chasing bubbles in a sunny garden, slow motion",
  "Drone flight over misty mountains at sunrise, clouds rolling through the valleys",
  "A cup of coffee being poured in a cosy café, steam rising, close-up",
] as const;

const SHAPE_BOX: Record<AspectRatio, string> = {
  "16:9": "h-4 w-7",
  "9:16": "h-7 w-4",
  "1:1": "size-5",
};

function OptionButton({
  selected,
  onClick,
  children,
  className,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "cursor-pointer rounded-xl border px-3 py-2 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
        selected
          ? "border-primary bg-primary/10 text-foreground"
          : "border-border bg-background/40 text-muted-foreground hover:border-foreground/30 hover:text-foreground",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Composer({
  state,
  onChange,
  onSubmit,
  submitting,
  busy,
}: {
  state: ComposerState;
  onChange: (patch: Partial<ComposerState>) => void;
  onSubmit: () => void;
  submitting: boolean;
  busy: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [readingImage, setReadingImage] = useState(false);
  const promptOk = state.prompt.trim().length >= 3;

  async function pickImage(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Choose a picture file, such as a JPG or PNG.");
      return;
    }
    setReadingImage(true);
    try {
      onChange({ startImage: await readImageAsJpeg(file) });
    } catch (e) {
      console.error(e);
      toast.error("That picture couldn't be read. Try a JPG or PNG.");
    } finally {
      setReadingImage(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="rounded-3xl border border-border bg-card p-5 shadow-panel sm:p-6"
    >
      <h2 className="text-lg font-semibold">New video</h2>

      <div className="mt-5">
        <div className="flex items-baseline justify-between">
          <Label htmlFor="prompt">Describe your video</Label>
          <span className="text-xs text-muted-foreground tabular-nums">
            {state.prompt.length}/{MAX_PROMPT_LENGTH}
          </span>
        </div>
        <Textarea
          id="prompt"
          value={state.prompt}
          maxLength={MAX_PROMPT_LENGTH}
          onChange={(e) => onChange({ prompt: e.target.value })}
          placeholder="What happens, where, and how does the camera move?"
          className="mt-2 min-h-32 resize-y rounded-xl bg-background/40 text-base md:text-sm"
        />
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {IDEAS.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => onChange({ prompt: idea })}
              className="max-w-full cursor-pointer truncate rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
            >
              {idea.split(",")[0]}
            </button>
          ))}
        </div>
      </div>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium">Look</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          <OptionButton selected={state.style === null} onClick={() => onChange({ style: null })}>
            None
          </OptionButton>
          {VIDEO_STYLES.map((s) => (
            <OptionButton
              key={s.id}
              selected={state.style === s.id}
              onClick={() => onChange({ style: s.id })}
            >
              {s.label}
            </OptionButton>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium">Shape</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {ASPECT_RATIOS.map((a) => (
            <OptionButton
              key={a.value}
              selected={state.aspectRatio === a.value}
              onClick={() => onChange({ aspectRatio: a.value })}
              className="flex flex-col items-center gap-2 py-3 text-center"
            >
              <span className="flex h-7 items-center">
                <span className={cn("rounded-[4px] border-2 border-current", SHAPE_BOX[a.value])} />
              </span>
              <span className="text-xs font-medium">{a.label}</span>
            </OptionButton>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {ASPECT_RATIOS.find((a) => a.value === state.aspectRatio)?.hint}
        </p>
      </fieldset>

      <div className="mt-6">
        <div className="flex items-baseline justify-between">
          <Label id="length-label">Length</Label>
          <span className="text-sm font-semibold tabular-nums">{state.durationSeconds} seconds</span>
        </div>
        <Slider
          aria-label="Length in seconds"
          className="mt-3"
          min={MIN_SECONDS}
          max={MAX_SECONDS}
          step={1}
          value={[state.durationSeconds]}
          onValueChange={(v) => {
            const next = v[0];
            if (next !== undefined) onChange({ durationSeconds: next });
          }}
        />
      </div>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium">Quality</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {RESOLUTIONS.map((r) => (
            <OptionButton
              key={r.value}
              selected={state.resolution === r.value}
              onClick={() => onChange({ resolution: r.value })}
            >
              <span className="block font-medium text-foreground">{r.label}</span>
              <span className="text-xs">
                {r.value} · {r.hint}
              </span>
            </OptionButton>
          ))}
        </div>
      </fieldset>

      <div className="mt-6">
        <p className="text-sm font-medium">Starting picture (optional)</p>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label="Choose a starting picture"
          onChange={(e) => void pickImage(e.target.files?.[0])}
        />
        {state.startImage ? (
          <div className="mt-2 flex items-center gap-3 rounded-xl border border-border bg-background/40 p-2">
            <img
              src={state.startImage.previewUrl}
              alt="Starting picture"
              className="size-14 shrink-0 rounded-lg object-cover"
            />
            <p className="min-w-0 flex-1 text-xs text-muted-foreground">
              The video will begin from this picture.
            </p>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="Remove starting picture"
              onClick={() => onChange({ startImage: null })}
            >
              <X />
            </Button>
          </div>
        ) : (
          <button
            type="button"
            disabled={readingImage}
            onClick={() => fileRef.current?.click()}
            className="mt-2 flex w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border px-3 py-3 text-left text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
          >
            {readingImage ? (
              <Loader2 className="size-4 shrink-0 animate-spin" />
            ) : (
              <ImagePlus className="size-4 shrink-0" />
            )}
            Add a photo to bring to life
          </button>
        )}
      </div>

      <Button
        type="submit"
        size="lg"
        disabled={!promptOk || submitting || busy}
        className="mt-7 h-12 w-full rounded-full text-base shadow-glow"
      >
        {submitting ? <Loader2 className="animate-spin" /> : <Sparkles />}
        {submitting ? "Starting…" : "Generate video"}
      </Button>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        {busy
          ? "A video is being made. You can start the next one when it finishes."
          : "Videos are made one at a time and usually take a few minutes."}
      </p>
    </form>
  );
}
