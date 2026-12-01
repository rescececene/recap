// Turns the prebuilt data/catalog.json into lookup structures.
export function loadCatalog(json) {
  const videos = (json.videos ?? []).map((x) => ({
    id: x.id, title: x.t, pub: x.p * 1000, dur: x.d, kind: x.k,
    ls: x.ls ? x.ls * 1000 : null, le: x.le ? x.le * 1000 : null,
    slot: x.s, big: !!x.b, views: x.v ?? 0, official: x.c === 0,
  }));
  const comebacks = (json.comebacks ?? []).map((c) => ({
    date: c.date, t: Date.UTC(...c.date.split('-').map((n, i) => (i === 1 ? n - 1 : +n))) - 9 * 3600e3,
    title: c.title, id: c.id,
  }));
  const byId = new Map(videos.map((x) => [x.id, x]));
  const chans = json.chans ?? [];
  const b = json.built;
  const built = typeof b === "string" ? Date.parse(b) : b == null ? NaN : b * 1000;
  return {
    v: json.v,
    built: Number.isFinite(built) ? built : null,
    channelId: json.channelId,
    chans,
    channels: new Set(chans),
    topicIds: new Set(json.topicIds ?? []),
    sprite: json.sprite,
    videos,
    byId,
    lives: videos.filter((x) => x.kind === 'live'),
    comebacks,
    related: new Set(json.rel ?? []),
    relViews: new Map((json.rel ?? []).flatMap((id, i) => (json.relV?.[i] > 0 ? [[id, json.relV[i]]] : []))),
    fanChannels: new Set(json.fanCh ?? []),
    noFeature: new Set(json.nofeat ?? []),
  };
}
