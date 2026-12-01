/**
 * =========================================================
 *  PADANIA TUNING — RICEZIONE ISCRIZIONI
 *  Salva ogni candidatura nel Foglio Google, le foto su Drive,
 *  manda la mail di conferma al pilota e la notifica allo staff.
 *  Istruzioni complete: ISTRUZIONI.md
 * =========================================================
 */

// ---------- IMPOSTAZIONI ----------
var EMAIL_STAFF   = 'alessandro.radulescu03@gmail.com';   // dove arriva la notifica di ogni iscrizione (e le risposte dei piloti)
var NOME_MITTENTE = 'Padania Tuning';
var NOME_FOGLIO   = 'Iscrizioni';               // nome della scheda (in basso) del Foglio
var NOME_CARTELLA = 'Padania Tuning - Foto iscrizioni';

var EVENTO = {
  nome: 'Padania Tuning a Covo',
  luogo: 'Covo (BG)',
  indirizzo: 'Via Giacomo Gregis 46, 24050 Covo (BG)',
  data: 'Domenica 13 Dicembre 2026',
  orarioRaduno: 'dalle 13:30 alle 18:30',
  orarioSerata: ''            // lascia '' se non c'è la serata: non viene scritta
};

// Dati stampati sulla RICEVUTA della cassa (app check-in, postazione Cassa).
// ⚠️ Fai controllare intestazione e dicitura al commercialista prima dell'evento.
var RICEVUTA = {
  intestazione: 'PADANIA TUNING',                       // ragione sociale / nome associazione
  piva: '',                                              // es. 'P.IVA 01234567890' oppure 'C.F. 90012345678'
  indirizzo: '',                                         // sede legale
  dicitura: 'Ricevuta di pagamento – documento non fiscale',
  prefisso: ''                                           // es. '2026/' → numeri tipo 2026/0001 (vuoto = 0001)
};
var NOME_FOGLIO_RICEVUTE = 'Ricevute';

// Mail di conferma in versione natalizia 🎄 (metti false dopo le feste: torna quella classica)
var NATALE = true;

var COLONNE = [
  'Data invio', 'Evento', 'Nome', 'Cognome', 'Telefono', 'Email', 'Instagram', 'N. veicoli',
  'Veicolo 1', 'Targa 1', 'Foto 1',
  'Veicolo 2', 'Targa 2', 'Foto 2',
  'Veicolo 3', 'Targa 3', 'Foto 3',
  'Veicolo 4', 'Targa 4', 'Foto 4',
  'Veicolo 5', 'Targa 5', 'Foto 5',
  'Veicolo 6', 'Targa 6', 'Foto 6',
  'Modifiche', 'Club', 'Come ci conosce', 'Stato',
  'Pilota 1', 'Pilota 2', 'Pilota 3', 'Pilota 4', 'Pilota 5', 'Pilota 6'   // chi guida ogni veicolo (nome, cognome, telefono)
];

// "Mario Rossi · 333 1234567" — chi guida il veicolo (se manca, è chi si è iscritto)
function pilotaDi(v, d) {
  var p = (v && v.pilota) || { nome: d.nome, cognome: d.cognome, telefono: d.telefono };
  return [((p.nome || '') + ' ' + (p.cognome || '')).trim(), p.telefono].filter(String).join(' · ');
}
function guidaAltro(v) { return !!(v && v.pilota && v.pilota.iscritto === false); }


// ---------- RICEZIONE DEL FORM ----------
function doPost(e) {
  // Le richieste dell'app check-in hanno il campo "action": vanno alla sezione API in fondo
  var richiesta;
  try { richiesta = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'Richiesta non valida' }); }
  if (richiesta.action) return api(richiesta);

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var d = richiesta;

    if (!d.nome || !d.email || !d.veicoli || !d.veicoli.length) {
      return json({ ok: false, error: 'Dati mancanti' });
    }

    var foglio = getFoglio();
    var cartella = getCartella();
    var quando = new Date();
    var riga = [quando, d.evento || EVENTO.nome, d.nome, d.cognome, d.telefono, d.email, d.instagram, d.numero_veicoli];

    for (var i = 0; i < 6; i++) {
      var v = d.veicoli[i];
      if (!v) { riga.push('', '', ''); continue; }
      // fino a 6 foto per auto: la prima è la principale; nella cella i link uno per riga
      var links = [v.foto].concat(v.altre_foto || []).filter(String).map(function (b64, k) {
        var nomeFile = [v.targa || 'veicolo' + (i + 1), d.cognome, d.nome, k + 1].join('_').replace(/[^\w\-]+/g, '_') + '.jpg';
        var blob = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', nomeFile);
        return cartella.createFile(blob).getUrl();
      });
      riga.push((v.marca + ' ' + v.modello).trim(), v.targa, links.join('\n'));
    }

    var conoscenza = d.conoscenza === 'Altro' && d.altro_conoscenza ? 'Altro: ' + d.altro_conoscenza : d.conoscenza;
    riga.push(d.modifiche, d.club, conoscenza, 'Da valutare');
    for (var j = 0; j < 6; j++) riga.push(d.veicoli[j] ? pilotaDi(d.veicoli[j], d) : '');
    foglio.appendRow(riga);

    inviaConferma(d);
    inviaNotificaStaff(d, riga);

    return json({ ok: true });
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// Apri l'URL dello script nel browser per controllare che sia attivo
function doGet() {
  return json({ ok: true, messaggio: 'Script iscrizioni Padania Tuning attivo 🏁' });
}


