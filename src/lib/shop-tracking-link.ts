/** Links sent to customers, including old orders read back from storage. */
export function publicTrackingUrl(value: unknown, code: string | null) {
  if (
    typeof value !== "string" ||
    value.length > 4096 ||
    !/^https:\/\//i.test(value) ||
    /[\s\\]/.test(value)
  )
    return null;
  try {
    const template = /%(?:1\$)?s/g;
    if (!code && template.test(value)) return null;
    const url = new URL(
      value.replace(template, encodeURIComponent(code ?? "")),
    );
    if (
      url.username ||
      url.password ||
      url.port ||
      !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(url.hostname) ||
      /(?:^|\.)(?:local|internal|localhost|testlocal|lan|onion|home|invalid)$/i.test(
        url.hostname,
      ) ||
      /\/(?:admin|wp-admin|wp-json|wp-login\.php|admin-api)(?:\/|$)/i.test(
        decodeURIComponent(url.pathname),
      )
    )
      return null;
    for (const param of url.searchParams.keys())
      if (
        /token|secret|password|authorization|credential|consumer_key|api[-_]?key|^auth$/i.test(
          param,
        )
      )
        return null;
    return url.href;
  } catch {
    return null;
  }
}
