import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { Loader2 } from "lucide-react";
import { useState } from "react";

import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) throw redirect({ to: "/studio" });
  },
  head: () => ({
    meta: [
      { title: "Sign in — AI Video Creator" },
      { name: "description", content: "Sign in to open your private AI video studio." },
      { property: "og:title", content: "Sign in — AI Video Creator" },
      { property: "og:description", content: "Sign in to open your private AI video studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

type Provider = "google" | "lovable";

function GoogleLogo() {
  return (
    <svg
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className="size-[18px]!"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function AuthPage() {
  const navigate = Route.useNavigate();
  const [pending, setPending] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function signIn(provider: Provider) {
    setError(null);
    setPending(provider);
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: `${window.location.origin}/auth`,
      });
      if (result.redirected) return;
      if (result.error) {
        setError("Sign-in didn't complete. Please try again.");
        setPending(null);
        return;
      }
      await navigate({ to: "/studio" });
    } catch (e) {
      console.error(e);
      setError("Sign-in didn't complete. Please try again.");
      setPending(null);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      <div aria-hidden="true" className="bg-stage absolute inset-0 opacity-60" />
      <div className="relative w-full max-w-sm rounded-3xl border border-border bg-card/90 p-8 shadow-panel backdrop-blur-xl">
        <Link to="/" aria-label="AI Video Creator home">
          <Logo />
        </Link>
        <h1 className="mt-8 text-2xl font-semibold">Open your studio</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Sign in to make videos and see the clips you've already created.
        </p>

        <div className="mt-8 grid gap-3">
          <Button
            type="button"
            size="lg"
            disabled={pending !== null}
            onClick={() => signIn("google")}
            className="h-11 w-full gap-2.5 border border-google-border bg-google-bg px-3 font-medium text-google-text shadow-none hover:bg-google-bg/80"
          >
            {pending === "google" ? <Loader2 className="animate-spin" /> : <GoogleLogo />}
            Continue with Google
          </Button>
          <Button
            type="button"
            size="lg"
            variant="outline"
            disabled={pending !== null}
            onClick={() => signIn("lovable")}
            className="h-11 w-full gap-2.5 px-3"
          >
            {pending === "lovable" ? (
              <Loader2 className="animate-spin" />
            ) : (
              <LovableMark className="size-[18px]!" />
            )}
            Continue with Lovable
          </Button>
        </div>

        {error ? (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
          This is a private studio. The first account to sign in becomes its owner, and only that
          account can make videos.
        </p>
      </div>
    </main>
  );
}
