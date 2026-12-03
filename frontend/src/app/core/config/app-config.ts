// The API is reached through the same origin as the app: nginx proxies /api and /socket.io in Docker,
// and proxy.conf.json does the same for `ng serve`. An empty socketUrl means "this origin".
export const appConfig = {
  apiBaseUrl: "/api",
  socketUrl: ""
};
