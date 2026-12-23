type Entry = { url: string | null; expires: number };

// One instance per mounted inbox. Never persist provider URLs across accounts.
export class PhotoCache {
  private entries = new Map<string, Entry>();
  private pending = new Map<string, Promise<Entry>>();

  peek(id: string) {
    return this.entries.get(id);
  }

  load(id: string, channel?: string): Promise<Entry> {
    const current = this.peek(id);
    if (current && current.expires > Date.now()) {
      this.entries.delete(id);
      this.entries.set(id, current);
      return Promise.resolve(current);
    }
    const request = this.pending.get(id);
    if (request) return request;
    const next = this.fetchPhoto(id, current, channel)
      .then(entry => {
        this.entries.delete(id);
        this.entries.set(id, entry);
        if (this.entries.size > 200) this.entries.delete(this.entries.keys().next().value!);
        return entry;
      })
      .finally(() => this.pending.delete(id));
    this.pending.set(id, next);
    return next;
  }

  private async fetchPhoto(id: string, previous?: Entry, channel?: string): Promise<Entry> {
    try {
      const res = await fetch("/api/contacts/" + encodeURIComponent(id) + "/photo", {
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 401 || res.status === 403 || res.status === 404)
        return { url: null, expires: Date.now() + 60000 };
      if (!res.ok) throw new Error();
      const { url } = await res.json();
      return { url: url || null, expires: Date.now() + (url || channel === "whatsapp" ? 600000 : 60000) };
    } catch {
      return { url: previous?.url ?? null, expires: Date.now() + 30000 };
    }
  }
}
