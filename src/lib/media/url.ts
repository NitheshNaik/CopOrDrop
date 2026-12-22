/** Browser-safe: URL for a media-relative path such as "originals/<sha>.jpg". */
export function mediaUrl(relative: string): string {
  return `/api/media/${relative}`;
}
