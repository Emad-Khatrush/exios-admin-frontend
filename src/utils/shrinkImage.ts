// A photo made light before it is uploaded (owner 2026-11-28: a receipt from a phone failed to
// upload; phone photos are often several megabytes, the API takes 10 MB at most). The longest side
// becomes at most `maxSide` pixels, saved as JPEG. Anything that is not a photo the browser can
// draw (a PDF, a HEIC on some browsers), or that would not get smaller, is sent as it is.
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const loadImage = (file: File) => new Promise<HTMLImageElement>((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
  image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not an image the browser can read')); };
  image.src = url;
});

export async function shrinkImage(file: File, maxSide = 2000, quality = 0.82): Promise<File> {
  if (!/^image\/(jpeg|png|webp|bmp)$/i.test(file.type) || file.size < 300 * 1024) return file;
  try {
    const image = await loadImage(file);
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return file;
    // JPEG has no transparency: a white page under a PNG screenshot
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[a-z0-9]+$/i, '') + '.jpg', { type: 'image/jpeg', lastModified: file.lastModified });
  } catch {
    return file;
  }
}

// Why an upload failed, in words the person can act on
export function uploadErrorText(error: any): string {
  const data = error?.response?.data;
  if (data?.message === 'File too large') return 'الملف أكبر من 10 ميجابايت. صغّره أو صوّره من جديد ثم أرفقه.';
  if (data?.message) return data.message;
  if (error?.response?.status) return `رفض الخادم الرفع (رمز ${error.response.status}).`;
  // No answer at all: the connection was cut while sending (a large file, or the network)
  return `انقطع الاتصال أثناء رفع الملف${error?.message ? ` (${error.message})` : ''}. تحقق من الإنترنت وحاول مرة أخرى.`;
}
