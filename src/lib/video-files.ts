import { supabase } from "@/integrations/supabase/client";

/** Starts a browser download of a stored clip through a short-lived link. */
export async function downloadStoredVideo(path: string, filename: string): Promise<void> {
  const { data, error } = await supabase.storage
    .from("videos")
    .createSignedUrl(path, 120, { download: filename });
  if (error) throw error;
  const a = document.createElement("a");
  a.href = data.signedUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
