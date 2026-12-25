/** Browser-safe: URL for a media-relative path such as "originals/<sha>.jpg". */
export function mediaUrl(relative: string): string {
  return `/api/media/${relative}`;
}

/**
 * A garment image for display: stray marks (watermark specks) removed and cropped to the garment
 * by the media route. The file itself is never changed. Not for reference or outfit photos.
 */
export function garmentUrl(relative: string): string {
  return `${mediaUrl(relative)}?trim=1`;
}
