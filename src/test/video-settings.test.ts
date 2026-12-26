import { describe, expect, it } from "vitest";

import {
  buildModelPrompt,
  buildScenePrompt,
  estimateCredits,
  filmRequestSchema,
  isActiveStatus,
  sceneCount,
  videoRequestSchema,
} from "@/lib/video-settings";

const base = {
  prompt: "A fox running through snow",
  style: null,
  aspectRatio: "16:9",
  durationSeconds: 6,
  resolution: "720p",
  startImage: null,
};

describe("video request rules", () => {
  it("accepts clips between 3 and 10 seconds only", () => {
    expect(videoRequestSchema.safeParse({ ...base, durationSeconds: 3 }).success).toBe(true);
    expect(videoRequestSchema.safeParse({ ...base, durationSeconds: 10 }).success).toBe(true);
    expect(videoRequestSchema.safeParse({ ...base, durationSeconds: 2 }).success).toBe(false);
    expect(videoRequestSchema.safeParse({ ...base, durationSeconds: 11 }).success).toBe(false);
  });

  it("rejects an empty description and unknown shapes", () => {
    expect(videoRequestSchema.safeParse({ ...base, prompt: "  " }).success).toBe(false);
    expect(videoRequestSchema.safeParse({ ...base, aspectRatio: "4:3" }).success).toBe(false);
  });

  it("adds the chosen style's direction to the description", () => {
    expect(buildModelPrompt(" A fox ", null)).toBe("A fox");
    expect(buildModelPrompt("A fox", "anime")).toContain("A fox\n\nStyle: Hand-drawn anime");
  });

  it("treats queued, in-progress and saving videos as still being made", () => {
    expect(["queued", "in_progress", "saving"].every((s) => isActiveStatus(s as never))).toBe(true);
    expect(isActiveStatus("completed")).toBe(false);
    expect(isActiveStatus("failed")).toBe(false);
    expect(isActiveStatus("pending")).toBe(false);
  });
});

describe("long video rules", () => {
  const film = {
    story: "A fox travels from the forest to the sea.",
    lengthSeconds: 600,
    style: null,
    aspectRatio: "16:9",
    resolution: "720p",
  };

  it("allows long videos up to 10 minutes and nothing longer", () => {
    expect(filmRequestSchema.safeParse(film).success).toBe(true);
    expect(filmRequestSchema.safeParse({ ...film, lengthSeconds: 30 }).success).toBe(true);
    expect(filmRequestSchema.safeParse({ ...film, lengthSeconds: 610 }).success).toBe(false);
    expect(filmRequestSchema.safeParse({ ...film, lengthSeconds: 1200 }).success).toBe(false);
  });

  it("splits a 10-minute video into 60 ten-second scenes", () => {
    expect(sceneCount(600)).toBe(60);
    expect(sceneCount(30)).toBe(3);
  });

  it("estimates about 170 credits for 10 minutes in HD and about 250 in Full HD", () => {
    expect(estimateCredits(600, "720p")).toBe(168);
    expect(estimateCredits(600, "1080p")).toBe(252);
  });

  it("puts the shared look in front of every scene", () => {
    expect(buildScenePrompt("Mia, red coat.", "Mia runs.", null)).toBe(
      "Mia, red coat.\n\nThis shot: Mia runs.",
    );
  });
});
