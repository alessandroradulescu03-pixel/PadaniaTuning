// =========================================================
//  PADANIA TUNING · Edge Function "mail-selezione"
//  Chiamata dall'area admin (admin.html) per mandare la mail
//  "Sei stato selezionato" agli iscritti scelti.
//   - la mail di ogni iscritto arriva già pronta dall'admin (oggetto + testo con i suoi dati)
//   - l'indirizzo NON arriva dall'admin: lo legge qui dalla tabella iscrizioni
//     (così si può scrivere solo a chi si è iscritto, e solo se è "Selezionato")
//   - dopo l'invio segna iscrizioni.mail_selezione con data e ora
//  test_to: manda UNA mail di prova a quell'indirizzo, senza segnare niente.
//
//  Segreti (Edge Functions → Secrets), gli stessi della funzione "ricevuta":
//   RESEND_API_KEY  (obbligatorio)  chiave API di Resend (va bene anche RESEND_API_KEY_app_cassa)
//   MAIL_FROM       (facoltativo)   es. 'Padania Tuning <info@padaniatuning.it>'
//                                   senza dominio verificato su Resend resta 'onboarding@resend.dev'
//                                   e Resend manda SOLO alla mail del proprio account
//   MAIL_REPLY_TO   (facoltativo)   dove arrivano le risposte degli iscritti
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

type Item = { id: string; subject: string; html: string; text?: string };
type Result = { id: string; ok: boolean; at?: string; error?: string };

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return out({ ok: false, error: 'Usa POST' }, 405);

  // client con i permessi dello staff loggato (RLS valida)
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }
  });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return out({ ok: false, error: 'Non autorizzato: rifai il login' }, 401);

  let body: { items?: Item[]; test_to?: string };
  try { body = await req.json(); } catch { return out({ ok: false, error: 'Richiesta non valida' }, 400); }
  const items = (body.items || []).filter(i => i && i.id && i.subject && i.html).slice(0, 50);
  if (!items.length) return out({ ok: false, error: 'Nessuna mail da inviare' }, 400);

  const key = Deno.env.get('RESEND_API_KEY') || Deno.env.get('RESEND_API_KEY_app_cassa');
  if (!key) return out({ ok: false, error: 'Manca RESEND_API_KEY nei segreti di Supabase' }, 500);
  const from = Deno.env.get('MAIL_FROM') || 'Padania Tuning <onboarding@resend.dev>';
  const reply_to = Deno.env.get('MAIL_REPLY_TO') || undefined;

  const send = async (payload: unknown, batch = false) => {
    const res = await fetch('https://api.resend.com/emails' + (batch ? '/batch' : ''), {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const j = await res.json().catch(() => ({}));
    return { ok: res.ok, error: res.ok ? '' : String(j?.message || res.statusText).slice(0, 160) };
  };

  // ---------- PROVA ----------
  const testTo = String(body.test_to || '').trim();
  if (testTo) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testTo)) return out({ ok: false, error: 'Mail di prova non valida' }, 400);
    const i = items[0];
    const r = await send({ from, to: [testTo], reply_to, subject: '[PROVA] ' + i.subject, html: i.html, text: i.text });
    return out({ ok: r.ok, error: r.error || undefined });
  }

  // ---------- INVIO VERO ----------
  const { data: rows, error } = await sb.from('iscrizioni').select('id, email, stato').in('id', items.map(i => i.id));
  if (error) return out({ ok: false, error: error.message }, 500);
  const byId = new Map((rows || []).map(r => [r.id, r]));

  const results: Result[] = [];
  const pronti: { item: Item; email: string }[] = [];
  for (const item of items) {
    const r = byId.get(item.id);
    const email = String(r?.email || '').trim();
    if (!r) results.push({ id: item.id, ok: false, error: 'Iscrizione non trovata' });
    else if (r.stato !== 'Selezionato') results.push({ id: item.id, ok: false, error: 'Non è tra i Selezionati' });
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) results.push({ id: item.id, ok: false, error: 'Mail non valida' });
    else pronti.push({ item, email });
  }

  const mail = (p: { item: Item; email: string }) =>
    ({ from, to: [p.email], reply_to, subject: p.item.subject, html: p.item.html, text: p.item.text });

  if (pronti.length) {
    // tutte insieme (1 sola chiamata a Resend); se il gruppo viene rifiutato le riprovo una per una
    const b = await send(pronti.map(mail), true);
    if (b.ok) {
      pronti.forEach(p => results.push({ id: p.item.id, ok: true }));
    } else {
      for (const p of pronti) {
        const r = await send(mail(p));
        results.push({ id: p.item.id, ok: r.ok, error: r.error || undefined });
        await wait(550);   // Resend: massimo 2 richieste al secondo
      }
    }
  }

  // segna sul database chi l'ha ricevuta (e l'errore per chi no)
  const at = new Date().toISOString();
  const okIds = results.filter(r => r.ok).map(r => r.id);
  if (okIds.length) await sb.from('iscrizioni').update({ mail_selezione: at, mail_selezione_err: null }).in('id', okIds);
  for (const r of results.filter(r => !r.ok)) {
    await sb.from('iscrizioni').update({ mail_selezione_err: r.error || 'Errore' }).eq('id', r.id);
  }
  results.forEach(r => { if (r.ok) r.at = at; });
  return out({ ok: true, results });
});
