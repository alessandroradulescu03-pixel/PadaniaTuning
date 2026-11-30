// =========================================================
//  PADANIA TUNING · Edge Function "ricevuta"
//  Chiamata dall'app (postazione Cassa) dopo ogni pagamento:
//   1. registra la ricevuta e prende il numero progressivo (unico per tutte le casse)
//   2. crea il PDF
//   3. lo manda per mail all'iscritto con Resend
//  Azione "void": segna una ricevuta come ANNULLATA.
//
//  Segreti (Edge Functions → Secrets):
//   RESEND_API_KEY  (obbligatorio)  chiave API di Resend (va bene anche il nome RESEND_API_KEY_app_cassa)
//   MAIL_FROM       (facoltativo)   es. 'Padania Tuning <ricevute@padaniatuning.it>'
//                                   senza dominio verificato resta 'onboarding@resend.dev'
//                                   e Resend manda SOLO alla mail del proprio account
//   MAIL_REPLY_TO   (facoltativo)   dove arrivano le risposte dei clienti
//  Intestazione della ricevuta: tabella config, chiave 'ricevuta' (si cambia senza ripubblicare)
// =========================================================
import { createClient } from 'npm:@supabase/supabase-js@2';
import { PDFDocument, StandardFonts, rgb } from 'npm:pdf-lib@1.17.1';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const out = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const RICEVUTA_BASE = {
  intestazione: 'PADANIA TUNING',
  piva: '',
  indirizzo: '',
  dicitura: 'Ricevuta di pagamento - documento non fiscale',
  evento: 'Padania Tuning',
  prefisso: ''
};

const euro = (v: unknown) => '€ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
// i font standard del PDF non hanno emoji & co.: tiene solo i caratteri stampabili
const pdfSafe = (s: unknown) => String(s ?? '')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/—/g, '-')
  .replace(/[^\x20-\x7E -ÿ€–×]/g, '');
const escHtml = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

type Job = { id: string; name?: string; sub?: string; email?: string; it?: [string, number, number, number?][]; tot?: number; m?: string; op?: string; ts?: number; resend?: boolean };

async function creaPdf(j: Job, n: string, R: typeof RICEVUTA_BASE): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([420, 595]);           // A5
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const grey = rgb(0.35, 0.35, 0.38);
  let y = 550;
  const text = (t: string, x: number, size = 10, font = f, color = rgb(0.07, 0.07, 0.08)) => page.drawText(pdfSafe(t), { x, y, size, font, color });
  const right = (t: string, xr: number, size = 10, font = f) => { const s = pdfSafe(t); page.drawText(s, { x: xr - font.widthOfTextAtSize(s, size), y, size, font }); };
  const line = () => page.drawLine({ start: { x: 36, y: y + 4 }, end: { x: 384, y: y + 4 }, thickness: 0.6, color: rgb(0.8, 0.8, 0.82) });

  text(R.intestazione || 'PADANIA TUNING', 36, 18, fb); y -= 16;
  if (R.indirizzo) { text(R.indirizzo, 36, 9, f, grey); y -= 12; }
  if (R.piva) { text(R.piva, 36, 9, f, grey); y -= 12; }
  y -= 14;
  page.drawRectangle({ x: 36, y: y - 50, width: 348, height: 66, borderColor: rgb(0.07, 0.07, 0.08), borderWidth: 1 });
  text('RICEVUTA N. ' + n, 48, 12, fb); y -= 16;
  const d = new Date(j.ts || Date.now());
  text('Data: ' + d.toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }), 48); y -= 14;
  text('Intestata a: ' + (j.name || ''), 48); y -= 14;
  if (j.sub) { text(j.sub.slice(0, 70), 48, 9, f, grey); }
  y -= 36;
  (j.it || []).forEach(i => {
    text(`${i[0]} × ${i[1]}`, 36);
    right(euro(i[1] * i[2]), 384);
    y -= 8; line(); y -= 12;
  });
  y -= 4;
  text('TOTALE', 36, 13, fb); right(euro(j.tot), 384, 13, fb); y -= 22;
  text(`Pagamento: ${j.m === 'c' ? 'Contanti' : 'POS'}   ·   Cassiere: ${j.op || ''}`, 36, 9, f, grey); y -= 14;
  if (R.evento) text(R.evento, 36, 9, f, grey);
  y = 40; text(R.dicitura || '', 36, 8, f, grey);
  return await doc.save();
}

