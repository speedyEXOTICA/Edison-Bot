// Synthetische Tests: Kettenmodus ON/AUTO/OFF + Bot-Szenarien + Ausrichtung/Hand/Bilder.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decideChainPrompt } from '../src/simulator/engine/chain-mode.js';
import { botChoose, botSideboard } from '../src/simulator/engine/bot.js';

const C = { SOLEMN:41420027, MIRROR:44095762, BOTTOMLESS:29401950, BOOK:14087893,
  MST:5318639, KALUT:85215458, SHURA:58820853, BORA:49003716, JD:57774843,
  CAIUS:9748752, DUST:60082869, DD_CROW:24508238, TRAP_STUN:59616123,
  LIGHT_MIRROR:53341729, PULLING:34717238, HEAVY:19613556, DAD:65192027 };
let id = 0;
const chainPending = (codes, extra={}) => ({ player:0, kind:'select_chain',
  actions:[...codes.map(code=>({id:id++,kind:'chain',code,controller:0,location:8,sequence:0})),
           {id:id++,kind:'pass'}], ...extra });
const baseState = (over={}) => ({ turn:3, turnPlayer:1, phase:4, lp:[8000,8000], chain:[],
  players:[{hand:[],monsters:[],spells:[],grave:[],banished:[],deckCount:30},
           {hand:[],monsters:[],spells:[],grave:[],banished:[],deckCount:30}], cardInfo:{}, ...over });

// ON fragt immer, OFF passt immer, nur-Pass passt in jedem Modus
assert.equal(decideChainPrompt({mode:'on',pending:chainPending([C.BOOK]),state:baseState(),human:0}).action,'ask');
assert.equal(decideChainPrompt({mode:'off',pending:chainPending([C.SOLEMN]),
  state:baseState({chain:[{controller:1,code:C.HEAVY}]}),human:0}).action,'pass');
assert.equal(decideChainPrompt({mode:'on',pending:{player:0,kind:'select_chain',actions:[{id:999,kind:'pass'}]},
  state:baseState(),human:0}).action,'pass');
// AUTO: gegnerischer Effekt in der Kette -> fragt; eigene Kette -> passt
assert.equal(decideChainPrompt({mode:'auto',pending:chainPending([C.SOLEMN]),
  state:baseState({chain:[{controller:1,code:C.HEAVY}]}),human:0}).action,'ask');
assert.equal(decideChainPrompt({mode:'auto',pending:chainPending([C.BOOK]),
  state:baseState({chain:[{controller:0,code:C.MST}]}),human:0}).action,'pass');
// AUTO: Book in gegnerischer Main Phase bei leerer Kette -> nicht fragen; Mirror im Kampf -> fragt
assert.equal(decideChainPrompt({mode:'auto',pending:chainPending([C.BOOK]),state:baseState(),human:0}).action,'pass');
assert.equal(decideChainPrompt({mode:'auto',pending:chainPending([C.MIRROR]),
  state:baseState({phase:16}),human:0}).action,'ask');
// AUTO: Antwort auf Beschwörung einmal pro Kontext (seen)
{
  const seen = new Set();
  const st = baseState(); st.players[1].monsters=[{code:C.JD,position:1,sequence:0,attack:3000}];
  const d1 = decideChainPrompt({mode:'auto',pending:chainPending([C.BOTTOMLESS]),state:st,human:0,seen});
  assert.equal(d1.action,'ask'); seen.add(d1.key);
  const d2 = decideChainPrompt({mode:'auto',pending:chainPending([C.BOTTOMLESS]),state:st,human:0,seen});
  assert.equal(d2.action,'pass');
  // neue Beschwörung (anderes Monster) -> fragt erneut
  st.players[1].monsters.push({code:C.CAIUS,position:1,sequence:1,attack:2400});
  assert.equal(decideChainPrompt({mode:'auto',pending:chainPending([C.BOTTOMLESS]),state:st,human:0,seen}).action,'ask');
}
// AUTO: gegnerische End Phase mit MST -> fragt; eigener Zug bei leerer Kette -> passt
assert.equal(decideChainPrompt({mode:'auto',pending:chainPending([C.MST]),
  state:baseState({phase:512}),human:0}).action,'ask');
assert.equal(decideChainPrompt({mode:'auto',pending:chainPending([C.MIRROR]),
  state:baseState({turnPlayer:0}),human:0}).action,'pass');

