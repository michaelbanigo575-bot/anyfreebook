/**
 * Makes a big photo smaller before it is sent, so it uploads quickly and costs the people opening it little data.
 * Phone photos are often 3 to 8 MB; at 1600 pixels on the long side they are usually well under 400 KB and look the same
 * on a phone screen. Small pictures are left alone. If anything goes wrong, or the result is not clearly smaller, the
 * original is sent unchanged.
 */
const MAX_SIDE = 1600;
const LEAVE_ALONE_BELOW = 250 * 1024;

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));

export async function shrinkImage(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size <= LEAVE_ALONE_BELOW) return file;
  try {
    // "from-image" turns a phone photo the right way up before it is drawn
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();

    // WebP is the smallest; some older browsers cannot make it and quietly give a PNG, so check what came back
    let blob = await toBlob(canvas, 'image/webp', 0.8);
    if (!blob || blob.type !== 'image/webp') {
      // a JPEG has no see-through parts: put white behind the picture so a transparent PNG does not turn black
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      blob = await toBlob(canvas, 'image/jpeg', 0.82);
    }
    if (!blob || blob.size >= file.size * 0.9) return file;
    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    return new File([blob], `${file.name.replace(/\.[A-Za-z0-9]+$/, '')}.${ext}`, { type: blob.type, lastModified: Date.now() });
  } catch {
    return file;
  }
}
