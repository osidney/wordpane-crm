export function applicationKey(publicKey: string) {
  return Uint8Array.from(
    atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")),
    (c) => c.charCodeAt(0),
  );
}

type DeviceSubscription = Pick<PushSubscription, "expirationTime" | "options">;

export function matchesDevice(
  subscription: DeviceSubscription,
  publicKey: string,
) {
  if (
    subscription.expirationTime != null &&
    subscription.expirationTime <= Date.now()
  )
    return false;
  const stored = subscription.options.applicationServerKey;
  if (!stored) return false;
  const current = new Uint8Array(stored);
  const key = applicationKey(publicKey);
  return key.length === current.length && key.every((v, i) => v === current[i]);
}

export function deviceStatus(
  enabled: boolean,
  permission: NotificationPermission,
  sub: DeviceSubscription | null,
  publicKey: string,
) {
  if (permission === "denied") return "blocked";
  if (sub && !matchesDevice(sub, publicKey)) return "repair";
  if (!enabled) return "off";
  return permission === "granted" && sub ? "on" : "repair";
}
