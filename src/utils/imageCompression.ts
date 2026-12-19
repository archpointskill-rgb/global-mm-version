export interface CompressedMediaPayload {
  fileName: string;
  mimeType: string;
  dataUrl: string;
  base64: string;
}

/**
 * Compresses an image File into a crisp JPEG Data URL capped under ~380 KB
 * so client photos (Face, Palms, Handwriting, Genius Insights) can be stored
 * cleanly per subcollection document in Firestore and displayed in the CRM.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 960,
  initialQuality = 0.8
): Promise<CompressedMediaPayload> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unsupported image format for ${file.name}`));
    image.src = rawDataUrl;
  });

  const dimensionSteps = [maxDimension, 720, 540, 400];
  let bestDataUrl = rawDataUrl;

  for (const dimCap of dimensionSteps) {
    const scale = Math.min(1, dimCap / Math.max(img.width || 1, img.height || 1));
    const targetWidth = Math.max(1, Math.round(img.width * scale));
    const targetHeight = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const commaIdx = rawDataUrl.indexOf(',');
      return {
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        dataUrl: rawDataUrl,
        base64: commaIdx >= 0 ? rawDataUrl.slice(commaIdx + 1) : rawDataUrl,
      };
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let quality = dimCap === maxDimension ? initialQuality : 0.72;
    bestDataUrl = canvas.toDataURL('image/jpeg', quality);
    while (bestDataUrl.length > 360000 && quality > 0.32) {
      quality -= 0.12;
      bestDataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    if (bestDataUrl.length <= 360000) {
      break;
    }
  }

  const commaIdx = bestDataUrl.indexOf(',');
  return {
    fileName: file.name,
    mimeType: 'image/jpeg',
    dataUrl: bestDataUrl,
    base64: commaIdx >= 0 ? bestDataUrl.slice(commaIdx + 1) : bestDataUrl,
  };
}
