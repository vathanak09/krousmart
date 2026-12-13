import { uploadFileToSupabaseStorage } from './supabaseSync';

/**
 * Compresses and center-crops a student portrait image to crisp square JPEG,
 * uploads to Supabase Storage ('student-media') when signed in,
 * or falls back to local server (/api/upload) / embedded dataUrl.
 */
export async function processAndUploadImage(
  fileOrDataUrl: File | string,
  options: { squareCrop?: boolean; maxSize?: number } = { squareCrop: true, maxSize: 380 }
): Promise<string> {
  const rawDataUrl =
    typeof fileOrDataUrl === 'string' ? fileOrDataUrl : await readFileAsDataUrl(fileOrDataUrl);

  const optimizedDataUrl = await resizeImageDataUrl(
    rawDataUrl,
    options.maxSize ?? 380,
    options.squareCrop ?? true
  );

  const filename =
    typeof fileOrDataUrl === 'string' ? 'camera-photo.jpg' : fileOrDataUrl.name || 'photo.jpg';

  // Upload directly to Supabase Cloud Storage when signed in
  try {
    const cloudUrl = await uploadFileToSupabaseStorage(optimizedDataUrl, filename);
    if (cloudUrl) return cloudUrl;
  } catch {
    // Fallback to compact embedded JPEG dataUrl
  }

  return optimizedDataUrl;
}

export async function uploadAttachmentFile(
  file: File
): Promise<{ url: string; name: string }> {
  const dataUrl = await readFileAsDataUrl(file);

  try {
    const cloudUrl = await uploadFileToSupabaseStorage(dataUrl, file.name);
    if (cloudUrl) return { url: cloudUrl, name: file.name };
  } catch {
    // Fallback to embedded dataUrl
  }

  return { url: dataUrl, name: file.name };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function resizeImageDataUrl(
  dataUrl: string,
  maxDim: number,
  squareCrop: boolean
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }

      if (squareCrop) {
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        const target = Math.min(maxDim, minSide);
        canvas.width = target;
        canvas.height = target;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, target, target);
      } else {
        const ratio = Math.min(maxDim / img.width, maxDim / img.height, 1);
        canvas.width = Math.round(img.width * ratio);
        canvas.height = Math.round(img.height * ratio);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      }

      resolve(canvas.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
