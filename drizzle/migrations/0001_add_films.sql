CREATE TABLE public.films (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL,
  story text NOT NULL,
  look text NOT NULL DEFAULT '',
  style text,
  aspect_ratio text NOT NULL DEFAULT '16:9',
  resolution text NOT NULL DEFAULT '720p',
  target_seconds integer NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX films_user_created_idx ON public.films (user_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.films TO authenticated;
GRANT ALL ON public.films TO service_role;
ALTER TABLE public.films ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner reads own films" ON public.films
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) AND (select public.is_studio_owner()));
CREATE POLICY "Owner creates own films" ON public.films
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) AND (select public.is_studio_owner()));
CREATE POLICY "Owner updates own films" ON public.films
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()) AND (select public.is_studio_owner()))
  WITH CHECK (user_id = (select auth.uid()) AND (select public.is_studio_owner()));
CREATE POLICY "Owner deletes own films" ON public.films
  FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()) AND (select public.is_studio_owner()));
CREATE TRIGGER films_touch_updated_at BEFORE UPDATE ON public.films
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.videos
  ADD COLUMN film_id uuid REFERENCES public.films(id) ON DELETE CASCADE,
  ADD COLUMN scene_index integer;
ALTER TABLE public.videos DROP CONSTRAINT videos_status_check;
ALTER TABLE public.videos ADD CONSTRAINT videos_status_check
  CHECK (status IN ('pending','queued','in_progress','saving','completed','failed'));
CREATE INDEX videos_film_scene_idx ON public.videos (film_id, scene_index);
CREATE INDEX videos_status_idx ON public.videos (status);

CREATE VIEW public.film_progress WITH (security_invoker = true) AS
  SELECT film_id,
         count(*)::int AS total,
         count(*) FILTER (WHERE status = 'completed')::int AS completed,
         count(*) FILTER (WHERE status = 'failed')::int AS failed
  FROM public.videos
  WHERE film_id IS NOT NULL
  GROUP BY film_id;
GRANT SELECT ON public.film_progress TO authenticated, service_role;