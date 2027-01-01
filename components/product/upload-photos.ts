import {ACCEPTED_IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGE_MB} from "@/lib/upload-limits";

const MAX_EDGE = 1800;

// Scales a photo down to at most 1800px on its long edge and saves it as JPEG.
// Returns null when the file cannot be read as a picture at all.
async function shrinkPhoto(file: File): Promise<File | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (!blob) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`, {type: "image/jpeg"});
  } catch {
    // Not decodable here: send the original only if the server would accept it.
    return ACCEPTED_IMAGE_TYPES.includes(file.type as (typeof ACCEPTED_IMAGE_TYPES)[number]) ? file : null;
  }
}

// A customer's own photos, sent to us and returned as addresses. Phone photos are large; shrinking them
// first keeps the upload quick and well inside the server's request limit. Throws a message to show.
export async function uploadPhotos(files: File[]): Promise<string[]> {
  const form = new FormData();
  for (const file of files) {
    const small = await shrinkPhoto(file);
    if (!small) throw new Error(`"${file.name}" is not a photo we can use. Please choose a JPG, PNG or WebP picture.`);
    if (small.size > MAX_IMAGE_BYTES) throw new Error(`"${file.name}" is bigger than ${MAX_IMAGE_MB}MB. Please choose a smaller photo.`);
    form.append("files", small);
  }
  const response = await fetch("/api/product-options/upload", {method: "POST", body: form}).catch(() => null);
  const body = (await response?.json().catch(() => null)) as {urls?: string[]; error?: string} | null;
  if (!response?.ok || !body?.urls) throw new Error(body?.error ?? "We could not upload your photo. Please try again.");
  return body.urls;
}

export const uploadProblem = (error: unknown) => (error instanceof Error ? error.message : "We could not upload your photo. Please try again.");