// ---------- MAIL DI CONFERMA AL PILOTA ----------
var LOGO_URL = 'https://alessandroradulescu03-pixel.github.io/PadaniaTuning/assets/img/logo.jpg';
var SITO_URL = 'https://alessandroradulescu03-pixel.github.io/PadaniaTuning/';
var INSTAGRAM_URL = 'https://www.instagram.com/padaniatuning/';

function inviaConferma(d) {
  // Data per il riquadro (es. "Sabato 7 Novembre 2026" -> 07 / NOV / 2026)
  var m = EVENTO.data.match(/(\d{1,2})\s+(\w+)\s+(\d{4})/);
  var gg = m ? ('0' + m[1]).slice(-2) : '';
  var mese = m ? m[2].slice(0, 3).toUpperCase() : '';
  var anno = m ? m[3] : '';
  var giorno = EVENTO.data.split(' ')[0];

  /* Mail volutamente "semplice": un solo sfondo bianco, testo scuro, riquadri
     fatti solo di bordi. Così col tema scuro Gmail la scurisce tutta in modo
     uniforme e col tema chiaro resta bianca: segue il tema del telefono. */
  var T = '#111114', S = '#45454d', M = '#7c7c86', L = '#dedee4';
  var F = "font-family:'Barlow Condensed','Arial Narrow',Arial,sans-serif;";
  var p = 'margin:0 0 14px;font-size:15px;line-height:1.6;color:' + S;
  var h = 'margin:0 0 12px;' + F + 'font-size:22px;font-style:italic;font-weight:900;color:' + T + ';text-transform:uppercase';
  var td = 'padding:11px 0;border-bottom:1px solid ' + L + ';';
  var box = 'border:1px solid ' + L + ';border-radius:14px;';
  var A = NATALE ? '#d4142a' : T;            // colore d'accento: rosso Natale oppure nero classico
  var cT = NATALE ? '' : 'dm-t';             // in versione natalizia il rosso resta rosso anche col tema scuro

  var auto = d.veicoli.map(function (v, i) {
    return '<tr><td class="dm-m dm-l" style="' + td + 'font-size:14px;color:' + M + ';width:90px">Veicolo ' + (i + 1) + '</td>' +
      '<td class="dm-t dm-l" style="' + td + 'font-size:15px;color:' + T + '"><b>' + esc(v.marca + ' ' + v.modello) + '</b> &middot; ' + esc(v.targa) +
        (guidaAltro(v) ? '<br><span class="dm-m" style="font-size:13px;color:' + M + '">Guida ' + esc((v.pilota.nome + ' ' + v.pilota.cognome).trim()) + '</span>' : '') + '</td></tr>';
  }).join('');

  var html =
  '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<style>' +
    // Apple Mail / Outlook col tema scuro
    '@media (prefers-color-scheme: dark){' +
      '.dm-bg{background:#121214 !important}' +
      '.dm-t,.dm-t b{color:#f2f2f4 !important}' +
      '.dm-s{color:#c9c9d0 !important}' +
      '.dm-m{color:#9a9aa3 !important}' +
      '.dm-l{border-color:#2c2c31 !important}' +
      '.dm-btn{background:#f2f2f4 !important;color:#111114 !important}' +
    '}' +
  '</style></head>' +
  '<body class="dm-bg" style="margin:0;padding:0;background:#ffffff">' +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="dm-bg" style="background:#ffffff;font-family:Arial,Helvetica,sans-serif">' +
  '<tr><td align="center" style="padding:10px 6px">' +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">' +

    // FASCIA NATALIZIA
    (NATALE ?
    '<tr><td style="padding:8px 12px 0">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:#0f6b3f;border-radius:12px 12px 0 0;padding:11px 12px;' + F + 'font-size:17px;font-weight:800;font-style:italic;color:#ffffff;text-transform:uppercase;letter-spacing:.5px">&#127876; Christmas Edition &middot; ' + gg + ' ' + mese + ' &#127876;</td></tr>' +
      '<tr><td style="background:#d4142a;height:4px;line-height:4px;font-size:0;border-radius:0 0 4px 4px">&nbsp;</td></tr></table>' +
    '</td></tr>' : '') +

    // INTESTAZIONE
    '<tr><td style="padding:18px 20px 0">' +
      '<table role="presentation" cellpadding="0" cellspacing="0"><tr>' +
        '<td><img src="' + LOGO_URL + '" width="42" height="42" alt="Padania Tuning" style="display:block;border-radius:50%"></td>' +
        '<td class="dm-t" style="padding-left:12px;' + F + 'font-size:20px;font-style:italic;font-weight:900;color:' + T + ';text-transform:uppercase">Padania Tuning</td>' +
      '</tr></table>' +
    '</td></tr>' +

    // TITOLO
    '<tr><td style="padding:24px 20px 4px">' +
      '<div class="dm-s" style="font-size:13px;font-weight:bold;color:#1f8a4c">&#10003; Candidatura ricevuta</div>' +
      '<h1 class="dm-t" style="margin:10px 0 0;' + F + 'font-size:40px;line-height:1;font-style:italic;font-weight:900;color:' + T + ';text-transform:uppercase">Ciao ' + esc(d.nome) + ',<br>ci siamo!</h1>' +
      '<p class="dm-s" style="' + p + ';margin-top:14px">Abbiamo ricevuto la tua candidatura per <b class="dm-t" style="color:' + T + '">' + EVENTO.nome + '</b>' + (NATALE ? ', il nostro raduno di Natale' : '') + '. Lo staff ha i dati del tuo profilo e del tuo garage. ' + (NATALE ? '&#127876;' : '&#127937;') + '</p>' +
    '</td></tr>' +

    // EVENTO
    '<tr><td style="padding:6px 20px">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="dm-l" style="' + box + '"><tr>' +
        '<td width="84" valign="middle" style="padding:14px 0 14px 14px">' +
          '<table role="presentation" cellpadding="0" cellspacing="0" width="70" class="' + (NATALE ? '' : 'dm-l') + '" style="border:2px solid ' + A + ';border-radius:10px"><tr><td align="center" class="' + cT + '" style="padding:8px 0;' + F + 'color:' + A + ';line-height:1">' +
            '<div style="font-size:32px;font-weight:900">' + gg + '</div>' +
            '<div style="font-size:14px;font-weight:bold">' + mese + '</div>' +
            '<div class="dm-m" style="font-size:12px;color:' + M + ';margin-top:2px">' + anno + '</div>' +
          '</td></tr></table>' +
        '</td>' +
        '<td valign="middle" style="padding:14px">' +
          '<div class="dm-t" style="' + F + 'font-size:22px;font-weight:800;color:' + T + '">' + EVENTO.luogo + '</div>' +
          '<div class="dm-m" style="font-size:13px;color:' + M + ';margin-top:2px">' + EVENTO.indirizzo + '</div>' +
          '<div class="dm-t" style="font-size:14px;color:' + T + ';font-weight:bold;margin-top:6px">' + giorno + ' &middot; raduno ' + EVENTO.orarioRaduno + (EVENTO.orarioSerata ? '<br>serata ' + EVENTO.orarioSerata : '') + '</div>' +
        '</td>' +
      '</tr></table>' +
    '</td></tr>' +

    // VANTAGGI
    '<tr><td class="dm-s" style="padding:12px 20px 4px;font-size:14px;line-height:2;color:' + S + '">' +
      '&#128663; 250+ auto<br>' +
      '&#127903;&#65039; Ingresso &euro;10<br>' +
      (NATALE ? '&#127876;' : '&#127937;') + ' Raduno di domenica pomeriggio' +
    '</td></tr>' +

    '<tr><td style="padding:16px 20px"><div class="dm-l" style="border-top:1px solid ' + L + '"></div></td></tr>' +

    // SELEZIONE
    '<tr><td style="padding:0 20px">' +
      '<h2 class="dm-t" style="' + h + '">Cosa succede ora</h2>' +
      '<p class="dm-s" style="' + p + '">Questa mail conferma solo che la candidatura è arrivata: <b class="dm-t" style="color:' + T + '">non è ancora una conferma di partecipazione</b>. Lo staff valuterà ogni auto candidata e ti scriverà l\'esito a questo indirizzo.</p>' +
      '<p class="dm-s" style="' + p + '"><b class="dm-t" style="color:' + T + '">&#9989; Se vieni selezionato:</b> ti mandiamo una seconda mail con il <b class="dm-t" style="color:' + T + '">QR d\'ingresso</b> (uno per ogni auto) e le indicazioni per ingresso e posizionamento.</p>' +
      '<p class="dm-s" style="' + p + '"><b class="dm-t" style="color:' + T + '">&#127937; Se non vieni selezionato:</b> puoi comunque venire come visitatore e vivere il raduno con noi.</p>' +
    '</td></tr>' +

    // RIEPILOGO
    '<tr><td style="padding:14px 20px 4px">' +
      '<h2 class="dm-t" style="' + h + '">Riepilogo</h2>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' +
        '<tr><td class="dm-m dm-l" style="' + td + 'font-size:14px;color:' + M + ';width:90px">Pilota</td><td class="dm-t dm-l" style="' + td + 'font-size:15px;color:' + T + '"><b>' + esc(d.nome) + ' ' + esc(d.cognome) + '</b></td></tr>' +
        (d.instagram ? '<tr><td class="dm-m dm-l" style="' + td + 'font-size:14px;color:' + M + '">Instagram</td><td class="dm-t dm-l" style="' + td + 'font-size:15px;color:' + T + '"><b>@' + esc(d.instagram) + '</b></td></tr>' : '') +
        auto +
      '</table>' +
    '</td></tr>' +

    // CHIUSURA + BOTTONI
    '<tr><td style="padding:20px 20px 6px">' +
      '<p class="dm-s" style="' + p + '">Grazie per la passione che condividi con noi. In bocca al lupo per la selezione! &#127808;&#128293;' + (NATALE ? '<br>E intanto buone feste da tutti noi. &#127876;' : '') + '</p>' +
      '<p class="dm-t" style="' + p + ';color:' + T + '">Team Padania Tuning ' + (NATALE ? '&#127877;' : '&#127937;') + '</p>' +
    '</td></tr>' +
    '<tr><td style="padding:8px 20px 22px">' +
      '<a href="' + INSTAGRAM_URL + '" class="' + (NATALE ? '' : 'dm-btn') + '" style="display:block;text-align:center;background:' + A + ';color:#ffffff;text-decoration:none;' + F + 'font-size:19px;font-weight:900;font-style:italic;padding:14px;border-radius:12px">Seguici su Instagram</a>' +
      '<a href="' + SITO_URL + '" class="dm-t dm-l" style="display:block;text-align:center;margin-top:10px;color:' + T + ';text-decoration:none;font-size:14px;font-weight:bold;padding:12px;border-radius:12px;border:1px solid ' + L + '">Vai al sito</a>' +
    '</td></tr>' +

    // NOTE
    '<tr><td class="dm-m" style="padding:6px 20px 20px;font-size:11px;line-height:1.6;color:' + M + ';text-align:center">' +
      'Conferma automatica di ricezione della candidatura inviata tramite il sito Padania Tuning. ' +
      'Non costituisce conferma di selezione o partecipazione all\'evento. ' +
      'Se non hai compilato tu il modulo, ignora questo messaggio.' +
    '</td></tr>' +

  '</table></td></tr></table></body></html>';

  MailApp.sendEmail({
    to: d.email,
    subject: (NATALE ? '🎄' : '🏁') + ' Candidatura ricevuta — ' + EVENTO.luogo + ', ' + EVENTO.data,
    htmlBody: html,
    name: NOME_MITTENTE,
    replyTo: EMAIL_STAFF
  });
}

