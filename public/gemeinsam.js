'use strict';
/*
 * Was alle Spielseiten gemeinsam brauchen: der Wechsel am Spieleabend und das Anschauen vom letzten Stich.
 * Muss vor dem Skript des Spiels geladen werden.
 */
const Abend = (() => {
  const SPIELE = ['watten', 'schwimmen', 'stiche', 'schafkopf', 'abend'];
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const liste = (n) => n.join(', ').replace(/, ([^,]+)$/, ' und $1');
  let schirm = null;
  function weg() { if (schirm) { schirm.remove(); schirm = null; } }
  function decke(...inhalt) { if (!schirm) { schirm = el('div'); schirm.id = 'abendwarten'; schirm.setAttribute('role', 'status'); (document.body || document.documentElement).append(schirm); } schirm.replaceChildren(...inhalt); }

  /** Der Tisch zieht um: Platz mitnehmen und die passende Seite laden. Liefert true, wenn sich das Spiel nicht weiter kümmern muss. */
  function weiche(m) {
    if (m.type === 'error' || m.type === 'replaced') weg();
    if (m.type !== 'wechsel' || !SPIELE.includes(m.spiel)) return false;
    try {
      const alt = SPIELE.map((s) => JSON.parse(sessionStorage.getItem(s))).find(Boolean) || {};
      for (const s of SPIELE) sessionStorage.removeItem(s);
      sessionStorage.setItem(m.spiel, JSON.stringify({ ...alt, code: m.code, token: m.token }));
      sessionStorage.setItem('abend-weg', '1');
    } catch { /* privat: dann eben über den Code */ location.replace(`/${m.spiel}?tisch=${m.code}`); return true; }
    location.replace('/' + m.spiel);
    return true;
  }
  try { if (sessionStorage.getItem('abend-weg')) { sessionStorage.removeItem('abend-weg'); decke(el('h2', '', 'Einen Moment …')); setTimeout(weg, 15000); } } catch { /* privat */ }

  /** Solange noch nicht alle umgezogen sind, steht das statt der Lobby da. Liefert true, wenn gewartet wird. */
  function zeig(s) {
    const a = s && s.abend;
    if (!a || !a.wartet) { weg(); return false; }
    const fehlt = s.players.filter((p) => !p.online).map((p) => p.name);
    decke(el('p', '', `Spieleabend, Spiel ${a.nr} von ${a.von}`), el('h2', '', document.querySelector('meta[name="spiel"]')?.content || document.title), el('p', '', fehlt.length ? `Warte auf ${liste(fehlt)} …` : 'Gleich geht es los …'));
    return true;
  }

  /** Schluss eines Spiels: Punkte für den Abend und der Weg zum Zwischenstand statt Revanche und Lobby. */
  function ende(s, box, knopf, send, lock) {
    const a = s.abend, me = s.seat, ul = el('ul', 'abendpunkte');
    s.players.map((p, i) => i).sort((x, y) => a.stand[y] - a.stand[x]).forEach((i) => {
      const li = el('li', i === me ? 'mein' : ''); li.append(el('span', '', i === me ? 'Du' : s.players[i].name), el('em', '', `+${a.punkte[i]}`), el('b', '', a.stand[i])); ul.append(li);
    });
    box.append(el('h3', '', `Spieleabend, Spiel ${a.nr} von ${a.von}`), ul);
    const ja = s.votes.includes(me), fehlt = s.players.filter((p, i) => !p.bot && !p.standin && !s.votes.includes(i)).map((p) => p.name);
    knopf(ja ? `Warte auf ${liste(fehlt)}` : a.nr < a.von ? 'Weiter zum Zwischenstand' : 'Zum Endergebnis', 'primary', () => { lock(); send({ type: 'rematch' }); }).disabled = ja;
    if (s.host && ja) knopf('Nicht länger warten', '', () => { lock(); send({ type: 'toLobby' }); });
  }
  return { weiche, zeig, ende, weg };
})();

/** Knopf und Fenster für den zuletzt abgeräumten Stich. karten: [{ html, name, sieg }] in Spielreihenfolge */
const Letzter = (() => {
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  let knopf = null, karten = null, wer = '';
  function dialog() {
    let d = document.getElementById('dlg-letzter');
    if (!d) { d = el('dialog'); d.id = 'dlg-letzter'; document.body.append(d); d.onclick = () => d.close(); }
    return d;
  }
  function auf() {
    if (!karten) return;
    const d = dialog(), row = el('div', 'letztkarten');
    for (const k of karten) { const x = el('div', k.sieg ? 'sieg' : ''), b = el('div', 'bildchen'); b.innerHTML = k.html; x.append(b, el('span', '', k.name)); row.append(x); }
    d.replaceChildren(el('h2', '', 'Letzter Stich'), row, el('p', '', wer), el('button', 'btn primary', 'Schließen'));
    d.showModal();
  }
  /** Knopf anlegen (einmal) und an- oder abschalten. */
  function zeig(ort, cls, k, text) {
    if (!knopf) {
      knopf = el('button', cls); knopf.id = 'btn-letzter'; knopf.type = 'button'; knopf.setAttribute('aria-label', 'Letzten Stich anschauen'); knopf.title = 'Letzter Stich';
      knopf.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="4" width="10" height="14" rx="2" transform="rotate(10 14 11)"/><path d="M7.500 7.200 4.700 8a1.800 1.800 0 0 0-1.200 2.200l2.600 9a1.800 1.800 0 0 0 2.200 1.200l5-1.400"/></svg>';
      knopf.onclick = auf; ort.prepend(knopf);
    }
    karten = k; wer = text || ''; knopf.hidden = !k;
    if (!k) { const d = document.getElementById('dlg-letzter'); if (d && d.open) d.close(); }
  }
  return { zeig };
})();
