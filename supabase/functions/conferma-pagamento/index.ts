// =========================================================
//  PADANIA TUNING · Edge Function "conferma-pagamento"
//  Eventi a pagamento con bonifico (es. beneficenza).
//  Chiamata dall'area admin quando premete "Bonifico ricevuto":
//   1. segna l'iscrizione come Pagata e la mette tra i Selezionati
//   2. manda all'iscritto la mail "Iscrizione confermata" con il QR d'ingresso (uno per auto)
//   3. segna mail_selezione con data e ora (così admin, app e conferma.html vedono che è partita)
//  Se l'iscrizione è già pagata, rimanda solo la mail (pulsante "Rimanda conferma").
//
//  Si pubblica con "Verify JWT" ACCESO: la può usare solo lo staff loggato.
//  Segreti: gli stessi delle altre funzioni (RESEND_API_KEY, MAIL_FROM, MAIL_REPLY_TO).
//  Dati dell'evento e IBAN: tabella config, chiave 'evento_beneficenza'.
// =========================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const out = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

const SITO_URL = 'https://alessandroradulescu03-pixel.github.io/PadaniaTuning/';
const LOGO_URL = SITO_URL + 'assets/img/logo.jpg';
const INSTAGRAM_URL = 'https://www.instagram.com/padaniatuning/';
const QR_API = 'https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=12&data=';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const euro = (n: unknown) => '€ ' + Number(n || 0).toFixed(2).replace('.', ',');

type Pilota = { nome?: string; cognome?: string; telefono?: string; iscritto?: boolean };
type Veicolo = { marca?: string; modello?: string; targa?: string; pilota?: Pilota };
type Iscrizione = {
  id: string; evento: string; nome: string; cognome: string; email: string; instagram: string;
  veicoli: Veicolo[]; codice: string | null; pagamento: string; importo: number | null; causale: string; pagato_at: string | null;
};
type Evento = {
  nome: string; luogo: string; indirizzo: string; data: string; orarioRaduno: string; orarioSerata: string;
  vantaggi: string[]; ente: string;
};

const guidaAltro = (v: Veicolo) => !!(v.pilota && v.pilota.iscritto === false);
const nomePilota = (v: Veicolo, r: Iscrizione) => {
  const p = v.pilota && (v.pilota.nome || v.pilota.cognome) ? v.pilota : r;
  return `${p.nome || ''} ${p.cognome || ''}`.trim();
};

