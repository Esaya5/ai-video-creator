import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect } from "react";
import { toast } from "sonner";

import { tickStudio } from "@/lib/videos.functions";

const POLL_MS = 5000;

/**
 * Keeps videos moving while the studio is open: every few seconds it checks the video being
 * made and starts the next waiting scene of a long video, then refreshes the lists.
 */
export function useGenerationDriver(enabled: boolean) {
  const queryClient = useQueryClient();
  const tick = useServerFn(tickStudio);

  const { data } = useQuery({
    queryKey: ["studio-tick"],
    enabled,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
    gcTime: 0,
    retry: false,
    queryFn: () => tick(),
  });

  const stamp = data?.stamp;
  useEffect(() => {
    if (stamp === undefined) return;
    void queryClient.invalidateQueries({ queryKey: ["videos"] });
    void queryClient.invalidateQueries({ queryKey: ["films"] });
    void queryClient.invalidateQueries({ queryKey: ["film"] });
  }, [stamp, queryClient]);

  const finished = data?.finished;
  const finishedKey = finished ? `${finished.id}:${finished.status}` : undefined;
  useEffect(() => {
    if (!finished || finished.filmId) return;
    if (finished.status === "completed") toast.success("Your video is ready.");
    if (finished.status === "failed") {
      toast.error(finished.errorMessage ?? "The video couldn't be made.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishedKey]);

  const notice = data?.notice;
  useEffect(() => {
    if (notice) toast.warning(notice, { duration: 12000 });
  }, [notice]);
}