// Prova grafica: manda a te una mail di conferma finta (non scrive nel Foglio)
function provaMail() {
  inviaConferma({
    nome: 'Mario', cognome: 'Rossi', instagram: 'padaniatuning', numero_veicoli: 2,
    email: Session.getActiveUser().getEmail(),
    veicoli: [{ marca: 'BMW', modello: 'M3 E46', targa: 'AB123CD' }, { marca: 'Honda', modello: 'Civic EK', targa: 'EF456GH' }]
  });
  Logger.log('Mail di prova inviata a ' + Session.getActiveUser().getEmail());
}


// ---------- NOTIFICA ALLO STAFF ----------
function inviaNotificaStaff(d, riga) {
  var righe = d.veicoli.map(function (v, i) {
    return 'VEICOLO ' + (i + 1) + ': ' + v.marca + ' ' + v.modello + ' — Targa ' + v.targa +
      '<br>Guida: ' + esc(pilotaDi(v, d)) + (guidaAltro(v) ? '' : ' (iscritto)') +
      (riga[10 + i * 3] ? '<br>Foto: ' + String(riga[10 + i * 3]).split('\n').map(function (u, k) { return '<a href="' + u + '">' + (k + 1) + '</a>'; }).join(' · ') : '');
  }).join('<br><br>');

  var html =
    '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">' +
    '<h2>NUOVA CANDIDATURA — ' + EVENTO.luogo + '</h2>' +
    '<p><b>Nome:</b> ' + esc(d.nome) + ' ' + esc(d.cognome) + '<br>' +
    '<b>Telefono:</b> ' + esc(d.telefono) + '<br>' +
    '<b>Email:</b> ' + esc(d.email) + '<br>' +
    '<b>Instagram:</b> ' + esc(d.instagram || '-') + '<br>' +
    '<b>Veicoli:</b> ' + esc(d.numero_veicoli) + '</p>' +
    '<p>' + righe + '</p>' +
    '<p><b>Modifiche:</b> ' + esc(d.modifiche || '-') + '<br>' +
    '<b>Club:</b> ' + esc(d.club || '-') + '<br>' +
    '<b>Come ci conosce:</b> ' + esc(d.conoscenza || '-') + ' ' + esc(d.altro_conoscenza || '') + '</p>' +
    '<p><a href="' + SpreadsheetApp.getActiveSpreadsheet().getUrl() + '">📊 Apri il foglio iscrizioni</a></p>' +
    '</div>';

  MailApp.sendEmail({
    to: EMAIL_STAFF,
    subject: 'Nuova iscrizione: ' + d.nome + ' ' + d.cognome + ' (' + (d.veicoli[0] ? d.veicoli[0].targa : '') + ')',
    htmlBody: html,
    name: NOME_MITTENTE,
    replyTo: d.email
  });
}


