'use strict';
// webroom.js — 아티팩트 밖(GitHub Pages 같은 일반 웹)에서 쓰는 실시간 방
// 짭타(jjapTA)의 net.js와 같은 방식: 가입·서버 없이 두 길을 같이 쓴다.
//  ① 서버 경유: 공개 Nostr 릴레이(wss, 443 포트)에 "저장 안 되는 이벤트"로 상태를 흘려보낸다.
//     카톡 안 브라우저·학교 와이파이·통신사 NAT처럼 브라우저끼리 직접 연결이 막혀도 된다.
//  ② 직접 연결(Trystero P2P): 되면 더 빠르게 주고받는다. 같은 사람은 하나로 합친다.
// game.js가 쓰는 claude room과 같은 모양(presence·peers·onPeers·onConnection·connected·join·leave)으로 감싼다.
(() => {
  const APP = 'tdot.game.v1';
  const opt = window.TDOT_NET || {};   // 시험용: { relays: [...], p2p: false }
  const RELAYS = opt.relays || ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.nostr.net', 'wss://nostr.mom', 'wss://relay.snort.social',
    'wss://offchain.pub', 'wss://nostr-pub.wellorder.net', 'wss://relay.nostr.com', 'wss://nostr.oxtr.dev', 'wss://yabu.me', 'wss://relay.ditto.pub'];
  const RELAY_N = Math.min(5, RELAYS.length);
  const GONE_MS = 12000;      // 이만큼 소식이 없으면 나간 걸로
  const HEART_MS = 3000;      // 안 바뀌어도 이만큼마다 한 번 (새로 온 사람이 나를 볼 수 있게)
  const RELAY_GAP = 250;      // 릴레이로는 최대 초당 4번 (공개 릴레이 속도 제한)
  const P2P_GAP = 50;         // 직접 연결은 초당 20번
  const ID_RE = /^[0-9a-f]{16}$/;
  const here = (src) => { const s = document.currentScript && document.currentScript.src; return s ? new URL(src, s).href : src; };
  const VENDOR = { nostr: here('vendor/nostr.js'), trystero: here('vendor/trystero.js') };
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const sha = async (str) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)));
  const load = (src) => new Promise((ok, no) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = no; document.head.append(e); });
  const ME = hex(crypto.getRandomValues(new Uint8Array(8)));   // 이 탭의 아이디 (로비와 방에서 같다)

  // ---------- ① 릴레이: 소켓은 한 벌만 열고 방(주제)마다 구독만 따로 ----------
  let pool = null;
  async function relayPool() {
    if (pool) return pool;
    if (!window.NostrLite) await load(VENDOR.nostr);
    if (!crypto.subtle) throw new Error('no crypto');
    const { schnorr } = window.NostrLite, kp = schnorr.keygen(), sk = kp.secretKey, pub = hex(kp.publicKey);
    const socks = new Map(), topics = new Map(), conn = new Set();
    let on = false, order = RELAYS.slice();
    const live = () => [...socks.values()].filter((r) => r.ws && r.ws.readyState === 1);
    const setOn = () => { const c = live().length > 0; if (c !== on) { on = c; conn.forEach((f) => f(c)); } };
    const req = (r, t) => { try { r.ws.send(JSON.stringify(['REQ', t.sub, { kinds: [t.kind], '#x': [t.tag], since: Math.floor(Date.now() / 1000) - 30 }])); } catch (e) { /* 다음에 */ } };
    const onMsg = (r, raw) => {
      let m; try { m = JSON.parse(raw); } catch (e) { return; }
      if (!Array.isArray(m)) return;
      if (m[0] === 'OK' && m[2] === false && /rate|slow|limit/i.test(String(m[3] || ''))) { r.slowUntil = Date.now() + 8000; return; }
      if (m[0] !== 'EVENT' || !m[2] || m[2].pubkey === pub) return;
      const t = topics.get(m[1]);
      if (!t || m[2].kind !== t.kind) return;
      let c; try { c = JSON.parse(m[2].content); } catch (e) { return; }
      if (c && typeof c === 'object') t.got(c);
    };
    const open = (url) => {
      const r = socks.get(url) || { url, tries: 0 }; socks.set(url, r);
      let ws; try { ws = new WebSocket(url); } catch (e) { retry(r); return; }
      r.ws = ws;
      const kill = setTimeout(() => { if (ws.readyState !== 1) try { ws.close(); } catch (e) { /* 이미 닫힘 */ } }, 7000);
      ws.onopen = () => { clearTimeout(kill); r.tries = 0; for (const t of topics.values()) req(r, t); setOn(); for (const t of topics.values()) t.hello(); };
      ws.onmessage = (e) => onMsg(r, e.data);
      ws.onclose = () => { clearTimeout(kill); if (r.ws === ws) { r.ws = null; setOn(); retry(r); } };
      ws.onerror = () => {};
    };
    // 끊긴 릴레이는 잠시 뒤 다시, 계속 안 되면 다른 릴레이로 바꿔 끼운다
    const retry = (r) => {
      r.tries++;
      if (r.tries >= 3) { socks.delete(r.url); r.dead = true; const next = order.find((u) => !socks.has(u)); if (next) setTimeout(() => open(next), 500); order = order.filter((u) => u !== r.url).concat(r.url); return; }
      setTimeout(() => open(r.url), 1500 * r.tries);
    };
    const send = async (t, content) => {
      const ev = { kind: t.kind, tags: [['x', t.tag]], created_at: Math.floor(Date.now() / 1000), content, pubkey: pub };
      const idb = await sha(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]));
      ev.id = hex(idb); ev.sig = hex(await schnorr.signAsync(idb, sk));
      const msg = JSON.stringify(['EVENT', ev]), now = Date.now();
      for (const r of live()) if (!(r.slowUntil > now)) try { r.ws.send(msg); } catch (e) { /* 다음에 */ }
    };
    pool = {
      live: () => live().length,
      on: () => on,
      onConn(f) { conn.add(f); },
      async add(topic, got, hello) {
        const tag = hex(await sha(topic)).slice(0, 32);
        let h = 2166136261; for (let i = 0; i < tag.length; i++) h = Math.imul(h ^ tag.charCodeAt(i), 16777619);
        const t = { tag, kind: 20000 + (h >>> 0) % 10000, sub: 'td' + tag.slice(0, 10) + Math.random().toString(36).slice(2, 6), got, hello };
        topics.set(t.sub, t);
        for (const r of live()) req(r, t);
        return {
          send: (content) => send(t, content),
          close() { topics.delete(t.sub); for (const r of live()) try { r.ws.send(JSON.stringify(['CLOSE', t.sub])); } catch (e) { /* 괜찮다 */ } },
        };
      },
    };
    order.slice(0, RELAY_N).forEach(open);
    order = order.slice(RELAY_N).concat(order.slice(0, RELAY_N));
    return pool;
  }

  // ---------- ② 직접 연결: Trystero ----------
  async function p2pChan(topic, got, gone) {
    if (opt.p2p === false) return null;
    if (!window.Trystero) await load(VENDOR.trystero);
    const conf = { appId: APP, identity: 'none', maxUsers: 8 };
    conf.relayConfig = opt.relays ? { urls: opt.relays, warnOnRelayFailure: false } : { warnOnRelayFailure: false };
    const tr = window.Trystero.joinRoom(conf, topic);
    const st = tr.makeUserState('p', null, { maxBytes: 8192 });
    const who = new Map();   // Trystero 아이디 → 우리 아이디
    let ready = false;
    st.onChange((v, c) => {
      if (c.self) return;
      if (c.removed || !c.online || !v) { const id = who.get(c.userId); if (id) { who.delete(c.userId); gone(id, 'p2p'); } return; }
      if (v && typeof v === 'object' && ID_RE.test(v.id)) { who.set(c.userId, v.id); got(v, 'p2p'); }
    }, { replay: true });
    tr.onUserLeave((c) => { const id = who.get(c.userId); if (id) { who.delete(c.userId); gone(id, 'p2p'); } });
    tr.onError(() => {});
    tr.ready.then(() => { ready = true; }, () => {});
    return {
      ready: () => ready,
      send: (msg) => st.set(msg),
      close() { try { tr.leave(); } catch (e) { /* 괜찮다 */ } },
    };
  }

  // ---------- 방 하나: 두 길을 합쳐서 claude room 모양으로 ----------
  async function makeRoom(name) {
    const topic = APP + ':' + name;
    const others = new Map();   // 아이디 → { q, p, via: Map(길 → 마지막으로 들은 때) }
    const peersL = new Set(), errL = new Set(), connL = new Set();
    let mine = {}, ver = 1, poke = true, snap = null, open = true;
    const entry = (id, p, self) => Object.freeze({ peer: id, by: null, isMe: !!self, sameTab: !!self, kind: 'viewer', guest: false, presence: p, updatedAt: Date.now() });
    const build = () => {
      const arr = [entry(ME, Object.freeze({ ...mine }), true)];
      for (const [id, o] of others) arr.push(o.e);
      snap = Object.freeze(arr);
    };
    const fire = (joined, updated, left) => { build(); for (const f of peersL) try { f({ peers: snap, joined, updated, left }); } catch (e) { /* 받는 쪽 문제 */ } };
    const got = (c, via) => {
      if (!open || !c || !ID_RE.test(c.id) || c.id === ME) return;
      const q = Number(c.q) || 0;
      let o = others.get(c.id);
      if (c.bye) { if (o) { others.delete(c.id); fire([], [], [o.e]); } return; }
      if (!c.p || typeof c.p !== 'object') return;
      const now = Date.now();
      if (!o) { o = { q: -1, p: null, e: null, via: new Map() }; others.set(c.id, o); }
      o.via.set(via, now);
      if (q <= o.q && o.e) return;
      const isNew = !o.e;
      o.q = q; o.p = Object.freeze(c.p); o.e = entry(c.id, o.p, false);
      fire(isNew ? [o.e] : [], isNew ? [] : [o.e], []);
      if (isNew) poke = true;   // 새 사람 → 내 상태 바로 보여주기
    };
    const gone = (id, via) => {
      const o = others.get(id); if (!o) return;
      o.via.delete(via);
      if (!o.via.size) { others.delete(id); if (o.e) fire([], [], [o.e]); }
    };
    // 두 길 열기
    let rel = null, p2p = null;
    try { const P = await relayPool(); rel = await P.add(topic, (c) => got(c, 'relay'), () => { poke = true; }); P.onConn((x) => { if (open) connL.forEach((f) => f(x || !!(p2p && p2p.ready()))); }); } catch (e) { rel = null; }
    try { p2p = await p2pChan(topic, got, gone); } catch (e) { p2p = null; }
    if (!rel && !p2p) throw Object.assign(new Error('no transport'), { code: 'unavailable' });
    build();
    // 보내기: 상태가 바뀔 때마다 ver가 오르고, 길마다 따로 속도를 맞춰 최신 것만 보낸다
    let relayOut = 0, relayBusy = false, relSent = 0, p2pOut = 0, p2pSent = 0;
    const msg = () => ({ id: ME, q: ver, p: mine });
    const tick = setInterval(() => {
      if (!open) return;
      const now = Date.now();
      if (p2p && p2pSent < ver && now - p2pOut >= P2P_GAP) { p2pOut = now; p2pSent = ver; Promise.resolve().then(() => p2p.send(msg())).catch(() => {}); }
      if (rel && !relayBusy && pool.live() && (((relSent < ver || poke) && now - relayOut >= RELAY_GAP) || now - relayOut >= HEART_MS)) {
        relayOut = now; relayBusy = true; relSent = ver; poke = false;
        rel.send(JSON.stringify(msg())).catch(() => {}).then(() => { relayBusy = false; });
      }
      // 릴레이로만 보이던 사람이 오래 조용하면 나간 걸로
      for (const [id, o] of others) {
        const t = o.via.get('relay');
        if (t && now - t > GONE_MS) gone(id, 'relay');
      }
    }, 25);
    const bye = () => { if (rel) rel.send(JSON.stringify({ id: ME, bye: 1 })).catch(() => {}); };
    addEventListener('pagehide', () => { if (open) bye(); });
    return {
      name,
      presence(patch) {
        const next = { ...mine };
        for (const k in patch) { if (patch[k] === null) delete next[k]; else next[k] = JSON.parse(JSON.stringify(patch[k])); }
        mine = next; ver++; build();
        return Promise.resolve();
      },
      peers() { return snap; },
      onPeers(fn, err) { peersL.add(fn); if (err) errL.add(err); setTimeout(() => fn({ peers: snap, joined: snap, updated: [], left: [] }), 0); return () => { peersL.delete(fn); if (err) errL.delete(err); }; },
      connected() { return !!((rel && pool.on()) || (p2p && p2p.ready())); },
      onConnection(fn) { connL.add(fn); setTimeout(() => fn(this.connected()), 0); return () => connL.delete(fn); },
      emit() { return Promise.reject({ code: 'not_permitted', message: 'not supported' }); },
      on() { return () => {}; },
      leave() {
        if (!open) return Promise.resolve();
        bye(); open = false; clearInterval(tick);
        if (rel) setTimeout(() => rel.close(), 300);
        if (p2p) p2p.close();
        return Promise.resolve();
      },
    };
  }

  window.TdotWebRoom = {
    me: ME,
    async lobby() { const L = await makeRoom('lobby'); L.join = (name) => makeRoom(String(name)); L.kind = 'web'; return L; },
    relays: () => (pool ? pool.live() : 0),
  };
})();
