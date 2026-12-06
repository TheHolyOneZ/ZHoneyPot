export type Scope = "unspecified" | "loopback" | "private" | "public";

export function splitAddr(addr: string): { host: string; port: number } {
  if (addr.startsWith("[")) {
    const end = addr.indexOf("]");
    return { host: addr.slice(1, end), port: Number(addr.slice(end + 2)) || 0 };
  }
  const i = addr.lastIndexOf(":");
  return { host: addr.slice(0, i), port: Number(addr.slice(i + 1)) || 0 };
}

function v4Scope(h: string): Scope {
  const p = h.split(".").map(Number);
  if (p.length !== 4 || p.some(Number.isNaN)) return "public";
  if (p.every((n) => n === 0)) return "unspecified";
  if (p[0] === 127) return "loopback";
  if (p[0] === 10) return "private";
  if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return "private";
  if (p[0] === 192 && p[1] === 168) return "private";
  if (p[0] === 169 && p[1] === 254) return "private";
  if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return "private";
  return "public";
}

export function scopeOf(addr: string): Scope {
  const { host } = splitAddr(addr);
  if (!host.includes(":")) return v4Scope(host);

  const words = host.split(":").map((w) => parseInt(w || "0", 16));
  if (words.every((w) => w === 0)) return "unspecified";
  if (words.slice(0, 7).every((w) => w === 0) && words[7] === 1) return "loopback";
  if (words.slice(0, 5).every((w) => w === 0) && words[5] === 0xffff) {
    const v4 = `${words[6] >> 8}.${words[6] & 255}.${words[7] >> 8}.${words[7] & 255}`;
    return v4Scope(v4);
  }
  if ((words[0] & 0xfe00) === 0xfc00) return "private";
  if ((words[0] & 0xffc0) === 0xfe80) return "private";
  return "public";
}

export function compactV6(addr: string): string {
  const { host, port } = splitAddr(addr);
  if (!host.includes(":")) return addr;
  const words = host.split(":").map((w) => parseInt(w || "0", 16));
  if (words.slice(0, 5).every((w) => w === 0) && words[5] === 0xffff) {
    return `${words[6] >> 8}.${words[6] & 255}.${words[7] >> 8}.${words[7] & 255}:${port}`;
  }
  let best = { start: -1, len: 0 };
  for (let i = 0; i < words.length; ) {
    if (words[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < words.length && words[j] === 0) j++;
    if (j - i > best.len) best = { start: i, len: j - i };
    i = j;
  }
  const hex = words.map((w) => w.toString(16));
  const text =
    best.len > 1
      ? `${hex.slice(0, best.start).join(":")}::${hex.slice(best.start + best.len).join(":")}`
      : hex.join(":");
  return `[${text}]:${port}`;
}

const PORTS: Record<number, string> = {
  22: "SSH",
  53: "DNS",
  80: "HTTP",
  443: "HTTPS",
  3306: "MySQL",
  5432: "Postgres",
  6379: "Redis",
  8080: "HTTP alt",
  27017: "MongoDB",
};

export function portName(addr: string): string | null {
  return PORTS[splitAddr(addr).port] ?? null;
}
