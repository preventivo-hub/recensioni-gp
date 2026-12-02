// Recensioni Google di Giardino Perfetto: controllo automatico (lo lancia GitHub ogni ora).
// Legge da Google Maps, senza login: voto, totale, quante recensioni per stelle e quelle in evidenza.
// Confronta con la lettura precedente e scrive:
//   recensioni.json     pubblico, per il sito (voto, totale, recensioni in vetrina)
//   dati/stato.json     ultima lettura
//   dati/archivio.json  tutte le recensioni conosciute (id Google -> recensione)
//   dati/eventi.json    novità: recensione nuova, modificata, sparita, voto cambiato, lettura ferma
//   dati/storico.json   una foto al giorno
//   avviso.md           solo se ci sono novità: diventa la segnalazione su GitHub (arriva per email)
// Uso: node controlla.mjs            (lettura da Google)
//      node controlla.mjs importa F  (unisce all'archivio le recensioni lette dal browser, file JSON)

import fs from "node:fs";

const CID = "16232633603448800122";
const PROFILO = `https://www.google.com/maps?cid=${CID}`;
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const H = { "User-Agent": UA, "Accept-Language": "it-IT,it;q=0.9", Cookie: "SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg" };

const leggi = (f, def) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return def; } };
const scrivi = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 1) + "\n");
const adesso = new Date().toISOString();

function cammina(x, f) {
  const pila = [x];
  while (pila.length) {
    const v = pila.pop();
    if (Array.isArray(v)) { if (f(v)) return v; for (const y of v) if (Array.isArray(y)) pila.push(y); }
  }
  return null;
}

export function estrai(d) {
  const vt = cammina(d, a => typeof a[7] === "number" && a[7] >= 1 && a[7] <= 5 && Number.isInteger(a[8]) && Array.isArray(a[3]) && typeof a[3][1] === "string" && /recension/i.test(a[3][1]));
  if (!vt) throw new Error("voto e totale non trovati nella risposta di Google");
  const voto = vt[7], totale = vt[8];
  const ps = cammina(d, a => a.length === 5 && a.every(n => Number.isInteger(n)) && a.reduce((s, n) => s + n, 0) === totale);
  const perStelle = ps ? { 1: ps[0], 2: ps[1], 3: ps[2], 4: ps[3], 5: ps[4] } : null;
  const viste = [], seen = new Set(), pila = [d];
  while (pila.length) {
    const a = pila.pop();
    if (!Array.isArray(a)) continue;
    try {
      if (typeof a[0] === "string" && /^C[hi][A-Za-z0-9_-]{16,}$/.test(a[0]) && Array.isArray(a[1]) && Array.isArray(a[2]) && !seen.has(a[0])) {
        const stelle = a[2][0][0];
        if (Number.isInteger(stelle) && stelle >= 1 && stelle <= 5) {
          seen.add(a[0]);
          viste.push({
            id: a[0], nome: a[1][4][5][0], stelle,
            testo: (a[2][15] && a[2][15][0] && a[2][15][0][0]) || "",
            quando: a[1][6] || "",
            ts: a[1][2] ? new Date(Math.floor(a[1][2] / 1000)).toISOString() : null,
          });
          continue;
        }
      }
    } catch { /* struttura diversa */ }
    for (const y of a) if (Array.isArray(y)) pila.push(y);
  }
  return { voto, totale, perStelle, viste };
}

