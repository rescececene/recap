import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from '../vendor/fflate.js';
import { kst, zipOf, htmlItems } from './fixtures/make.mjs';

test('kst wall time', () => assert.equal(kst(2026,1,1), Date.UTC(2025,11,31,15)));
test('zip round trip', () => { const z = zipOf({'a/b.txt':'안녕'}); assert.equal(strFromU8(unzipSync(z)['a/b.txt']), '안녕'); });
test('ko html date text', () => assert.match(htmlItems([{kind:'watch',t:kst(2026,11,30,23,42,5),id:'AAAAAAAAAAA',title:'x',ch:'RESCENE',chId:'UCtKtCiaWRz-d3EZn2xd1mdA'}],'ko'), /2026\. 11\. 30\. 오후 11:42:05 KST/));
test('en nnbsp', () => assert.match(htmlItems([{kind:'watch',t:kst(2026,1,1,0,5),id:'AAAAAAAAAAA',title:'x'}],'en',{nnbsp:true}), /Jan 1, 2026, 12:05:00 AM KST/));
