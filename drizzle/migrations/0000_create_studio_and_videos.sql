CREATE TABLE public.studio_owner (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  user_id uuid NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.studio_owner TO authenticated;
GRANT ALL ON public.studio_owner TO service_role;
ALTER TABLE public.studio_owner ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner can read the owner row" ON public.studio_owner
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.is_studio_owner()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.studio_owner WHERE user_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.claim_studio()
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  INSERT INTO public.studio_owner (singleton, user_id)
  VALUES (true, auth.uid())
  ON CONFLICT (singleton) DO NOTHING;
  RETURN EXISTS (SELECT 1 FROM public.studio_owner WHERE user_id = auth.uid());
END;
$$;

REVOKE EXECUTE ON FUNCTION public.is_studio_owner() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.claim_studio() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_studio_owner() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_studio() TO authenticated, service_role;

CREATE TABLE public.videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  prompt text NOT NULL,
  style text,
  aspect_ratio text NOT NULL DEFAULT '16:9',
  duration_seconds integer NOT NULL DEFAULT 6,
  resolution text NOT NULL DEFAULT '720p',
  has_start_image boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','in_progress','saving','completed','failed')),
  progress integer NOT NULL DEFAULT 0,
  job_id text,
  storage_path text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX videos_user_created_idx ON public.videos (user_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.videos TO authenticated;
GRANT ALL ON public.videos TO service_role;
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner reads own videos" ON public.videos
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) AND (select public.is_studio_owner()));
CREATE POLICY "Owner creates own videos" ON public.videos
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) AND (select public.is_studio_owner()));
CREATE POLICY "Owner updates own videos" ON public.videos
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()) AND (select public.is_studio_owner()))
  WITH CHECK (user_id = (select auth.uid()) AND (select public.is_studio_owner()));
CREATE POLICY "Owner deletes own videos" ON public.videos
  FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()) AND (select public.is_studio_owner()));

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER videos_touch_updated_at BEFORE UPDATE ON public.videos
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE POLICY "Studio owner reads own video files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'videos' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.is_studio_owner()));
CREATE POLICY "Studio owner uploads own video files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'videos' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.is_studio_owner()));
CREATE POLICY "Studio owner updates own video files" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'videos' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.is_studio_owner()))
  WITH CHECK (bucket_id = 'videos' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.is_studio_owner()));
CREATE POLICY "Studio owner deletes own video files" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'videos' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.is_studio_owner()));