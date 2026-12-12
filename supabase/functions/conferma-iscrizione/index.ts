// =========================================================
//  PADANIA TUNING · Edge Function "conferma-iscrizione"
//  Chiamata dal form del sito (qi.html) subito dopo il salvataggio:
//   1. manda all'iscritto la mail "Candidatura ricevuta" (stessa grafica di prima, senza QR)
//   2. manda allo staff la notifica della nuova iscrizione
//  Al posto dello script Google: niente più Foglio Google.
//
//  Si pubblica con "Verify JWT" SPENTO (la chiama il sito, senza login).
//  È comunque sicura: legge l'iscrizione dal database con l'id, la manda solo
//  all'email salvata lì, una volta sola e solo nella prima ora dall'iscrizione.
//
//  Segreti (Edge Functions → Secrets), gli stessi delle altre funzioni:
//   RESEND_API_KEY  (obbligatorio)  chiave API di Resend
//   MAIL_FROM       (facoltativo)   es. 'Padania Tuning <info@padaniatuning.it>' (serve il dominio verificato su Resend)
//   MAIL_REPLY_TO   (facoltativo)   dove arrivano le risposte degli iscritti
//   MAIL_STAFF      (facoltativo)   chi riceve la notifica di ogni iscrizione
//  Dati dell'evento (data, luogo, orari, tema natalizio): tabella config, chiave 'evento'
//  Eventi a pagamento (beneficenza): chiave 'evento_beneficenza' (con IBAN, quota, ente).
//  Lì la mail diventa "Iscrizione ricevuta — completa il bonifico": la conferma vera
//  (con il QR) parte dall'admin con la funzione conferma-pagamento quando arrivano i soldi.
// =========================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const out = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const STAFF_DEFAULT = 'alessandro.radulescu03@gmail.com';
const SITO_URL = 'https://alessandroradulescu03-pixel.github.io/PadaniaTuning/';
const LOGO_URL = SITO_URL + 'assets/img/logo.jpg';
const INSTAGRAM_URL = 'https://www.instagram.com/padaniatuning/';

const EVENTO_BASE = {
  nome: 'Padania Tuning',
  luogo: '',
  indirizzo: '',
  data: '',
  orarioRaduno: '',
  orarioSerata: '',
  vantaggi: [] as string[],
  natale: false,
  ente: '',
  bonifico: { intestatario: '', iban: '', banca: '' }
};

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

type Pilota = { nome?: string; cognome?: string; telefono?: string; iscritto?: boolean };
type Veicolo = { marca?: string; modello?: string; targa?: string; pilota?: Pilota; foto_tutte?: string[]; foto?: string };
type Iscrizione = {
  id: string; created_at: string; evento: string; nome: string; cognome: string; telefono: string; email: string;
  instagram: string; veicoli: Veicolo[]; modifiche: string; club: string; conoscenza: string; mail_conferma: string | null;
  pagamento?: string; importo?: number | null; causale?: string;
};

