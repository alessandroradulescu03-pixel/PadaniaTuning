/* =========================================================
   PADANIA TUNING — IMPOSTAZIONI EVENTO
   Cambia qui data, luogo e orari: si aggiornano da soli
   countdown, form e pagina di conferma.
   ========================================================= */
window.PT_CONFIG = {

    // Database Supabase (stesso progetto dell'app check-in): qui finiscono le iscrizioni
    // del form (dati, foto, mail di conferma) e si gestiscono da admin.html.
    // Chiave PUBBLICA: può stare nel codice.
    SUPABASE_URL: 'https://hsopppqfqetojkkglyns.supabase.co',
    SUPABASE_KEY: 'sb_publishable_v47ryZ33cUmqPqQM1sPu-Q_ry4hZvLO',

    // VECCHIO script Google delle iscrizioni: il sito NON lo usa più (iscrizioni, foto e mail
    // ora passano da Supabase). Lasciato solo come riferimento, si può cancellare.
    SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbweHwQuH_P4cblhQDbDnI6Ri86qSEqwWyMSCgTRZJ3yFjr5KV_0Q8NpHRUUOVoqZTrjug/exec',

    // Indirizzo dello script Google dello SHOP (catalogo, pagamenti Stripe, ordini).
    // Lo ottieni seguendo google-apps-script-shop/ISTRUZIONI-SHOP.md
    SHOP_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbx0aCVeNQaC3Tz4yhLUIbR0TCuUzjzeMVPA_xzWqCJw-GiMRNzWOrU2bUPip8bFP5m0fg/exec',

    // Chiave PUBBLICA di Stripe (inizia con pk_test_... per le prove, pk_live_... per vendere davvero).
    // Con la chiave, il pagamento si apre DENTRO il sito. Lasciala vuota ('') per tornare
    // alla pagina di pagamento esterna di Stripe. La trovi su Stripe: Sviluppatori → Chiavi API.
    // (La chiave pubblica si può scrivere qui senza rischi; quella SEGRETA sk_... mai.)
    STRIPE_PK: 'pk_test_51UQsPfC0Td4LDolLCTiefW1qKVWfWjTfWkaWmGxUGrd9QOVJQYHV2P6Tz1hR1hOrHdTBIfG7teY2EIa0hvX03Zut00d2ZI1yYu',   // chiave di PROVA (sandbox): per vendere davvero metti la pk_live_...

    // Testi di consegna mostrati nel carrello (devono corrispondere a Shop.gs)
    SHOP: {
        spedizione: 7.00,          // € spedizione in Italia
        spedizioneGratisDa: 80.00, // € sopra cui è gratis (0 = mai)
        ritiroEvento: true,        // ritiro gratis al prossimo evento
        giorniPreparazione: 14     // tempo di preparazione prima della spedizione
    },

    // Chiusura iscrizioni (AAAA-MM-GGTHH:MM:SS+01:00 = ora italiana invernale, +02:00 d'estate)
    CHIUSURA_ISCRIZIONI: '2026-12-12T23:59:00+01:00',

    EVENTO: {
        nome: 'Padania Tuning a Covo',
        luogo: 'Covo (BG)',
        indirizzo: 'Via Giacomo Gregis 46, 24050 Covo (BG)',
        data: 'Domenica 13 Dicembre 2026',
        orarioRaduno: 'dalle 13:30 alle 18:30',
        orarioSerata: '',          // lascia '' se non c'è la serata: non viene mostrata
        vantaggi: [
            '250+ auto',
            'Ingresso €10',
            'Raduno di domenica pomeriggio'
        ]
    },

    /* ---------------------------------------------------------
       EVENTO BENEFICENZA (a pagamento con bonifico) → beneficenza.html
       ⚠️ Gli stessi dati vanno anche su Supabase: supabase/08_beneficenza_bonifico.sql
          (chiave 'evento_beneficenza'): da lì partono le mail e si calcola l'importo.
       --------------------------------------------------------- */
    CHIUSURA_BENEFICENZA: '2027-05-03T23:59:00+02:00',   // una settimana prima: il bonifico deve fare in tempo ad arrivare

    EVENTO_BENEFICENZA: {
        nome: 'Padania Tuning Beneficenza',
        luogo: 'Covo (BG)',
        indirizzo: 'Via Giacomo Gregis 46, 24050 Covo (BG)',
        data: 'Lunedì 10 Maggio 2027',
        orarioRaduno: 'dalle 13:30 alle 18:30',
        orarioSerata: '',
        quota: 10,                 // € per ogni auto (solo da mostrare: l'importo vero lo calcola Supabase)
        ente: '',                  // a chi vanno i soldi, es. 'Croce Rossa di Bergamo' ('' = non mostrato)
        vantaggi: [
            'Quota €10 ad auto',
            'Tutto il ricavato in beneficenza',
            'Raduno benefico'
        ]
    },

    // Dati per il bonifico (mostrati dopo l'iscrizione e nella mail)
    BONIFICO: {
        intestatario: 'Italian Motors Events S.N.C.',
        iban: 'IT00X0000000000000000000000',   // ⚠️ METTI L'IBAN VERO
        banca: ''
    }
};