async function leggiGoogle() {
  const p = await fetch(`https://www.google.com/maps?cid=${CID}&hl=it&gl=it`, { headers: H, redirect: "follow" });
  const html = await p.text();
  const m = html.match(/\/maps\/preview\/place\?[^"]+/);
  if (!m) throw new Error(`pagina Maps senza dati (HTTP ${p.status}, ${html.length} byte)`);
  const r = await fetch("https://www.google.com" + m[0].replace(/&amp;/g, "&").replace(/\\u0026/g, "&"), { headers: H });
  const t = await r.text();
  return estrai(JSON.parse(t.slice(t.indexOf("\n") + 1)));
}

function vetrina(archivio, n = 4) {
  const fissi = leggi("dati/vetrina.json", []);
  const lista = fissi.length
    ? fissi.map(id => archivio[id]).filter(Boolean)
    : Object.values(archivio).filter(r => r.stelle === 5 && (r.testo_sito || (r.testo && r.testo.length >= 60 && !r.tronco)))
        .sort((a, b) => String(b.ts || "").localeCompare(String(a.ts || "")));
  return lista.slice(0, n).map(r => ({ nome: r.nome, stelle: r.stelle, testo: r.testo_sito || r.testo, quando: r.quando, ts: r.ts || null }));
}

function pubblica(stato, archivio) {
  scrivi("recensioni.json", { voto: stato.voto, totale: stato.totale, perStelle: stato.perStelle, aggiornato: stato.aggiornato, profilo: PROFILO, recensioni: vetrina(archivio) });
}

const stelline = n => "★".repeat(n) + "☆".repeat(5 - n);

function scriviAvviso(eventi, stato) {
  const negative = eventi.some(e => (e.tipo === "recensione_nuova" && e.stelle <= 3) || (e.tipo === "recensione_modificata" && e.a <= 3) || e.tipo === "lettura_ferma");
  const righe = [];
  for (const e of eventi) {
    if (e.tipo === "recensione_nuova" && e.testo != null) righe.push(`### ${stelline(e.stelle)} Nuova recensione di ${e.nome}\n\n> ${e.testo.replace(/\n+/g, "\n> ") || "(senza testo)"}\n`);
    else if (e.tipo === "recensione_nuova") righe.push(`### ${stelline(e.stelle)} ${e.messaggio}\n`);
    else if (e.tipo === "recensione_modificata") righe.push(`### ${e.nome} ha cambiato voto: da ${e.da} a ${e.a} stelle\n\n> ${(e.testo || "").replace(/\n+/g, "\n> ")}\n`);
    else if (e.tipo === "recensione_sparita") righe.push(`### ${e.messaggio}\n`);
    else if (e.tipo === "voto_cambiato") righe.push(`### Voto medio cambiato: da ${e.da} a ${e.a}\n`);
    else if (e.tipo === "lettura_ferma") righe.push(`### Il controllo non riesce più a leggere Google\n\n${e.messaggio}\n`);
  }
  const titolo = (negative ? "⚠️ " : "") + (eventi.find(e => e.tipo === "lettura_ferma") ? "Controllo recensioni fermo" :
    eventi.filter(e => e.tipo === "recensione_nuova").map(e => `${e.stelle}★${e.nome ? " " + e.nome : ""}`).join(", ") || eventi.map(e => e.tipo.replace("_", " ")).join(", "));
  const corpo = `${righe.join("\n")}\nOra: **${String(stato?.voto ?? "?").replace(".", ",")} su ${stato?.totale ?? "?"}** recensioni. [Apri il profilo per rispondere](${PROFILO})\n`;
  fs.writeFileSync("avviso.md", corpo);
  fs.writeFileSync("avviso-titolo.txt", `Recensioni Google: ${titolo}`.slice(0, 200));
  fs.writeFileSync("avviso-etichetta.txt", negative ? "negativa" : "novita");
}

async function controlla() {
  const prima = leggi("dati/stato.json", null);
  const archivio = leggi("dati/archivio.json", {});
  const tutti = leggi("dati/eventi.json", []);
  const eventi = [];
  let g;
  try { g = await leggiGoogle(); }
  catch (e) {
    const errori = (prima?.errori || 0) + 1;
    scrivi("dati/stato.json", { ...(prima || {}), errori, ultimo_errore: { quando: adesso, messaggio: String(e.message || e) } });
    console.log("Lettura fallita:", e.message || e);
    if (errori === 3) { const ev = { quando: adesso, tipo: "lettura_ferma", messaggio: "Da 3 controlli di fila Google non risponde come previsto: " + (e.message || e) }; scrivi("dati/eventi.json", [ev, ...tutti]); scriviAvviso([ev], prima); }
    return;
  }

  for (const r of g.viste) {
    const a = archivio[r.id];
    if (!a) {
      archivio[r.id] = { ...r, scoperta: adesso, fonte: "google" };
      // è «nuova» solo se scritta dopo l'ultima lettura (meno 2 ore di margine): le vecchie che Google rimette in evidenza entrano in archivio in silenzio
      const recente = r.ts && prima?.aggiornato && Date.parse(r.ts) > Date.parse(prima.aggiornato) - 2 * 3600e3;
      if (recente) eventi.push({ quando: adesso, tipo: "recensione_nuova", stelle: r.stelle, nome: r.nome, testo: r.testo, id: r.id });
    } else {
      if (a.stelle !== r.stelle) eventi.push({ quando: adesso, tipo: "recensione_modificata", nome: r.nome, da: a.stelle, a: r.stelle, testo: r.testo, id: r.id });
      archivio[r.id] = { ...a, ...r, testo: r.testo || a.testo, testo_sito: a.testo_sito };
    }
  }
  if (prima?.perStelle && g.perStelle) {
    for (const s of [1, 2, 3, 4, 5]) {
      const diff = g.perStelle[s] - prima.perStelle[s];
      const conTesto = eventi.filter(e => e.tipo === "recensione_nuova" && e.stelle === s).length;
      if (diff > conTesto) eventi.push({ quando: adesso, tipo: "recensione_nuova", stelle: s, quante: diff - conTesto, testo: null, messaggio: `${diff - conTesto === 1 ? "Una nuova recensione" : (diff - conTesto) + " nuove recensioni"} da ${s} stelle: Google non la mette in evidenza, il testo si legge sul profilo` });
      if (diff < 0) eventi.push({ quando: adesso, tipo: "recensione_sparita", stelle: s, quante: -diff, messaggio: `${-diff === 1 ? "Una recensione" : -diff + " recensioni"} da ${s} stelle non c'è più (tolta dall'autore o da Google)` });
    }
  }
  if (prima?.voto && Math.abs(prima.voto - g.voto) >= 0.05) eventi.push({ quando: adesso, tipo: "voto_cambiato", da: prima.voto, a: g.voto });

  const stato = { voto: g.voto, totale: g.totale, perStelle: g.perStelle, aggiornato: adesso, errori: 0, profilo: PROFILO };
  scrivi("dati/stato.json", stato);
  scrivi("dati/archivio.json", archivio);
  if (eventi.length) { scrivi("dati/eventi.json", [...eventi, ...tutti].slice(0, 1000)); scriviAvviso(eventi, stato); }
  const storico = leggi("dati/storico.json", {});
  const giorno = adesso.slice(0, 10);
  if (!storico[giorno] || storico[giorno].totale !== g.totale || storico[giorno].voto !== g.voto) { storico[giorno] = { voto: g.voto, totale: g.totale, perStelle: g.perStelle }; scrivi("dati/storico.json", storico); }
  pubblica(stato, archivio);
  console.log(`OK ${g.voto} su ${g.totale}`, JSON.stringify(g.perStelle), `novità: ${eventi.length}`);
}

function importa(file) {
  const lista = leggi(file, []);
  const archivio = leggi("dati/archivio.json", {});
  let nuove = 0;
  for (const r of lista) {
    if (!r.id || !r.stelle) continue;
    const a = archivio[r.id];
    if (!a) nuove++;
    archivio[r.id] = { ...(a || {}), ...r, testo: (r.testo || "").length >= (a?.testo || "").length ? r.testo : a.testo, scoperta: a?.scoperta || adesso, fonte: a?.fonte || "browser" };
  }
  scrivi("dati/archivio.json", archivio);
  const stato = leggi("dati/stato.json", null);
  if (stato?.voto) pubblica(stato, archivio);
  console.log(`importate ${lista.length}, nuove ${nuove}, archivio ${Object.keys(archivio).length}`);
}

if (process.argv[2] === "importa") importa(process.argv[3]);
else if (import.meta.url === `file://${process.argv[1]}`) await controlla();
