import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Clapperboard, Download, ImagePlus, Ratio, Timer, Wand2 } from "lucide-react";

import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "AI Video Creator — turn a description into a video clip" },
      {
        name: "description",
        content:
          "Describe a scene, pick a shape and length, and get a finished AI video clip you can download.",
      },
      { property: "og:title", content: "AI Video Creator — turn a description into a video clip" },
      {
        property: "og:description",
        content:
          "Describe a scene, pick a shape and length, and get a finished AI video clip you can download.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const STEPS = [
  {
    icon: Wand2,
    title: "Describe the scene",
    text: "Write what you want to see: the subject, the place, the mood, how the camera moves.",
  },
  {
    icon: Ratio,
    title: "Pick shape and length",
    text: "Landscape, portrait or square, from 3 to 10 seconds, in HD or Full HD.",
  },
  {
    icon: Download,
    title: "Watch and download",
    text: "Your clip appears in your library within minutes, ready to play, download or remake.",
  },
] as const;

const FEATURES = [
  { icon: Clapperboard, title: "Six looks", text: "Cinematic, anime, 3D, documentary, retro film or product shot." },
  { icon: ImagePlus, title: "Start from a picture", text: "Upload a photo and bring it to life as the first frame." },
  { icon: Timer, title: "Live progress", text: "See how far along each clip is while it's being made." },
] as const;

function Index() {
  return (
    <div className="min-h-screen overflow-x-clip">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <Button asChild size="sm" variant="outline">
          <Link to="/studio">Open studio</Link>
        </Button>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-10 pb-20 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
              <span className="rec-dot size-1.5 rounded-full bg-primary" />
              Text to video studio
            </p>
            <h1 className="mt-6 text-4xl leading-[1.08] font-semibold text-balance sm:text-5xl lg:text-6xl">
              Type a scene. <span className="text-brand">Get a clip.</span>
            </h1>
            <p className="mt-6 max-w-lg text-lg text-muted-foreground">
              AI Video Creator turns a written description — or one of your photos — into a short
              video you can download and share.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Button asChild size="lg" className="h-12 rounded-full px-7 text-base shadow-glow">
                <Link to="/studio">
                  Start creating <ArrowRight />
                </Link>
              </Button>
              <span className="text-sm text-muted-foreground">Clips from 3 to 10 seconds</span>
            </div>
          </div>

          <div aria-hidden="true" className="relative">
            <div className="bg-stage relative aspect-video overflow-hidden rounded-3xl border border-border shadow-panel">
              <div className="absolute inset-4 rounded-2xl border border-foreground/20" />
              <div className="absolute top-7 left-7 flex items-center gap-2 font-mono text-xs text-foreground/90">
                <span className="rec-dot size-2 rounded-full bg-destructive" /> REC 00:06
              </div>
              <div className="absolute top-7 right-7 font-mono text-xs text-foreground/70">
                16:9 · 1080p
              </div>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="flex size-16 items-center justify-center rounded-full bg-background/50 backdrop-blur-md">
                  <svg viewBox="0 0 24 24" className="size-7 fill-foreground">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </span>
              </div>
            </div>
            <div className="relative -mt-8 mr-4 ml-6 rounded-2xl border border-border bg-card p-4 shadow-panel sm:ml-16">
              <p className="text-xs font-medium text-muted-foreground">Your description</p>
              <p className="mt-1.5 text-sm">
                A paper boat drifting down a rain-soaked city street at night, neon reflections,
                slow tracking shot
              </p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="bg-brand h-full w-2/3 rounded-full" />
              </div>
            </div>
          </div>
        </section>

        <section className="border-y border-border bg-card/40">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <h2 className="text-2xl font-semibold sm:text-3xl">Three steps to a finished clip</h2>
            <ol className="mt-10 grid gap-6 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="rounded-2xl border border-border bg-card p-6">
                  <div className="flex items-center justify-between">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-accent">
                      <step.icon className="size-5 text-primary" />
                    </span>
                    <span className="font-display text-sm text-muted-foreground">0{i + 1}</span>
                  </div>
                  <h3 className="mt-5 text-base font-semibold">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16">
          <div className="grid gap-8 md:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="flex gap-4">
                <f.icon className="mt-0.5 size-5 shrink-0 text-primary" />
                <div>
                  <h3 className="text-sm font-semibold">{f.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-muted-foreground">
          <span>AI Video Creator</span>
          <Link to="/studio" className="hover:text-foreground">
            Open studio
          </Link>
        </div>
      </footer>
    </div>
  );
}