// ---------- FUNZIONI DI SERVIZIO ----------
function getFoglio() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(NOME_FOGLIO) || ss.insertSheet(NOME_FOGLIO);
  if (sh.getLastRow() === 0) {
    sh.appendRow(COLONNE);
    sh.getRange(1, 1, 1, COLONNE.length).setFontWeight('bold').setBackground('#111111').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  } else if (sh.getLastColumn() < COLONNE.length) {
    // Foglio creato con la versione precedente: aggiunge in fondo le intestazioni nuove
    var da = sh.getLastColumn() + 1;
    sh.getRange(1, da, 1, COLONNE.length - da + 1).setValues([COLONNE.slice(da - 1)])
      .setFontWeight('bold').setBackground('#111111').setFontColor('#ffffff');
  }
  return sh;
}

function getCartella() {
  var it = DriveApp.getFoldersByName(NOME_CARTELLA);
  return it.hasNext() ? it.next() : DriveApp.createFolder(NOME_CARTELLA);
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  });
}

// Esegui questa funzione UNA volta dall'editor per dare i permessi (Gmail, Drive, Fogli)
function autorizza() {
  getFoglio();
  getCartella();
  Logger.log('Permessi OK — mail rimanenti oggi: ' + MailApp.getRemainingDailyQuota());
}