// ---- Bot-Szenarien ----
const info = {
  [C.SHURA]:{name:'Blackwing - Shura the Blue Flame',type:33,attack:1800,defense:1200,level:4,attribute:32,race:512},
  [C.BORA]:{name:'Blackwing - Bora the Spear',type:33,attack:1700,defense:800,level:4,attribute:32,race:512},
  [C.JD]:{name:'Judgment Dragon',type:33,attack:3000,defense:2600,level:8,attribute:16,race:8192},
  [C.CAIUS]:{name:'Caius the Shadow Monarch',type:33,attack:2400,defense:1000,level:6,attribute:32,race:8},
  [C.HEAVY]:{name:'Heavy Storm',type:2,desc:'Destroy all Spell and Trap Cards on the field.'},
  [C.SOLEMN]:{name:'Solemn Judgment',type:1048580,desc:'Negate the activation.'},
  [C.DUST]:{name:'Dust Tornado',type:4,desc:'Destroy 1 Spell/Trap.'},
  [C.DD_CROW]:{name:'D.D. Crow',type:33,attack:100,defense:100,level:1,attribute:32,race:512,desc:'Banish 1 card in Graveyard.'},
  [C.TRAP_STUN]:{name:'Trap Stun',type:4,desc:'Negate Trap effects this turn.'},
  [C.LIGHT_MIRROR]:{name:'Light-Imprisoning Mirror',type:4,desc:'Negate LIGHT effects.'},
  [C.PULLING]:{name:'Pulling the Rug',type:4,desc:'Negate a Normal Summon effect.'},
  [C.MIRROR]:{name:'Mirror Force',type:4,desc:'Destroy Attack Position monsters.'},
  111:{name:'Weak Filler',type:17,attack:900,defense:900,level:3,attribute:1,race:1},
};
function botState(over={}) {
  const st = baseState({turnPlayer:1, ...over}); st.cardInfo = info; return st;
}
// D.D. Crow als Antwort auf Lumina-ähnlichen Effekt (JD in der Kette ist kein Ziel: Mezuki-Code fehlt -> Kette JD, Crow soll passen?)
// Wir nutzen einen Friedhofseffekt: lastChain Call of the Haunted (97077563)
{
  const st = botState({chain:[{controller:0,code:97077563}]});
  const p = {player:1,kind:'select_chain',actions:[
    {id:1,kind:'chain',code:C.DD_CROW,controller:1,location:2,sequence:0},{id:2,kind:'pass'}]};
  assert.equal(botChoose(p,st).actionId,1,'D.D. Crow antwortet auf Call');
}
// Trap Stun als Antwort auf gegnerische Mirror Force
{
  const st = botState({chain:[{controller:0,code:C.MIRROR}],phase:16});
  const p = {player:1,kind:'select_chain',actions:[
    {id:1,kind:'chain',code:C.TRAP_STUN,controller:1,location:8,sequence:0},{id:2,kind:'pass'}]};
  assert.equal(botChoose(p,st).actionId,1,'Trap Stun antwortet auf Mirror');
}
// Dust Tornado in gegnerischer End Phase auf gesetzte Karte
{
  const st = botState({turnPlayer:0,phase:512});
  st.players[0].spells=[{code:null,position:8,sequence:0}];
  const p = {player:1,kind:'select_chain',actions:[
    {id:1,kind:'chain',code:C.DUST,controller:1,location:8,sequence:0},{id:2,kind:'pass'}]};
  assert.equal(botChoose(p,st).actionId,1,'Dust in End Phase');
}
// Direkter tödlicher Schaden: Idle muss in die Battle Phase gehen, nicht setzen/ziehen
{
  const st = botState({turnPlayer:1,phase:4,lp:[1500,8000]});
  st.players[1].monsters=[{code:C.SHURA,position:1,sequence:0,attack:1800}];
  st.players[1].hand=[{code:C.DUST}];
  const p = {player:1,kind:'select_idlecmd',actions:[
    {id:1,kind:'spell_set',code:C.DUST,controller:1,location:2,sequence:0},
    {id:2,kind:'to_bp'},{id:3,kind:'to_ep'}]};
  assert.equal(botChoose(p,st).actionId,2,'tödlich: sofort Battle Phase');
}
// Backrow-Disziplin: bei bereits 3 gesetzten Karten keine schwache vierte setzen
{
  const st = botState({turnPlayer:1,phase:256});
  st.players[1].spells=[0,1,2].map(i=>({code:null,position:8,sequence:i}));
  st.players[1].hand=[{code:C.DUST}];
  const p = {player:1,kind:'select_idlecmd',actions:[
    {id:1,kind:'spell_set',code:C.DUST,controller:1,location:2,sequence:0},
    {id:2,kind:'to_ep'}]};
  assert.equal(botChoose(p,st).actionId,2,'keine schwache vierte gesetzte Karte');
}
// Side Deck: gegen Lightsworn kommt Light-Imprisoning Mirror rein, Füllkarte (kein Boss) raus
{
  const deck = {name:'Test',main:[C.JD,111,111,C.SHURA],extra:[],side:[C.LIGHT_MIRROR,C.DUST]};
  const out = botSideboard(deck,'Lightsworn',info);
  assert.ok(out.main.includes(C.LIGHT_MIRROR),'Light Mirror eingewechselt');
  assert.ok(out.main.includes(C.JD),'Boss bleibt');
  assert.equal(out.main.length,4); assert.equal(out.side.length,2);
}
// Ausrichtung + zentrierte Hand + Home-Bilder (Prüfungen am Quelltext)
const simApp = readFileSync(new URL('../src/simulator/app.js',import.meta.url),'utf8');
const simCss = readFileSync(new URL('../src/simulator/style.css',import.meta.url),'utf8');
const simHtml = readFileSync(new URL('../src/simulator/index.html',import.meta.url),'utf8');
assert.ok(simApp.includes('location === LOC.MZONE && (c.position & 12)'),'Verteidigung nur für Monster');
assert.ok(simCss.includes('#myHand{position:absolute;left:50%'),'Hand absolut zentriert');
assert.ok(simApp.includes("calc(50% + ${(i - mid) * spacing}px)"),'symmetrischer Hand-Versatz');
assert.ok(simHtml.includes('id="chainMode"') && simHtml.includes('data-mode="auto"'),'Kettenumschalter');
const homeApp = readFileSync(new URL('../src/app/app.js',import.meta.url),'utf8');
assert.ok(homeApp.includes('presetCoverHtml') && homeApp.includes('thumbHtml'),'Cover/Miniaturen Startseite');
const sprache = readFileSync(new URL('../src/app/sprache.js',import.meta.url),'utf8');
assert.ok(homeApp.includes('S.cardImage(id') && sprache.includes('EDISON_IMAGES[String(id)]'),'Bildschlüssel als String');
console.log('chain-bot.test: ALL PASS');