function b64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return out({ ok: false, error: 'Usa POST' }, 405);

  // client con i permessi dello staff che ha fatto la richiesta (RLS valida)
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }
  });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return out({ ok: false, error: 'Non autorizzato' }, 401);

  let body: { action?: string; job?: Job; id?: string; by?: string };
  try { body = await req.json(); } catch { return out({ ok: false, error: 'Richiesta non valida' }, 400); }

  if (body.action === 'void') {
    const ora = new Date().toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });
    const { error } = await sb.from('ricevute').update({ stato: `ANNULLATA ${ora}${body.by ? ' (' + body.by + ')' : ''}` }).eq('id', body.id ?? '');
    return out({ ok: !error, error: error?.message });
  }

  const j = body.job;
  if (!j?.id) return out({ ok: false, error: 'Ricevuta senza ID' }, 400);

  // 1. numero progressivo (se la ricevuta esiste già restituisce lo stesso)
  const { data: rec, error: e1 } = await sb.rpc('registra_ricevuta', { j });
  if (e1 || !rec) return out({ ok: false, error: e1?.message || 'Registrazione non riuscita' }, 500);

  const { data: cfg } = await sb.from('config').select('value').eq('key', 'ricevuta').maybeSingle();
  const R = { ...RICEVUTA_BASE, ...(cfg?.value || {}) };
  const n = (R.prefisso || '') + String(rec.n).padStart(4, '0');

  const email = String(j.email || '').trim();
  if (!email) return out({ ok: true, n, sent: false });
  if (rec.mail_inviata && !j.resend) return out({ ok: true, n, sent: true });

  // 2. PDF + 3. mail
  const key = Deno.env.get('RESEND_API_KEY') || Deno.env.get('RESEND_API_KEY_app_cassa');
  if (!key) return out({ ok: true, n, sent: false, mailError: 'Manca RESEND_API_KEY nei segreti di Supabase' });
  try {
    const pdf = await creaPdf(j, n, R);
    const nome = String(j.name || '').split(' ')[0];
    const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#222">
      <p>Ciao ${escHtml(nome)},</p>
      <p>grazie per essere passato alla cassa di <b>${escHtml(R.evento)}</b>! In allegato trovi la ricevuta del pagamento.</p>
      <p style="font-size:22px;font-weight:bold;margin:18px 0">${euro(j.tot)} · ${j.m === 'c' ? 'Contanti' : 'POS'}</p>
      <p style="color:#777;font-size:12px">${escHtml(R.dicitura)}</p></div>`;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `ricevuta-${j.id}${j.resend ? '-' + Date.now() : ''}` },
      body: JSON.stringify({
        from: Deno.env.get('MAIL_FROM') || 'Padania Tuning <onboarding@resend.dev>',
        to: [email],
        reply_to: Deno.env.get('MAIL_REPLY_TO') || undefined,
        subject: `🧾 Ricevuta N. ${n} — ${R.evento}`,
        html,
        attachments: [{ filename: `Ricevuta_${n.replace(/\W+/g, '-')}.pdf`, content: b64(pdf) }]
      })
    });
    const rj = await res.json().catch(() => ({}));
    if (!res.ok) return out({ ok: true, n, sent: false, mailError: String(rj?.message || res.statusText).slice(0, 160) });
    await sb.from('ricevute').update({ mail_inviata: new Date().toISOString(), email }).eq('id', j.id);
    return out({ ok: true, n, sent: true });
  } catch (e) {
    return out({ ok: true, n, sent: false, mailError: String((e as Error).message || e).slice(0, 160) });
  }
});
