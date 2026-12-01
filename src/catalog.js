// Turns the prebuilt data/catalog.json into lookup structures.
export function loadCatalog(json) {
  const videos = (json.videos ?? []).map((x) => ({ ...x, views: x.v ?? 0, official: x.c === 0 }));
  const byId = new Map(videos.map((x) => [x.id, x]));
  const chans = json.chans ?? [];
  return {
    v: json.v,
    built: json.built,
    channelId: json.channelId,
    chans,
    channels: new Set(chans),
    topicIds: new Set(json.topicIds ?? []),
    sprite: json.sprite,
    videos,
    byId,
    comebacks: json.comebacks ?? [],
    related: new Set(json.rel ?? []),
    fanChannels: new Set(json.fanCh ?? []),
    noFeature: new Set(json.nofeat ?? []),
  };
}
