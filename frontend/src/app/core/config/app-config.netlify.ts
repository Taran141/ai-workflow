// Used by `ng build --configuration netlify` in place of app-config.ts.
// /api still goes through this origin (netlify.toml forwards it), so the refresh cookie stays first-party.
// Netlify cannot forward websockets, so the socket connects to the backend directly.
export const appConfig = {
  apiBaseUrl: "/api",
  socketUrl: "https://ai-workflow.ethiodeploy.app"
};
