/** X usernames, as the handle search, creator pages and the API proxy accept them. */
export const X_HANDLE = "[A-Za-z0-9_]{1,15}";

const PUBLIC_PATH = new RegExp(`^/creators(?:/${X_HANDLE})?$`);

/** The only backend GET routes a guest may call: the leaderboard and one creator. */
export const isPublicPath = (path: string) =>
  PUBLIC_PATH.test(path.split("?")[0]);