/* =========================================================
 *  API PER L'APP CHECK-IN (Padania-App)
 *  L'app scarica da qui la lista iscritti e sincronizza i
 *  check-in tra più telefoni. Ogni richiesta deve avere la
 *  chiave staff, salvata nelle Proprietà dello script
 *  (CHIAVE_STAFF) e quindi NON visibile nel codice su GitHub.
 *
 *  Per essere quasi istantanea l'app chiede ogni 2-3 secondi
 *  "è cambiato qualcosa?": lo script risponde subito guardando
 *  solo un numero di revisione in memoria, senza leggere il Foglio.
 * ========================================================= */
var NOME_FOGLIO_CHECKIN = 'Check-in';
var COLONNE_CHECKIN = ['Chiave', 'Nome', 'Stato', 'Primo ingresso', 'Fatto entrare da', 'Ultima uscita', 'Uscita registrata da',
  'Veicolo', 'Note', 'Storico', 'Pagato', 'Importo', 'Metodo', 'N. ricevuta', 'Braccialetto', 'Cassiere',
  'Ultima modifica da', 'Aggiornato', 'Dati (non modificare)'];
var COL_DATI = COLONNE_CHECKIN.length;   // ultima colonna

function api(d) {
  var chiave = PropertiesService.getScriptProperties().getProperty('CHIAVE_STAFF');
  if (!chiave) return json({ ok: false, error: 'Nello script manca la proprietà CHIAVE_STAFF' });
  if (d.key !== chiave) return json({ ok: false, auth: false, error: 'Chiave staff errata' });

  if (d.action === 'ping') return json({ ok: true, evento: EVENTO.nome });

  if (d.action === 'list') {
    var valori = getFoglio().getDataRange().getDisplayValues();
    return json({ ok: true, name: 'Iscrizioni ' + EVENTO.luogo, headers: valori[0], rows: valori.slice(1), at: Date.now() });
  }

  if (d.action === 'sync') {
    var ops = d.ops || [];
    // controllo veloce: niente da inviare e niente di nuovo -> risposta immediata
    if (!ops.length && d.rev && d.rev === leggiRevisione()) return json({ ok: true, same: true, rev: d.rev });

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var sh = getFoglioCheckin();
      var dati = sh.getDataRange().getValues();
      var riga = {}, recs = {};
      for (var i = 1; i < dati.length; i++) {
        var k = String(dati[i][0] || '');
        if (!k) continue;
        riga[k] = i + 1;
        try { recs[k] = JSON.parse(dati[i][COL_DATI - 1]); } catch (err) {}
      }
      var cambiato = false;
      ops.forEach(function (op) {
        if (!op || !op.k || !op.r) return;
        var vecchio = recs[op.k], nuovo = op.r;
        // vince la modifica più recente, ma il pagamento (p) si tiene sempre il più recente:
        // così se porta e cassa scrivono insieme nessuno cancella il lavoro dell'altro
        if (vecchio && (vecchio.u || 0) >= (nuovo.u || 0)) {
          if ((nuovo.pu || 0) <= (vecchio.pu || 0)) return;
          vecchio.p = nuovo.p; vecchio.pu = nuovo.pu; vecchio.px = nuovo.px;
          nuovo = vecchio;
        } else if (vecchio && (vecchio.pu || 0) > (nuovo.pu || 0)) {
          nuovo.p = vecchio.p; nuovo.pu = vecchio.pu; nuovo.px = vecchio.px;
        }
        recs[op.k] = nuovo;
        cambiato = true;
        var nuova = rigaCheckin(op.k, op.name, nuovo);
        if (riga[op.k]) sh.getRange(riga[op.k], 1, 1, nuova.length).setValues([nuova]);
        else { sh.appendRow(nuova); riga[op.k] = sh.getLastRow(); }
      });
      var rev = cambiato ? scriviRevisione() : leggiRevisione();
      return json({ ok: true, recs: recs, rev: rev, at: Date.now() });
    } finally {
      lock.releaseLock();
    }
  }

  // listino della cassa, uguale per tutti i telefoni
  if (d.action === 'config') {
    var props = PropertiesService.getScriptProperties();
    if (d.set) props.setProperty('CONFIG_CASSA', JSON.stringify(d.set));
    var cfg = null;
    try { cfg = JSON.parse(props.getProperty('CONFIG_CASSA') || 'null'); } catch (err) {}
    return json({ ok: true, cassa: cfg, ricevuta: { intestazione: RICEVUTA.intestazione, piva: RICEVUTA.piva, indirizzo: RICEVUTA.indirizzo, dicitura: RICEVUTA.dicitura, evento: EVENTO.nome + ' · ' + EVENTO.data } });
  }

  if (d.action === 'receipt') return json(registraRicevuta(d.job || {}));

  if (d.action === 'receiptVoid') {
    var lk = LockService.getScriptLock();
    lk.waitLock(20000);
    try {
      var shv = getFoglioRicevute(), vals = shv.getDataRange().getValues();
      for (var j = 1; j < vals.length; j++) {
        if (String(vals[j][0]) === String(d.id)) { shv.getRange(j + 1, 13).setValue('ANNULLATA ' + Utilities.formatDate(new Date(), 'Europe/Rome', 'HH:mm') + (d.by ? ' (' + d.by + ')' : '')); shv.getRange(j + 1, 1, 1, 13).setFontColor('#999999'); }
      }
      return json({ ok: true });
    } finally { lk.releaseLock(); }
  }

  return json({ ok: false, error: 'Azione sconosciuta' });
}