const euro = (n: unknown) => '€ ' + Number(n || 0).toFixed(2).replace('.', ',');
const ibanBello = (s: string) => String(s || '').replace(/\s/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim();

const guidaAltro = (v: Veicolo) => !!(v.pilota && v.pilota.iscritto === false);
const nomePilota = (v: Veicolo, r: Iscrizione) => {
  const p = v.pilota && (v.pilota.nome || v.pilota.cognome) ? v.pilota : r;
  return `${p.nome || ''} ${p.cognome || ''}`.trim();
};

// ---------- MAIL ALL'ISCRITTO (stessa grafica della vecchia mail di Google, senza QR) ----------
function mailConferma(r: Iscrizione, E: typeof EVENTO_BASE) {
  const NATALE = !!E.natale;
  const m = E.data.match(/(\d{1,2})\s+(\S+)\s+(\d{4})/);
  const gg = m ? ('0' + m[1]).slice(-2) : '', mese = m ? m[2].slice(0, 3).toUpperCase() : '', anno = m ? m[3] : '';
  const giorno = E.data.split(' ')[0] || '';
  const T = '#111114', S = '#45454d', M = '#7c7c86', L = '#dedee4';
  const F = "font-family:'Barlow Condensed','Arial Narrow',Arial,sans-serif;";
  const p = 'margin:0 0 14px;font-size:15px;line-height:1.6;color:' + S;
  const h = 'margin:0 0 12px;' + F + 'font-size:22px;font-style:italic;font-weight:900;color:' + T + ';text-transform:uppercase';
  const td = 'padding:11px 0;border-bottom:1px solid ' + L + ';';
  const box = 'border:1px solid ' + L + ';border-radius:14px;';
  const A = NATALE ? '#d4142a' : T;
  const cT = NATALE ? '' : 'dm-t';
  const b = (t: string) => `<b class="dm-t" style="color:${T}">${t}</b>`;

  const auto = (r.veicoli || []).map((v, i) =>
    `<tr><td class="dm-m dm-l" style="${td}font-size:14px;color:${M};width:90px">Veicolo ${i + 1}</td>` +
    `<td class="dm-t dm-l" style="${td}font-size:15px;color:${T}"><b>${esc(`${v.marca || ''} ${v.modello || ''}`.trim())}</b> &middot; ${esc(v.targa)}` +
    (guidaAltro(v) ? `<br><span class="dm-m" style="font-size:13px;color:${M}">Guida ${esc(nomePilota(v, r))}</span>` : '') + '</td></tr>'
  ).join('');

  const PAGA = r.pagamento === 'In attesa';
  const B = E.bonifico || EVENTO_BASE.bonifico;
  const riga = (k: string, v: string, big = false) =>
    `<tr><td class="dm-m dm-l" style="${td}font-size:14px;color:${M};width:110px">${k}</td>` +
    `<td class="dm-t dm-l" style="${td}font-size:${big ? 20 : 15}px;color:${T};${big ? F + 'font-weight:900;' : ''}"><b>${v}</b></td></tr>`;
  const cosaSuccede = PAGA ?
    '<tr><td style="padding:0 20px">' +
      `<h2 class="dm-t" style="${h}">Completa il bonifico</h2>` +
      `<p class="dm-s" style="${p}">Per confermare l'iscrizione fai un bonifico con questi dati. ${b('Usa esattamente questa causale')}: così capiamo subito che il pagamento è tuo.</p>` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="dm-l" style="${box}"><tr><td style="padding:4px 14px">` +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' +
          riga('Importo', euro(r.importo), true) +
          riga('Intestatario', esc(B.intestatario)) +
          riga('IBAN', `<span style="font-family:'Courier New',monospace;letter-spacing:.5px">${esc(ibanBello(B.iban))}</span>`) +
          (B.banca ? riga('Banca', esc(B.banca)) : '') +
          riga('Causale', esc(r.causale || '')) +
        '</table></td></tr></table>' +
      `<p class="dm-s" style="${p};margin-top:14px">${b('&#9203; Non sei ancora iscritto:')} la tua iscrizione è confermata solo quando il bonifico arriva sul nostro conto. Appena lo vediamo ti mandiamo la ${b("mail di conferma con il QR d'ingresso")} (uno per ogni auto).</p>` +
      `<p class="dm-s" style="${p}">Il bonifico ordinario impiega 1-2 giorni lavorativi: se la tua banca lo permette usa il ${b('bonifico istantaneo')}.</p>` +
      `<p class="dm-s" style="${p}">${b('&#128155; Tutto il ricavato va in beneficenza' + (E.ente ? ' a ' + esc(E.ente) : '') + '.')} Grazie di cuore!</p>` +
    '</td></tr>'
  :
    '<tr><td style="padding:0 20px">' +
      `<h2 class="dm-t" style="${h}">Cosa succede ora</h2>` +
      `<p class="dm-s" style="${p}">Questa mail conferma solo che la candidatura è arrivata: ${b('non è ancora una conferma di partecipazione')}. Lo staff valuterà ogni auto candidata e ti scriverà l'esito a questo indirizzo.</p>` +
      `<p class="dm-s" style="${p}">${b('&#9989; Se vieni selezionato:')} ti mandiamo una seconda mail con il ${b("QR d'ingresso")} (uno per ogni auto) e le indicazioni per ingresso e posizionamento.</p>` +
      `<p class="dm-s" style="${p}">${b('&#127937; Se non vieni selezionato:')} puoi comunque venire come visitatore e vivere il raduno con noi.</p>` +
    '</td></tr>';

  const html =
  '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<style>@media (prefers-color-scheme: dark){.dm-bg{background:#121214 !important}.dm-t,.dm-t b{color:#f2f2f4 !important}.dm-s{color:#c9c9d0 !important}.dm-m{color:#9a9aa3 !important}.dm-l{border-color:#2c2c31 !important}.dm-btn{background:#f2f2f4 !important;color:#111114 !important}}</style></head>' +
  '<body class="dm-bg" style="margin:0;padding:0;background:#ffffff">' +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="dm-bg" style="background:#ffffff;font-family:Arial,Helvetica,sans-serif">' +
  '<tr><td align="center" style="padding:10px 6px">' +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">' +

    (NATALE ?
    '<tr><td style="padding:8px 12px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">' +
      `<tr><td align="center" style="background:#0f6b3f;border-radius:12px 12px 0 0;padding:11px 12px;${F}font-size:17px;font-weight:800;font-style:italic;color:#ffffff;text-transform:uppercase;letter-spacing:.5px">&#127876; Christmas Edition${gg ? ' &middot; ' + gg + ' ' + esc(mese) : ''} &#127876;</td></tr>` +
      '<tr><td style="background:#d4142a;height:4px;line-height:4px;font-size:0;border-radius:0 0 4px 4px">&nbsp;</td></tr></table></td></tr>' : '') +

    '<tr><td style="padding:18px 20px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr>' +
      `<td><img src="${LOGO_URL}" width="42" height="42" alt="Padania Tuning" style="display:block;border-radius:50%"></td>` +
      `<td class="dm-t" style="padding-left:12px;${F}font-size:20px;font-style:italic;font-weight:900;color:${T};text-transform:uppercase">Padania Tuning</td>` +
    '</tr></table></td></tr>' +

    '<tr><td style="padding:24px 20px 4px">' +
      (PAGA ? '<div class="dm-s" style="font-size:13px;font-weight:bold;color:#b7791f">&#9203; Iscrizione ricevuta &middot; in attesa del bonifico</div>'
           : '<div class="dm-s" style="font-size:13px;font-weight:bold;color:#1f8a4c">&#10003; Candidatura ricevuta</div>') +
      `<h1 class="dm-t" style="margin:10px 0 0;${F}font-size:40px;line-height:1;font-style:italic;font-weight:900;color:${T};text-transform:uppercase">Ciao ${esc(r.nome)},<br>ci siamo!</h1>` +
      `<p class="dm-s" style="${p};margin-top:14px">Abbiamo ricevuto ${PAGA ? 'la tua iscrizione' : 'la tua candidatura'} per ${b(esc(E.nome))}${NATALE ? ', il nostro raduno di Natale' : ''}. Lo staff ha i dati del tuo profilo e del tuo garage. ${NATALE ? '&#127876;' : '&#127937;'}</p>` +
    '</td></tr>' +

    (E.data || E.luogo ?
    '<tr><td style="padding:6px 20px">' +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="dm-l" style="${box}"><tr>` +
        (gg ? '<td width="84" valign="middle" style="padding:14px 0 14px 14px">' +
          `<table role="presentation" cellpadding="0" cellspacing="0" width="70" class="${NATALE ? '' : 'dm-l'}" style="border:2px solid ${A};border-radius:10px"><tr><td align="center" class="${cT}" style="padding:8px 0;${F}color:${A};line-height:1">` +
            `<div style="font-size:32px;font-weight:900">${gg}</div><div style="font-size:14px;font-weight:bold">${esc(mese)}</div>` +
            `<div class="dm-m" style="font-size:12px;color:${M};margin-top:2px">${anno}</div>` +
          '</td></tr></table></td>' : '') +
        '<td valign="middle" style="padding:14px">' +
          `<div class="dm-t" style="${F}font-size:22px;font-weight:800;color:${T}">${esc(E.luogo)}</div>` +
          (E.indirizzo ? `<div class="dm-m" style="font-size:13px;color:${M};margin-top:2px">${esc(E.indirizzo)}</div>` : '') +
          `<div class="dm-t" style="font-size:14px;color:${T};font-weight:bold;margin-top:6px">${esc(giorno)}${E.orarioRaduno ? ' &middot; raduno ' + esc(E.orarioRaduno) : ''}${E.orarioSerata ? '<br>serata ' + esc(E.orarioSerata) : ''}</div>` +
        '</td></tr></table></td></tr>' : '') +

    (E.vantaggi?.length ?
    `<tr><td class="dm-s" style="padding:12px 20px 4px;font-size:14px;line-height:2;color:${S}">` +
      E.vantaggi.map((v, i) => (['&#128663;', '&#127903;&#65039;', NATALE ? '&#127876;' : '&#127937;'][i] || '&#10003;') + ' ' + esc(v)).join('<br>') +
    '</td></tr>' : '') +

    `<tr><td style="padding:16px 20px"><div class="dm-l" style="border-top:1px solid ${L}"></div></td></tr>` +

    cosaSuccede +

    '<tr><td style="padding:14px 20px 4px">' +
      `<h2 class="dm-t" style="${h}">Riepilogo</h2>` +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' +
        `<tr><td class="dm-m dm-l" style="${td}font-size:14px;color:${M};width:90px">Pilota</td><td class="dm-t dm-l" style="${td}font-size:15px;color:${T}"><b>${esc(r.nome)} ${esc(r.cognome)}</b></td></tr>` +
        (r.instagram ? `<tr><td class="dm-m dm-l" style="${td}font-size:14px;color:${M}">Instagram</td><td class="dm-t dm-l" style="${td}font-size:15px;color:${T}"><b>@${esc(r.instagram)}</b></td></tr>` : '') +
        auto +
      '</table></td></tr>' +

    '<tr><td style="padding:20px 20px 6px">' +
      `<p class="dm-s" style="${p}">Grazie per la passione che condividi con noi. ${PAGA ? 'Ci vediamo al raduno! &#128155;&#127937;' : 'In bocca al lupo per la selezione! &#127808;&#128293;'}${NATALE ? '<br>E intanto buone feste da tutti noi. &#127876;' : ''}</p>` +
      `<p class="dm-t" style="${p};color:${T}">Team Padania Tuning ${NATALE ? '&#127877;' : '&#127937;'}</p>` +
    '</td></tr>' +
    '<tr><td style="padding:8px 20px 22px">' +
      `<a href="${INSTAGRAM_URL}" class="${NATALE ? '' : 'dm-btn'}" style="display:block;text-align:center;background:${A};color:#ffffff;text-decoration:none;${F}font-size:19px;font-weight:900;font-style:italic;padding:14px;border-radius:12px">Seguici su Instagram</a>` +
      `<a href="${SITO_URL}" class="dm-t dm-l" style="display:block;text-align:center;margin-top:10px;color:${T};text-decoration:none;font-size:14px;font-weight:bold;padding:12px;border-radius:12px;border:1px solid ${L}">Vai al sito</a>` +
    '</td></tr>' +
    `<tr><td class="dm-m" style="padding:6px 20px 20px;font-size:11px;line-height:1.6;color:${M};text-align:center">` +
      (PAGA ? "Conferma automatica di ricezione dell'iscrizione inviata tramite il sito Padania Tuning. " +
              "L'iscrizione è valida solo dopo la ricezione del bonifico. "
            : 'Conferma automatica di ricezione della candidatura inviata tramite il sito Padania Tuning. ' +
              "Non costituisce conferma di selezione o partecipazione all'evento. ") +
      'Se non hai compilato tu il modulo, ignora questo messaggio.' +
    '</td></tr>' +
  '</table></td></tr></table></body></html>';

  const text = (PAGA
    ? `Ciao ${r.nome}, abbiamo ricevuto la tua iscrizione per ${E.nome}.\n` +
      `Per confermarla fai un bonifico di ${euro(r.importo)} a ${B.intestatario}\nIBAN ${ibanBello(B.iban)}${B.banca ? '\nBanca ' + B.banca : ''}\nCausale: ${r.causale}\n` +
      `Appena arriva il bonifico ti mandiamo la mail di conferma con il QR d'ingresso. Tutto il ricavato va in beneficenza.\n\n`
    : `Ciao ${r.nome}, abbiamo ricevuto la tua candidatura per ${E.nome}.\n` +
      `Non è ancora una conferma di partecipazione: lo staff valuterà ogni auto e ti scriverà l'esito a questo indirizzo.\n` +
      `Se vieni selezionato riceverai una seconda mail con il QR d'ingresso.\n\n`) +
    (r.veicoli || []).map((v, i) => `Veicolo ${i + 1}: ${v.marca || ''} ${v.modello || ''} · ${v.targa || ''}${guidaAltro(v) ? ' · guida ' + nomePilota(v, r) : ''}`).join('\n') +
    `\n\nTeam Padania Tuning\n${INSTAGRAM_URL}`;

  return {
    subject: PAGA ? `💛 Iscrizione ricevuta — completa il bonifico · ${E.nome}`
                  : `${NATALE ? '🎄' : '🏁'} Candidatura ricevuta — ${[E.luogo, E.data].filter(Boolean).join(', ') || E.nome}`,
    html, text
  };
}

// ---------- NOTIFICA ALLO STAFF ----------
function mailStaff(r: Iscrizione) {
  const righe = (r.veicoli || []).map((v, i) =>
    `<b>VEICOLO ${i + 1}:</b> ${esc(`${v.marca || ''} ${v.modello || ''}`.trim())} — Targa ${esc(v.targa)}<br>` +
    `Guida: ${esc(nomePilota(v, r))}${guidaAltro(v) && v.pilota?.telefono ? ' · ' + esc(v.pilota.telefono) : ''}${guidaAltro(v) ? '' : ' (iscritto)'}` +
    ` · ${(v.foto_tutte?.length || (v.foto ? 1 : 0))} foto`
  ).join('<br><br>');
  const html =
    '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">' +
    `<h2>NUOVA CANDIDATURA — ${esc(r.evento)}</h2>` +
    `<p><b>Nome:</b> ${esc(r.nome)} ${esc(r.cognome)}<br><b>Telefono:</b> ${esc(r.telefono)}<br><b>Email:</b> ${esc(r.email)}<br>` +
    `<b>Instagram:</b> ${esc(r.instagram || '-')}<br><b>Veicoli:</b> ${(r.veicoli || []).length}</p>` +
    (r.pagamento ? `<p><b>💶 Pagamento:</b> ${esc(r.pagamento)} · ${euro(r.importo)}<br><b>Causale bonifico:</b> ${esc(r.causale || '')}</p>` : '') +
    `<p>${righe}</p>` +
    `<p><b>Modifiche:</b> ${esc(r.modifiche || '-')}<br><b>Club:</b> ${esc(r.club || '-')}<br><b>Come ci conosce:</b> ${esc(r.conoscenza || '-')}</p>` +
    `<p><a href="${SITO_URL}admin.html">🛠️ Apri l'area admin (foto e selezione)</a></p></div>`;
  return { subject: `Nuova iscrizione: ${r.nome} ${r.cognome} (${r.veicoli?.[0]?.targa || ''})`, html };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return out({ ok: false, error: 'Usa POST' }, 405);

  let id = '';
  try { id = String((await req.json())?.id || ''); } catch { /* */ }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return out({ ok: false, error: 'Id non valido' }, 400);

  // chiave di servizio: legge l'iscrizione (il sito da solo non può leggerla)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: r } = await db.from('iscrizioni').select('*').eq('id', id).maybeSingle<Iscrizione>();
  if (!r) return out({ ok: false, error: 'Iscrizione non trovata' }, 404);
  if (r.mail_conferma) return out({ ok: true, gia: true });
  if (Date.now() - new Date(r.created_at).getTime() > 60 * 60 * 1000) return out({ ok: false, error: 'Iscrizione troppo vecchia' }, 410);

  // "prenota" l'invio: se il form chiama due volte, parte una mail sola
  const { data: presa } = await db.from('iscrizioni').update({ mail_conferma: new Date().toISOString() })
    .eq('id', id).is('mail_conferma', null).select('id');
  if (!presa?.length) return out({ ok: true, gia: true });

  const key = Deno.env.get('RESEND_API_KEY') || Deno.env.get('RESEND_API_KEY_app_cassa');
  if (!key) {
    await db.from('iscrizioni').update({ mail_conferma: null }).eq('id', id);
    return out({ ok: false, error: 'Manca RESEND_API_KEY nei segreti di Supabase' }, 500);
  }
  const from = Deno.env.get('MAIL_FROM') || 'Padania Tuning <onboarding@resend.dev>';
  const reply_to = Deno.env.get('MAIL_REPLY_TO') || undefined;
  const send = async (payload: Record<string, unknown>) => {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, reply_to, ...payload })
    });
    const j = await res.json().catch(() => ({}));
    return res.ok ? '' : String(j?.message || res.statusText).slice(0, 160);
  };

  const { data: cfg } = await db.from('config').select('value').eq('key', r.pagamento ? 'evento_beneficenza' : 'evento').maybeSingle();
  const E = { ...EVENTO_BASE, nome: String(r.evento || '').split(' — ')[0] || EVENTO_BASE.nome, ...(cfg?.value || {}) };

  // 1. all'iscritto
  const m = mailConferma(r, E);
  const err = await send({ to: [r.email], subject: m.subject, html: m.html, text: m.text });
  if (err) await db.from('iscrizioni').update({ mail_conferma: null }).eq('id', id);   // si potrà riprovare

  // 2. allo staff (risponde direttamente all'iscritto)
  const s = mailStaff(r);
  await new Promise(ok => setTimeout(ok, 550));   // Resend: massimo 2 richieste al secondo
  const errStaff = await send({ to: [Deno.env.get('MAIL_STAFF') || STAFF_DEFAULT], reply_to: r.email, subject: s.subject, html: s.html });

  return out({ ok: !err, error: err || undefined, staff: !errStaff, staffError: errStaff || undefined });
});
