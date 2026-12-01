import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadCatalog } from '../src/catalog.js';
import { isRescene, canFeature, isResceneMusic, membersIn, isFancam, isResceneQuery } from '../src/classify.js';

const cat = loadCatalog(JSON.parse(readFileSync(new URL('./fixtures/catalog.mini.json', import.meta.url), 'utf8')));

test('loadCatalog structures', () => {
  assert.equal(cat.byId.size, 6);
  assert.ok(cat.related.has('REL00000001') && cat.fanChannels.has('UCfan0000000000000000001') && cat.noFeature.has('NOFEAT00001'));
  assert.ok(cat.channels.has('UCtKtCiaWRz-d3EZn2xd1mdA') && cat.channels.has('UCsecond00000000000000001'));
  assert.ok(cat.topicIds.has('UCtopic0000000000000000001'));
  const mv = cat.byId.get('MVxxxxxxxxx');
  assert.equal(mv.views, 5000000); assert.equal(mv.official, true);
  assert.equal(cat.byId.get('VIDEO000001').official, false);
  assert.equal(cat.comebacks.length, 1);
  assert.deepEqual(mv, { id: 'MVxxxxxxxxx', title: 'Love Attack', pub: 1700000000000, dur: 200, kind: 'mv', ls: null, le: null, slot: 0, big: false, views: 5000000, official: true });
  const live = cat.byId.get('LIVE0000001');
  assert.equal(live.ls, 1720000000000); assert.equal(live.le, 1720003600000); assert.equal(live.big, true);
  assert.equal(cat.byId.get('PREM0000001').ls, 1730000000000); assert.equal(cat.byId.get('PREM0000001').le, null);
  assert.deepEqual(cat.lives.map((x) => x.id), ['LIVE0000001']);
  assert.equal(cat.byId.get('SHORT000001').t, undefined);
  assert.deepEqual(cat.comebacks[0], { date: '2025-03-10', t: Date.UTC(2025, 2, 10) - 9 * 3600e3, title: '컴백', id: 'MVxxxxxxxxx' });
  assert.equal(cat.sprite.cols, 20);
});

test('isRescene', () => {
  assert.ok(isRescene({id:'MVxxxxxxxxx',title:'x',ch:null,chId:null}, cat));
  assert.ok(isRescene({id:'zzzzzzzzzzz',title:'x',ch:'RESCENE',chId:'UCtKtCiaWRz-d3EZn2xd1mdA'}, cat));
  assert.ok(isRescene({id:'zzzzzzzzzzz',title:'Rescene 미나미 직캠',ch:'MBCkpop',chId:'UCx'}, cat));
  assert.ok(!isRescene({id:'zzzzzzzzzzz',title:'미나미 직캠',ch:'MBCkpop',chId:'UCx'}, cat));
  assert.ok(isRescene({id:'REL00000001',title:'귀여운 순간',ch:'누군가',chId:'UCy'}, cat));
  assert.ok(isRescene({id:'zzzzzzzzzzz',title:'오늘의 영상',ch:'팬채널',chId:'UCfan0000000000000000001'}, cat));
  assert.ok(!isRescene({id:'zzzzzzzzzzz',title:'어딜 감히 메이한테 덤벼 #오버워치 #메이',ch:'게임',chId:'UCz'}, cat));
  assert.ok(isRescene({id:'zzzzzzzzzzz',title:'둘이 붙여놓으면 #원이 #미나미',ch:'모음',chId:'UCz'}, cat));
  assert.ok(isRescene({id:'zzzzzzzzzzz',title:'제나 안원잘부 모먼트',ch:'모음',chId:'UCz'}, cat));
});

test('canFeature', () => {
  assert.ok(!canFeature('NOFEAT00001', cat) && canFeature('MVxxxxxxxxx', cat));
});

test('isResceneMusic', () => {
  assert.ok(isResceneMusic({id:'a',title:'t',ch:'x',chId:'UCtopic0000000000000000001',music:true}, cat));
  assert.ok(!isResceneMusic({id:'a',title:'t',ch:'x',chId:'UCtopic0000000000000000001',music:false}, cat));
  assert.ok(isResceneMusic({id:'MVxxxxxxxxx',title:'t',ch:'x',chId:'u',music:true}, cat));
  assert.ok(!isResceneMusic({id:'a',title:'t',ch:'x',chId:'u',music:true}, cat));
});

test('membersIn', () => {
  assert.deepEqual(membersIn('[RESCENE] 미나미의 하루'), ['미나미']);
  assert.deepEqual(membersIn('원이랑 리브 브이로그'), ['원이','리브']);
  assert.deepEqual(membersIn('올리브 오일 메이크업'), []);
  assert.deepEqual(membersIn('RESCENE WONI FanCam'), ['원이']);
  assert.deepEqual(membersIn('Best of May'), []);
});

test('isFancam / isResceneQuery', () => {
  assert.ok(isFancam('4K 직캠') && isFancam('FanCam') && isFancam('Focus') && !isFancam('캠핑 브이로그'));
  assert.ok(isResceneQuery('리센느 직캠') && !isResceneQuery('미나미'));
});

test('loadCatalog relViews (rel + relV parallel arrays)', () => {
  const c = loadCatalog({ rel: ['A0000000001', 'B0000000002', 'C0000000003'], relV: [180, 0, 1991] });
  assert.equal(c.relViews.get('A0000000001'), 180);
  assert.equal(c.relViews.get('C0000000003'), 1991);
  assert.equal(c.relViews.has('B0000000002'), false);
  assert.equal(loadCatalog({}).relViews.size, 0);
  assert.equal(cat.relViews.size, 0);
  assert.equal(cat.built, 1764547200000);
  assert.equal(loadCatalog({}).built, null);
  assert.equal(loadCatalog({ built: '2026-12-01T22:27:04+09:00' }).built, 1796131624000);
  assert.equal(loadCatalog({ built: 'not a date' }).built, null);
  assert.equal(loadCatalog({ built: NaN }).built, null);
});