/* =========================================================
 *  RICEVUTE DELLA CASSA
 *  Numero progressivo unico per tutte le casse, registro nella
 *  scheda "Ricevute" e mail all'iscritto con la ricevuta in PDF.
 *  Se la stessa ricevuta arriva due volte (rete ballerina)
 *  non crea doppioni: restituisce lo stesso numero.
 * ========================================================= */
var COLONNE_RICEVUTE = ['ID', 'N. ricevuta', 'Data', 'Nome', 'Veicolo / info', 'Dettaglio', 'Totale €', 'Metodo',
  'Braccialetto', 'Cassiere', 'Email', 'Mail inviata', 'Stato'];

function getFoglioRicevute() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(NOME_FOGLIO_RICEVUTE) || ss.insertSheet(NOME_FOGLIO_RICEVUTE);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, COLONNE_RICEVUTE.length).setValues([COLONNE_RICEVUTE])
      .setFontWeight('bold').setBackground('#111111').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.hideColumns(1);
  }
  return sh;
}

function registraRicevuta(j) {
  if (!j.id) return { ok: false, error: 'Ricevuta senza ID' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var sh, riga = 0, n = '', giaInviata = false;
  try {
    sh = getFoglioRicevute();
    var vals = sh.getDataRange().getValues();
    for (var i = 1; i < vals.length; i++) {
      if (String(vals[i][0]) === String(j.id)) { riga = i + 1; n = String(vals[i][1]); giaInviata = !!vals[i][11]; break; }
    }
    if (!riga) {
      var props = PropertiesService.getScriptProperties();
      var num = (parseInt(props.getProperty('RICEVUTA_N') || '0', 10) || 0) + 1;
      props.setProperty('RICEVUTA_N', String(num));
      n = RICEVUTA.prefisso + ('000' + num).slice(-4);
      var det = (j.it || []).map(function (x) { return x[0] + ' x' + x[1]; }).join(', ');
      sh.appendRow(["'" + j.id, "'" + n, new Date(j.ts || Date.now()), j.name || '', j.sub || '', det, Number(j.tot) || 0,
        j.m === 'c' ? 'Contanti' : 'POS', j.b ? "'" + j.b : '', j.op || '', j.email || '', '', 'Pagata']);
      riga = sh.getLastRow();
    } else if (j.email && j.resend) {
      sh.getRange(riga, 11).setValue(j.email);
    }
  } finally {
    lock.releaseLock();
  }

  // mail fuori dal lock: se è lenta non blocca le altre casse
  if (!j.email || (giaInviata && !j.resend)) return { ok: true, n: n, sent: giaInviata };
  try {
    var pdf = pdfRicevuta(j, n);
    MailApp.sendEmail({
      to: j.email,
      subject: '🧾 Ricevuta N. ' + n + ' — ' + EVENTO.nome,
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#222">' +
        '<p>Ciao ' + esc(String(j.name || '').split(' ')[0]) + ',</p>' +
        '<p>grazie per essere passato alla cassa di <b>' + esc(EVENTO.nome) + '</b>! In allegato trovi la ricevuta del pagamento.</p>' +
        '<p style="font-size:22px;font-weight:bold;margin:18px 0">' + euro(j.tot) + ' · ' + (j.m === 'c' ? 'Contanti' : 'POS') + '</p>' +
        '<p style="color:#777;font-size:12px">' + esc(RICEVUTA.dicitura) + '</p></div>',
      attachments: [pdf],
      name: NOME_MITTENTE,
      replyTo: EMAIL_STAFF
    });
    sh.getRange(riga, 12).setValue(new Date());
    return { ok: true, n: n, sent: true };
  } catch (err) {
    return { ok: true, n: n, sent: false, mailError: String(err.message || err).slice(0, 120) };
  }
}

function euro(v) {
  return '€ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
}

function pdfRicevuta(j, n) {
  var d = new Date(j.ts || Date.now());
  var righe = (j.it || []).map(function (x) {
    return '<tr><td>' + esc(x[0]) + ' × ' + x[1] + '</td><td style="text-align:right">' + euro(x[1] * x[2]) + '</td></tr>';
  }).join('');
  var html = '<html><head><meta charset="utf-8"><style>' +
    'body{font-family:Arial,sans-serif;font-size:12px;color:#111;margin:30px 40px}' +
    'h1{font-size:22px;letter-spacing:2px;margin:0}' +
    '.s{color:#555;font-size:11px}table{width:100%;border-collapse:collapse;margin-top:14px}' +
    'td{padding:8px 0;border-bottom:1px solid #ddd}.tot td{font-size:16px;font-weight:bold;border-bottom:0;padding-top:12px}' +
    '.box{border:1px solid #111;padding:12px 16px;margin-top:18px}' +
    '</style></head><body>' +
    '<h1>' + esc(RICEVUTA.intestazione) + '</h1>' +
    (RICEVUTA.indirizzo ? '<div class="s">' + esc(RICEVUTA.indirizzo) + '</div>' : '') +
    (RICEVUTA.piva ? '<div class="s">' + esc(RICEVUTA.piva) + '</div>' : '') +
    '<div class="box"><b>RICEVUTA N. ' + esc(n) + '</b><br>' +
    'Data: ' + Utilities.formatDate(d, 'Europe/Rome', 'dd/MM/yyyy HH:mm') + '<br>' +
    'Intestata a: ' + esc(j.name) + (j.sub ? '<br><span class="s">' + esc(j.sub) + '</span>' : '') +
    (j.b ? '<br>Braccialetto: ' + esc(j.b) : '') + '</div>' +
    '<table>' + righe + '<tr class="tot"><td>TOTALE</td><td style="text-align:right">' + euro(j.tot) + '</td></tr></table>' +
    '<p>Pagamento: <b>' + (j.m === 'c' ? 'Contanti' : 'POS') + '</b> · Cassiere: ' + esc(j.op || '') + '</p>' +
    '<p class="s">' + esc(EVENTO.nome) + ' · ' + esc(EVENTO.data) + ' · ' + esc(EVENTO.luogo) + '</p>' +
    '<p class="s" style="margin-top:30px">' + esc(RICEVUTA.dicitura) + '</p>' +
    '</body></html>';
  return Utilities.newBlob(html, 'text/html', 'ricevuta.html').getAs('application/pdf').setName('Ricevuta_' + String(n).replace(/\W+/g, '-') + '.pdf');
}

// Prova dall'editor: genera una ricevuta finta e la manda a te (non tocca il numero progressivo)
function provaRicevuta() {
  var j = { name: 'Mario Rossi', sub: 'BMW M3 E46 · AB123CD', it: [['Ingresso veicolo', 1, 10], ['Accompagnatore', 2, 5]], tot: 20, m: 'p', op: 'Ale', b: '0042', ts: Date.now() };
  MailApp.sendEmail({ to: Session.getActiveUser().getEmail(), subject: 'Prova ricevuta', body: 'PDF in allegato', attachments: [pdfRicevuta(j, 'PROVA')] });
  Logger.log('Ricevuta di prova inviata. Mail rimanenti oggi: ' + MailApp.getRemainingDailyQuota());
}

/* numero di revisione: cambia a ogni modifica dei check-in */
function leggiRevisione() {
  var c = CacheService.getScriptCache().get('rev');
  if (c) return c;
  var p = PropertiesService.getScriptProperties().getProperty('REV_CHECKIN') || '0';
  CacheService.getScriptCache().put('rev', p, 21600);
  return p;
}
function scriviRevisione() {
  var r = String(Date.now());
  PropertiesService.getScriptProperties().setProperty('REV_CHECKIN', r);
  CacheService.getScriptCache().put('rev', r, 21600);
  return r;
}

function rigaCheckin(k, nome, r) {
  var log = r.l || [];
  var chi = function (e) { return e[2] || r.d || ''; };
  var primoIn = null, ultimoOut = null;
  log.forEach(function (e) {
    if (e[1] === 'i' && !primoIn) primoIn = e;
    if (e[1] === 'o') ultimoOut = e;
  });
  var ora = function (t) { return Utilities.formatDate(new Date(t), 'Europe/Rome', 'HH:mm'); };
  var storico = log.map(function (e) {
    return ora(e[0]) + ' ' + (e[1] === 'i' ? 'entrata' : e[1] === 'o' ? 'uscita' : 'annullato') + (chi(e) ? ' (' + chi(e) + ')' : '');
  }).join(' · ');
  var stato = !r.t ? 'Non entrato' : r.o ? 'Uscito' : 'Dentro';
  return [
    k, nome || '', stato,
    r.t ? new Date(r.t) : '', r.t && primoIn ? chi(primoIn) : '',
    r.o ? new Date(r.o) : '', r.o && ultimoOut ? chi(ultimoOut) : '',
    r.v || '', r.n || '', storico,
    r.p ? 'SI' : '', r.p ? Number(r.p.tot) || 0 : '', r.p ? (r.p.m === 'c' ? 'Contanti' : 'POS') : '',
    r.p ? (r.p.rn || '') : '', r.p ? (r.p.b || '') : '', r.p ? (r.p.op || '') : '',
    r.d || '',
    new Date(r.u || Date.now()), JSON.stringify(r)
  ];
}

function getFoglioCheckin() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(NOME_FOGLIO_CHECKIN) || ss.insertSheet(NOME_FOGLIO_CHECKIN);
  if (sh.getLastRow() === 0) { intestaCheckin(sh); return sh; }

  // se la scheda è stata creata con la versione precedente (colonne diverse), la riscrive nel formato nuovo
  var intest = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  if (intest.join('|') !== COLONNE_CHECKIN.join('|')) {
    var colDati = intest.indexOf('Dati (non modificare)');
    var vecchie = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues() : [];
    var nuove = [];
    vecchie.forEach(function (v) {
      try { var r = JSON.parse(v[colDati]); nuove.push(rigaCheckin(String(v[0]), v[1], r)); } catch (err) {}
    });
    sh.clear();
    sh.showColumns(1, sh.getMaxColumns());
    intestaCheckin(sh);
    if (nuove.length) sh.getRange(2, 1, nuove.length, COLONNE_CHECKIN.length).setValues(nuove);
  }
  return sh;
}
function intestaCheckin(sh) {
  sh.getRange(1, 1, 1, COLONNE_CHECKIN.length).setValues([COLONNE_CHECKIN])
    .setFontWeight('bold').setBackground('#111111').setFontColor('#ffffff');
  sh.setFrozenRows(1);
  sh.hideColumns(COL_DATI);
}

// Prova veloce dall'editor: controlla che la chiave staff sia impostata
function provaApp() {
  var chiave = PropertiesService.getScriptProperties().getProperty('CHIAVE_STAFF');
  Logger.log(chiave ? 'CHIAVE_STAFF impostata ✅' : 'Manca CHIAVE_STAFF ❌ (Impostazioni progetto → Proprietà script)');
  getFoglioCheckin();
  Logger.log('Iscritti nel foglio: ' + Math.max(0, getFoglio().getLastRow() - 1));
}