function mailPagato(r: Iscrizione, E: Evento) {
  const m = E.data.match(/(\d{1,2})\s+(\S+)\s+(\d{4})/);
  const gg = m ? ('0' + m[1]).slice(-2) : '', mese = m ? m[2].slice(0, 3).toUpperCase() : '', anno = m ? m[3] : '';
  const giorno = E.data.split(' ')[0] || '';
  const T = '#111114', S = '#45454d', M = '#7c7c86', L = '#dedee4';
  const F = "font-family:'Barlow Condensed','Arial Narrow',Arial,sans-serif;";
  const p = 'margin:0 0 14px;font-size:15px;line-height:1.6;color:' + S;
  const h = 'margin:0 0 12px;' + F + 'font-size:22px;font-style:italic;font-weight:900;color:' + T + ';text-transform:uppercase';
  const td = 'padding:11px 0;border-bottom:1px solid ' + L + ';';
  const box = 'border:1px solid ' + L + ';border-radius:14px;';
  const b = (t: string) => `<b class="dm-t" style="color:${T}">${t}</b>`;

  const v = r.veicoli?.length ? r.veicoli : [{} as Veicolo];
  const qr = r.codice ? v.map((x, i) => ({ code: `${r.codice}-${i + 1}`, car: x })) : [];
  const multi = qr.length > 1;
  const altri = v.filter(guidaAltro).length;

  const boxQr = !qr.length ? '' :
    '<tr><td style="padding:14px 20px 4px">' +
      `<h2 class="dm-t" style="${h}">${multi ? "I tuoi QR d'ingresso" : "Il tuo QR d'ingresso"}</h2>` +
      `<p class="dm-s" style="${p}">Mostralo allo staff all'ingresso${multi ? ': un QR per ogni auto, ognuna entra con il suo.' + (altri ? ' Inoltra questa mail a chi guida le altre auto.' : '') : '.'}</p>` +
      qr.map(q =>
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="dm-l" style="${box}margin:0 0 12px"><tr><td align="center" style="padding:16px">` +
          `<img src="${QR_API}${encodeURIComponent(q.code)}" width="200" height="200" alt="QR ${esc(q.code)}" style="display:inline-block;border-radius:12px;border:1px solid ${L};background:#ffffff">` +
          `<div class="dm-t" style="${F}font-size:20px;font-weight:800;color:${T};margin-top:10px">${esc(`${q.car.marca || ''} ${q.car.modello || ''}`.trim() || 'Auto')}</div>` +
          `<div class="dm-m" style="font-size:13px;color:${M}">${esc(String(q.car.targa || '').toUpperCase())}${guidaAltro(q.car) ? ' &middot; guida ' + esc(nomePilota(q.car, r)) : ''} &middot; ${esc(q.code)}</div>` +
        '</td></tr></table>').join('') +
    '</td></tr>';

  const html =
  '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<style>@media (prefers-color-scheme: dark){.dm-bg{background:#121214 !important}.dm-t,.dm-t b{color:#f2f2f4 !important}.dm-s{color:#c9c9d0 !important}.dm-m{color:#9a9aa3 !important}.dm-l{border-color:#2c2c31 !important}.dm-btn{background:#f2f2f4 !important;color:#111114 !important}}</style></head>' +
  '<body class="dm-bg" style="margin:0;padding:0;background:#ffffff">' +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="dm-bg" style="background:#ffffff;font-family:Arial,Helvetica,sans-serif">' +
  '<tr><td align="center" style="padding:10px 6px">' +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">' +

    '<tr><td style="padding:18px 20px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr>' +
      `<td><img src="${LOGO_URL}" width="42" height="42" alt="Padania Tuning" style="display:block;border-radius:50%"></td>` +
      `<td class="dm-t" style="padding-left:12px;${F}font-size:20px;font-style:italic;font-weight:900;color:${T};text-transform:uppercase">Padania Tuning</td>` +
    '</tr></table></td></tr>' +

    '<tr><td style="padding:24px 20px 4px">' +
      `<div class="dm-s" style="font-size:13px;font-weight:bold;color:#1f8a4c">&#10003; Pagamento ricevuto &middot; iscrizione confermata</div>` +
      `<h1 class="dm-t" style="margin:10px 0 0;${F}font-size:40px;line-height:1;font-style:italic;font-weight:900;color:${T};text-transform:uppercase">Ciao ${esc(r.nome)},<br>sei dentro!</h1>` +
      `<p class="dm-s" style="${p};margin-top:14px">Abbiamo ricevuto il tuo bonifico di ${b(euro(r.importo))}: la tua iscrizione a ${b(esc(E.nome))} è ${b('confermata')}. &#127881;</p>` +
      `<p class="dm-s" style="${p}">&#128155; Tutto il ricavato va in beneficenza${E.ente ? ' a ' + b(esc(E.ente)) : ''}. Grazie di cuore per il tuo contributo!</p>` +
    '</td></tr>' +

    (E.data || E.luogo ?
    '<tr><td style="padding:6px 20px">' +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="dm-l" style="${box}"><tr>` +
        (gg ? '<td width="84" valign="middle" style="padding:14px 0 14px 14px">' +
          `<table role="presentation" cellpadding="0" cellspacing="0" width="70" class="dm-l" style="border:2px solid ${T};border-radius:10px"><tr><td align="center" class="dm-t" style="padding:8px 0;${F}color:${T};line-height:1">` +
            `<div style="font-size:32px;font-weight:900">${gg}</div><div style="font-size:14px;font-weight:bold">${esc(mese)}</div>` +
            `<div class="dm-m" style="font-size:12px;color:${M};margin-top:2px">${anno}</div>` +
          '</td></tr></table></td>' : '') +
        '<td valign="middle" style="padding:14px">' +
          `<div class="dm-t" style="${F}font-size:22px;font-weight:800;color:${T}">${esc(E.luogo)}</div>` +
          (E.indirizzo ? `<div class="dm-m" style="font-size:13px;color:${M};margin-top:2px">${esc(E.indirizzo)}</div>` : '') +
          `<div class="dm-t" style="font-size:14px;color:${T};font-weight:bold;margin-top:6px">${esc(giorno)}${E.orarioRaduno ? ' &middot; raduno ' + esc(E.orarioRaduno) : ''}${E.orarioSerata ? '<br>serata ' + esc(E.orarioSerata) : ''}</div>` +
        '</td></tr></table></td></tr>' : '') +

    boxQr +

    '<tr><td style="padding:14px 20px 4px">' +
      `<h2 class="dm-t" style="${h}">Riepilogo</h2>` +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' +
        `<tr><td class="dm-m dm-l" style="${td}font-size:14px;color:${M};width:90px">Pilota</td><td class="dm-t dm-l" style="${td}font-size:15px;color:${T}"><b>${esc(r.nome)} ${esc(r.cognome)}</b></td></tr>` +
        `<tr><td class="dm-m dm-l" style="${td}font-size:14px;color:${M}">Pagato</td><td class="dm-t dm-l" style="${td}font-size:15px;color:${T}"><b>${euro(r.importo)}</b> &middot; bonifico</td></tr>` +
        (r.veicoli || []).map((x, i) =>
          `<tr><td class="dm-m dm-l" style="${td}font-size:14px;color:${M}">Veicolo ${i + 1}</td>` +
          `<td class="dm-t dm-l" style="${td}font-size:15px;color:${T}"><b>${esc(`${x.marca || ''} ${x.modello || ''}`.trim())}</b> &middot; ${esc(x.targa)}</td></tr>`).join('') +
      '</table></td></tr>' +

    '<tr><td style="padding:20px 20px 6px">' +
      `<p class="dm-s" style="${p}">All'ingresso mostra il QR allo staff: ti controlliamo in lista e ti indichiamo dove posizionare l'auto. Ci vediamo al raduno! &#127937;</p>` +
      `<p class="dm-t" style="${p};color:${T}">Team Padania Tuning &#128155;</p>` +
    '</td></tr>' +
    '<tr><td style="padding:8px 20px 22px">' +
      `<a href="${INSTAGRAM_URL}" class="dm-btn" style="display:block;text-align:center;background:${T};color:#ffffff;text-decoration:none;${F}font-size:19px;font-weight:900;font-style:italic;padding:14px;border-radius:12px">Seguici su Instagram</a>` +
    '</td></tr>' +
    `<tr><td class="dm-m" style="padding:6px 20px 20px;font-size:11px;line-height:1.6;color:${M};text-align:center">` +
      "Conferma di iscrizione e di avvenuto pagamento tramite bonifico. Il QR d'ingresso è personale: non condividerlo." +
    '</td></tr>' +
  '</table></td></tr></table></body></html>';

  const text = `Ciao ${r.nome}, abbiamo ricevuto il tuo bonifico di ${euro(r.importo)}: la tua iscrizione a ${E.nome} è confermata.\n` +
    `Ti aspettiamo ${E.data}${E.indirizzo ? ' in ' + E.indirizzo : ''}${E.orarioRaduno ? ', ' + E.orarioRaduno : ''}.\n\n` +
    (qr.length ? "Codici d'ingresso: " + qr.map(q => q.code + (q.car.targa ? ' (' + String(q.car.targa).toUpperCase() + ')' : '')).join(', ') + '\n\n' : '') +
    `Tutto il ricavato va in beneficenza. Grazie!\nTeam Padania Tuning\n${INSTAGRAM_URL}`;

  return { subject: `✅ Iscrizione confermata — ${E.nome}${E.data ? ' · ' + E.data : ''}`, html, text };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return out({ ok: false, error: 'Usa POST' }, 405);

  // client con i permessi dello staff loggato (RLS valida)
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }
  });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return out({ ok: false, error: 'Non autorizzato: rifai il login' }, 401);

  let body: { ids?: string[] };
  try { body = await req.json(); } catch { return out({ ok: false, error: 'Richiesta non valida' }, 400); }
  const ids = (body.ids || []).filter(id => /^[0-9a-f-]{36}$/i.test(String(id))).slice(0, 50);
  if (!ids.length) return out({ ok: false, error: 'Nessuna iscrizione' }, 400);

  const key = Deno.env.get('RESEND_API_KEY') || Deno.env.get('RESEND_API_KEY_app_cassa');
  if (!key) return out({ ok: false, error: 'Manca RESEND_API_KEY nei segreti di Supabase' }, 500);
  const from = Deno.env.get('MAIL_FROM') || 'Padania Tuning <onboarding@resend.dev>';
  const reply_to = Deno.env.get('MAIL_REPLY_TO') || undefined;

  const { data: cfg } = await sb.from('config').select('value').eq('key', 'evento_beneficenza').maybeSingle();
  const C = (cfg?.value || {}) as Partial<Evento>;

  const { data: rows, error } = await sb.from('iscrizioni')
    .select('id, evento, nome, cognome, email, instagram, veicoli, codice, pagamento, importo, causale, pagato_at').in('id', ids);
  if (error) return out({ ok: false, error: error.message }, 500);

  const results: { id: string; ok: boolean; pagato_at?: string; mail_at?: string; error?: string }[] = [];
  for (const r of (rows || []) as Iscrizione[]) {
    if (!r.pagamento) { results.push({ id: r.id, ok: false, error: 'Evento senza pagamento online' }); continue; }

    // 1. pagato + selezionato (la data del primo pagamento non si sovrascrive)
    const pagato_at = r.pagato_at || new Date().toISOString();
    const upd = await sb.from('iscrizioni').update({ pagamento: 'Pagato', pagato_at, stato: 'Selezionato' }).eq('id', r.id);
    if (upd.error) { results.push({ id: r.id, ok: false, error: upd.error.message }); continue; }
    r.pagato_at = pagato_at;

    // 2. mail di conferma con il QR
    const email = String(r.email || '').trim();
    let err = '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) err = 'Mail non valida';
    else {
      const E: Evento = {
        nome: C.nome || String(r.evento || '').split(' — ')[0] || 'Padania Tuning',
        luogo: C.luogo || '', indirizzo: C.indirizzo || '', data: C.data || '',
        orarioRaduno: C.orarioRaduno || '', orarioSerata: C.orarioSerata || '', vantaggi: C.vantaggi || [], ente: C.ente || ''
      };
      const m = mailPagato(r, E);
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [email], reply_to, subject: m.subject, html: m.html, text: m.text })
      });
      if (!res.ok) { const j = await res.json().catch(() => ({})); err = String(j?.message || res.statusText).slice(0, 160); }
    }

    // 3. segno l'invio (stessa colonna della mail di selezione: admin, app e sito la leggono già)
    const at = new Date().toISOString();
    await sb.from('iscrizioni').update(err ? { mail_selezione_err: err } : { mail_selezione: at, mail_selezione_err: null }).eq('id', r.id);
    results.push({ id: r.id, ok: !err, pagato_at, mail_at: err ? undefined : at, error: err || undefined });
    if (rows!.length > 1) await wait(550);   // Resend: massimo 2 richieste al secondo
  }
  for (const id of ids) if (!results.some(r => r.id === id)) results.push({ id, ok: false, error: 'Iscrizione non trovata' });
  return out({ ok: true, results });
});
