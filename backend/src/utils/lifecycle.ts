/** Process-wide lifecycle state, used by the readiness check to stop new traffic during shutdown. */
export const lifecycle = {
  shuttingDown: false
};
