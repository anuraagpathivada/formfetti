// Uploaded images become part of the design (an embedded data URL): scaled down in the browser so a design stays light.
// Browser-only (canvas); the result is checked by imageUrl (rich.ts) like any other image source.
import { MAX_IMAGE_DATA } from './rich';

/** A photo or picture file as an embedded image: at most `maxSide` px, JPEG (or PNG when it has transparency), under the size limit. */
export async function imageToDataUrl(file: File, maxSide = 1200): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('Choose a PNG, JPEG, WebP or GIF image.');
  if (file.size > 20 * 1024 * 1024) throw new Error('That image is larger than 20 MB.');
  const bitmap = await createImageBitmap(file);
  const keepAlpha = file.type === 'image/png' || file.type === 'image/webp';
  for (const side of [maxSide, 960, 720, 480]) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.55]) {
      const url = keepAlpha && quality === 0.85 ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality);
      if (url.length <= MAX_IMAGE_DATA) { bitmap.close(); return url; }
    }
  }
  bitmap.close();
  throw new Error('That image is too detailed to embed; use an https address instead.');
}
