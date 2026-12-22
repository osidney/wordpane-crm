export function changedRelease(
  current: string,
  build: string,
  server: unknown,
) {
  if (
    !server ||
    typeof server !== "object" ||
    !("version" in server) ||
    typeof server.version !== "string" ||
    !/^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(server.version)
  )
    return false;
  if (server.version !== current) return true;
  return (
    !!build &&
    "commit" in server &&
    typeof server.commit === "string" &&
    /^[a-f0-9]{7}$/i.test(server.commit) &&
    server.commit !== build
  );
}
