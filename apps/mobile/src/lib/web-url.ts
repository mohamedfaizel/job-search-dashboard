/** The website's port on your computer (`pnpm dev` starts it there). */
const WEB_PORT = 3001;

/**
 * Where the website is, for "Open on the web" and invite links.
 *
 * 1. EXPO_PUBLIC_WEB_URL in apps/mobile/.env, when you set one.
 * 2. On a server: the API's address with "api." made "app." (api.example.com → app.example.com).
 * 3. On your computer: the same host as the API, on the website's port.
 */
export function webUrlFrom(apiUrl: string, envUrl: string | undefined): string {
  if (envUrl) return envUrl.replace(/\/+$/, '');
  const url = new URL(apiUrl);
  if (url.hostname.startsWith('api.')) return `${url.protocol}//app.${url.hostname.slice(4)}`;
  return `${url.protocol}//${url.hostname}:${WEB_PORT}`;
}
