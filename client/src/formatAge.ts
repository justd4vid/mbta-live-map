/** Describes how long ago a timestamp was, e.g. "12 sec ago". */
export function formatAge(timestamp: string, now = Date.now()): string {
  // The user's clock may run slightly behind the MBTA's, so never go below zero.
  const seconds = Math.max(0, Math.floor((now - Date.parse(timestamp)) / 1_000));
  if (seconds < 5) return "just now";
  if (seconds < 60) return `${seconds} sec ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)} hr ago`;
}
