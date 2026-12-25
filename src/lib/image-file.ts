/** Scales a picked image down in the browser and returns it as JPEG base64 with a preview URL. */
export async function readImageAsJpeg(
  file: File,
  maxSide = 1280,
): Promise<{ data: string; previewUrl: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const previewUrl = canvas.toDataURL("image/jpeg", 0.88);
  const data = previewUrl.slice(previewUrl.indexOf(",") + 1);
  return { data, previewUrl };
}
