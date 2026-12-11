type SortableNetwork = {
  id: string; slug: string; name: string; status: string;
  activitySummary?: { unreadCount: number };
};

/** Locked networks stay last; Bayer is pinned within accessible networks. */
export function compareOperatorNetworks(a: SortableNetwork, b: SortableNetwork): number {
  return Number(a.status === "suspended") - Number(b.status === "suspended")
    || Number(b.slug.toLowerCase() === "bayer04leverkusen") - Number(a.slug.toLowerCase() === "bayer04leverkusen")
    || (b.activitySummary?.unreadCount ?? 0) - (a.activitySummary?.unreadCount ?? 0)
    || a.name.localeCompare(b.name, "de") || a.id.localeCompare(b.id);
}
