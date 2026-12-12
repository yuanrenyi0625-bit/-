import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {dirname} from 'node:path';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../public/yixu-offline.html', import.meta.url), 'utf8');
function section(from, to) {
  const i = html.indexOf(from), j = html.indexOf(to, i);
  assert(i >= 0 && j > i, from);
  return html.slice(i, j);
}
const {seedItems, styles, buildCandidates, sampleLooks} = runInNewContext(
  section('const categories =', 'const seedProfile =') +
  'const presetStyleIds=new Set(styles.map(x=>x.id));function styleById(id){return styles.find(s=>s.id===id)}' +
  section('function styleKeywords(', 'const icons =') +
  '({seedItems,styles,buildCandidates,sampleLooks})', {assets:{}}
);
const byId = new Map(seedItems.map(x => [x.id, x]));
const blueShirts = seedItems.filter(x => /\u886c\u886b/.test(x.name) && /\u6d45\u84dd/.test(x.name + x.color));
const blueIds = new Set(blueShirts.map(x => x.id));
const rows = [];
for (const styleId of ['street', 'retro']) for (const occasion of ['\u65e5\u5e38\u4e0a\u8bfe', '\u5468\u672b\u51fa\u6e38']) for (const feels of [5, 12, 17, 22, 26, 30]) {
  const weather = {feels, temp:feels, min:feels-4, rain:10};
  const candidates = buildCandidates(seedItems, styleId, occasion, weather, 'female', 22);
  const looks = sampleLooks(candidates, seedItems, weather, styles.find(x => x.id === styleId).name, occasion).map((look, index) => ({
    rank:index+1, ids:look.ids, names:look.ids.map(id => byId.get(id)?.name || id), hasBlueShirt:look.ids.some(id => blueIds.has(id))
  }));
  rows.push({style:styleId, occasion, feels, candidateCount:candidates.length, looks});
}
function summarize(rows) {
  const looks = rows.flatMap(x => x.looks);
  const firsts = rows.map(x => x.looks[0]).filter(Boolean);
  const firstCounts = {};
  for (const look of firsts) {const key = [...look.ids].sort().join('|'); firstCounts[key] = (firstCounts[key] || 0) + 1;}
  return {scenarios:rows.length, looks:looks.length, blueShirtLooks:looks.filter(x => x.hasBlueShirt).length,
    blueShirtLookRate:looks.length ? looks.filter(x => x.hasBlueShirt).length/looks.length : null,
    scenariosWithBlueShirt:rows.filter(x => x.looks.some(y => y.hasBlueShirt)).length,
    uniqueFirstLooks:Object.keys(firstCounts).length, firstLookCounts:firstCounts};
}
const result = {definitions:{selection:'sampleLooks top three; female 22; temp=feels, min=feels-4, rain=10', blueShirt:'name contains \u886c\u886b and name or color contains \u6d45\u84dd', firstLook:'unique sorted item-ID set'}, wardrobeCount:seedItems.length, blueShirts:blueShirts.map(x => ({id:x.id,name:x.name,color:x.color})), summary:summarize(rows), byStyle:Object.fromEntries(['street','retro'].map(style => [style,summarize(rows.filter(x => x.style === style))])), rows};
if (process.argv[2]) {mkdirSync(dirname(process.argv[2]), {recursive:true}); writeFileSync(process.argv[2], JSON.stringify(result, null, 2)+'\n');}
console.log(JSON.stringify(result, null, 2));
