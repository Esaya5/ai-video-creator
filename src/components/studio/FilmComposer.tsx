import { Clapperboard, Loader2 } from "lucide-react";

import { OptionButton } from "@/components/studio/OptionButton";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  ASPECT_RATIOS,
  FILM_LENGTHS,
  MAX_STORY_LENGTH,
  RESOLUTIONS,
  VIDEO_STYLES,
  estimateCredits,
  sceneCount,
  type AspectRatio,
  type Resolution,
  type VideoStyleId,
} from "@/lib/video-settings";

export interface FilmComposerState {
  story: string;
  lengthSeconds: number;
  style: VideoStyleId | null;
  aspectRatio: AspectRatio;
  resolution: Resolution;
}

const SHAPE_BOX: Record<AspectRatio, string> = {
  "16:9": "h-4 w-7",
  "9:16": "h-7 w-4",
  "1:1": "size-5",
};

export function FilmComposer({
  state,
  onChange,
  onSubmit,
  submitting,
}: {
  state: FilmComposerState;
  onChange: (patch: Partial<FilmComposerState>) => void;
  onSubmit: () => void;
  submitting: boolean;
}) {
  const storyOk = state.story.trim().length >= 10;
  const scenes = sceneCount(state.lengthSeconds);
  const credits = estimateCredits(state.lengthSeconds, state.resolution);
  // Each 10-second scene takes a few minutes to make, one after another.
  const minutes = scenes * 3;
  const time =
    minutes < 60 ? `about ${minutes} minutes` : `about ${Math.round(minutes / 60)} hours`;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div>
        <div className="flex items-baseline justify-between">
          <Label htmlFor="story">Tell your story</Label>
          <span className="text-xs text-muted-foreground tabular-nums">
            {state.story.length}/{MAX_STORY_LENGTH}
          </span>
        </div>
        <Textarea
          id="story"
          value={state.story}
          maxLength={MAX_STORY_LENGTH}
          onChange={(e) => onChange({ story: e.target.value })}
          placeholder="Who is it about, what happens from beginning to end, and where does it take place?"
          className="mt-2 min-h-44 resize-y rounded-xl bg-background/40 text-base md:text-sm"
        />
        <p className="mt-2 text-xs text-muted-foreground">
          Your story is split into 10-second scenes that play one after another, like cuts in a
          film.
        </p>
      </div>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium">Length</legend>
        <div className="mt-2 grid grid-cols-5 gap-1.5">
          {FILM_LENGTHS.map((l) => (
            <OptionButton
              key={l.seconds}
              selected={state.lengthSeconds === l.seconds}
              onClick={() => onChange({ lengthSeconds: l.seconds })}
              className="px-1 text-center text-xs font-medium"
            >
              {l.label}
            </OptionButton>
          ))}
        </div>
      </fieldset>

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
      </fieldset>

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

      <dl
        data-testid="film-estimate"
        className="mt-6 grid grid-cols-3 gap-2 rounded-xl border border-border bg-background/40 p-3 text-center"
      >
        <div>
          <dt className="text-xs text-muted-foreground">Scenes</dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">{scenes}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Credits</dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">about {credits}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Time</dt>
          <dd className="mt-0.5 text-sm font-semibold">{time}</dd>
        </div>
      </dl>

      <Button
        type="submit"
        size="lg"
        disabled={!storyOk || submitting}
        className="mt-6 h-12 w-full rounded-full text-base shadow-glow"
      >
        {submitting ? <Loader2 className="animate-spin" /> : <Clapperboard />}
        {submitting ? "Writing the scenes…" : "Create long video"}
      </Button>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        Scenes are made while this studio is open. Close it and the video picks up where it left
        off next time.
      </p>
    </form>
  );
}
