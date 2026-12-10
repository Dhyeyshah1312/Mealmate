/** Only allow in-app redirects (no open redirects to other sites). */
export function safeNextPath(next: string | null): string {
  // Reject '//host' and '/\host' — browsers treat both as protocol-relative URLs.
  return next && /^\/(?![/\\])/.test(next) ? next : '/';
}
