// La chiave personale sta dopo il # dell'indirizzo: il browser non la manda a nessun server,
// nemmeno a GitHub che ospita la pagina.
var CHIAVE = (location.hash.match(/[a-f0-9]{40}/) || [''])[0];
var K = { k: CHIAVE, t: leggiAccesso() };

function leggiAccesso() { try { return localStorage.getItem('accesso_' + CHIAVE) || ''; } catch (e) { return ''; } }
function salvaAccesso(t) { try { localStorage.setItem('accesso_' + CHIAVE, t); } catch (e) {} }
var PEZZO = 4 * 1024 * 1024;   // multiplo di 256 KB, come chiede Drive
var DATI = null;
var NUOVO = '__nuovo__';
var ARCHIVIATI = {};        // id -> nome dei progetti archiviati
var CARICAMENTO = false;    // true mentre un file sta salendo: avviso se si chiude la scheda
var AVVISO_FILE_DATO = false;
var FONTI = [];             // file scelti: si aggiungono a ogni scelta, partono solo con «Invia richiesta»

window.addEventListener('beforeunload', function (e) {
  // Avviso anche se ci sono file scelti ma la richiesta non è stata inviata: non sono ancora caricati.
  if (!CARICAMENTO && !FONTI.length) return;
  e.preventDefault();
  e.returnValue = '';
});

function el(tag, attr, figli) {
  var e = document.createElement(tag);
  if (attr) Object.keys(attr).forEach(function (a) {
    if (a === 'testo') e.textContent = attr[a];
    else if (a === 'classe') e.className = attr[a];
    else if (a === 'click') e.addEventListener('click', attr[a]);
    else e.setAttribute(a, attr[a]);
  });
  (figli || []).forEach(function (f) { if (f) e.appendChild(typeof f === 'string' ? document.createTextNode(f) : f); });
  return e;
}

// Le chiamate vanno allo sportello Apps Script con fetch, senza cookie: cosi' non conta quale
// account Google e' aperto nel browser.
var URL_SPORTELLO = 'https://script.google.com/macros/s/AKfycbxo7F2IxF3FACKdedIR9fzY5gmwPnf1j5L77NZJ4djBQflsh0Ghb4-WCgrpbAHnq1o7/exec';

function chiama(nome) {
  var argomenti = Array.prototype.slice.call(arguments, 1);
  return fetch(URL_SPORTELLO, {
    method: 'POST', credentials: 'omit', redirect: 'follow',
    body: JSON.stringify({ pagina: nome, argomenti: argomenti })
  }).then(function (r) {
    if (!r.ok) throw new Error('Il collegamento non ha risposto (' + r.status + '): riprova tra poco.');
    return r.json();
  }, function () {
    throw new Error('Collegamento non riuscito: controlla la connessione e riprova.');
  }).then(function (d) {
    if (d.ok) return d.risultato;
    var testo = String(d.error || 'errore').replace(/^Error:\s*/, '');
    if (testo.indexOf('ACCESSO_SCADUTO') >= 0) { mostraEntra(); testo = 'Accesso scaduto: chiedi un nuovo codice qui sopra.'; }
    throw new Error(testo);
  });
}

function messaggio(contenitore, tipo, testo) {
  var c = document.getElementById(contenitore);
  c.innerHTML = '';
  if (testo) c.appendChild(el('div', { classe: 'messaggio ' + tipo, testo: testo }));
}

function data(ms) {
  var d = new Date(ms);
  return d.toLocaleDateString('it-IT') + ' ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}

// ------------------------------------------------------------------ avvio

function mostraEntra() {
  ['nuova', 'elenco', 'caricamento'].forEach(function (id) { document.getElementById(id).classList.add('nascosto'); });
  document.getElementById('entra').classList.remove('nascosto');
}

if (!CHIAVE) erroreAvvio(new Error('Link incompleto: usa il link personale che ti ha mandato Luciano.'));
else chiama('pStatoAccesso', K).then(function (s) {
  if (s.ok) return avvio();
  document.getElementById('email-mascherata').textContent = s.email;
  mostraEntra();
  if (s.codiceInAttesa) {
    // Pagina ricaricata dopo aver chiesto il codice: la casella resta disponibile.
    document.getElementById('chiedi-codice').classList.add('nascosto');
    document.getElementById('campo-codice').classList.remove('nascosto');
    messaggio('esito-entra', 'info', 'Ti ho già mandato un codice: scrivilo qui sotto, oppure chiedine un altro.');
  }
}).catch(erroreAvvio);

function chiediCodice() {
  var b = document.getElementById('chiedi-codice');
  b.disabled = true;
  messaggio('esito-entra', 'info', 'Mando il codice…');
  chiama('pInviaCodice', K).then(function (r) {
    messaggio('esito-entra', 'ok', 'Codice mandato a ' + r.email + '. Vale 10 minuti.');
    b.classList.add('nascosto');
    document.getElementById('campo-codice').classList.remove('nascosto');
    document.getElementById('codice').focus();
  }).catch(function (err) { messaggio('esito-entra', 'errore', err.message); })
    .then(function () { b.disabled = false; });
}
document.getElementById('chiedi-codice').addEventListener('click', chiediCodice);
document.getElementById('rimanda').addEventListener('click', chiediCodice);
document.getElementById('entra-con-codice').addEventListener('click', entra);
document.getElementById('codice').addEventListener('keydown', function (e) { if (e.key === 'Enter') entra(); });

function entra() {
  var b = document.getElementById('entra-con-codice');
  b.disabled = true;
  chiama('pVerificaCodice', K, document.getElementById('codice').value).then(function (r) {
    K.t = r.t;
    salvaAccesso(r.t);
    messaggio('esito-entra', '', '');
    document.getElementById('entra').classList.add('nascosto');
    document.getElementById('caricamento').classList.remove('nascosto');
    return avvio();
  }).catch(function (err) { messaggio('esito-entra', 'errore', err.message); })
    .then(function () { b.disabled = false; });
}

function erroreAvvio(err) {
  document.getElementById('caricamento').className = 'messaggio errore';
  document.getElementById('caricamento').textContent = err.message;
}

function avvio() {
 return chiama('pAvvio', K).then(function (d) {
  DATI = d;
  document.getElementById('saluto').textContent = 'Ciao ' + d.firma + ' · ' + d.cliente;
  var s = document.getElementById('progetto');
  s.innerHTML = '';
  d.progetti.forEach(function (p) { s.appendChild(el('option', { value: p.id, testo: p.nome })); });
  s.appendChild(el('option', { value: NUOVO, testo: '+ Apri un nuovo progetto' }));
  ARCHIVIATI = {};
  if (d.archiviati && d.archiviati.length) {
    var gruppo = el('optgroup', { label: 'Progetti archiviati' });
    d.archiviati.forEach(function (p) {
      ARCHIVIATI[p.id] = p.nome;
      gruppo.appendChild(el('option', { value: p.id, testo: p.nome + ' (archiviato)' }));
    });
    s.appendChild(gruppo);
  }
  var ultimo = null;
  try { ultimo = localStorage.getItem('progetto'); } catch (e) {}
  if (ultimo && (d.progetti.some(function (p) { return p.id === ultimo; }) || ARCHIVIATI[ultimo])) s.value = ultimo;
  document.getElementById('caricamento').classList.add('nascosto');
  document.getElementById('nuova').classList.remove('nascosto');
  document.getElementById('elenco').classList.remove('nascosto');
  cambiaProgetto();
 }).catch(erroreAvvio);
}

document.getElementById('progetto').addEventListener('change', cambiaProgetto);
document.getElementById('aggiorna').addEventListener('click', caricaElenco);
document.getElementById('invia').addEventListener('click', invia);
document.getElementById('archivia').addEventListener('click', archiviaORiattiva);
document.getElementById('f-fonti').addEventListener('change', function () {
  // Il browser sostituisce la scelta precedente: qui invece i file nuovi si aggiungono a quelli già scelti.
  var campo = this;
  Array.prototype.forEach.call(campo.files, function (f) {
    var doppio = FONTI.some(function (g) { return g.name === f.name && g.size === f.size && g.lastModified === f.lastModified; });
    if (!doppio) FONTI.push(f);
  });
  campo.value = '';
  AVVISO_FILE_DATO = false;
  mostraFonti();
});
document.getElementById('testo').addEventListener('input', function () { AVVISO_FILE_DATO = false; });

function dimensione(byte) {
  if (byte >= 1024 * 1024) return (byte / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
  return Math.max(1, Math.round(byte / 1024)) + ' KB';
}

function mostraFonti() {
  var box = document.getElementById('elenco-fonti');
  box.innerHTML = '';
  if (!FONTI.length) return;
  var totale = 0;
  box.appendChild(el('div', { testo: FONTI.length === 1 ? 'File scelto:' : FONTI.length + ' file scelti:' }));
  FONTI.forEach(function (f, i) {
    totale += f.size;
    box.appendChild(el('div', null, [
      '• ' + f.name + ' (' + dimensione(f.size) + ') ',
      el('button', { classe: 'piccolo', type: 'button', testo: 'togli', click: function () { FONTI.splice(i, 1); mostraFonti(); } })
    ]));
  });
  box.appendChild(el('div', { classe: 'nota-invio', testo: 'Puoi aggiungere altri file scegliendoli di nuovo. I file non sono ancora caricati: partono quando premi «Invia richiesta».' }));
  // Circa 1 MB ogni 2 secondi: solo un ordine di grandezza per chi carica file pesanti.
  if (totale > 20 * 1024 * 1024) {
    box.appendChild(el('div', { testo: 'Totale ' + dimensione(totale) + ': il caricamento può richiedere qualche minuto. Non chiudere la pagina finché non compare «Richiesta inviata».' }));
  }
}

function progettoScelto() { return document.getElementById('progetto').value; }

function cambiaProgetto() {
  var nuovo = progettoScelto() === NUOVO;
  var archiviato = !!ARCHIVIATI[progettoScelto()];
  document.getElementById('campi-progetto').classList.toggle('nascosto', nuovo || archiviato);
  document.getElementById('campi-nuovo').classList.toggle('nascosto', !nuovo);
  document.getElementById('invia').classList.toggle('nascosto', archiviato);
  document.getElementById('nota-archiviato').classList.toggle('nascosto', !archiviato);
  document.getElementById('azioni-progetto').classList.add('nascosto');
  messaggio('esito-archivia', '', '');
  messaggio('esito-invio', '', '');
  if (!nuovo) { try { localStorage.setItem('progetto', progettoScelto()); } catch (e) {} }
  caricaElenco();
}

// ------------------------------------------------------------------ richieste e file

// Finché c'è una richiesta in coda o in lavorazione, la pagina si aggiorna da sola ogni minuto
// (solo con la scheda in primo piano). Se non cambia niente non ridisegna, così non chiude ciò che
// si sta leggendo.
var AUTO_TIMER = null;
var AUTO_IMPRONTA = '';
var IN_CORSO = { attesa: 1, coda: 1, lavoro: 1 };

function impronta(p) {
  return JSON.stringify(p.richieste.map(function (q) { return [q.numero, q.stato.testo, q.risposte.length]; })) +
    JSON.stringify(p.file.map(function (g) { return g.elementi.length; }));
}

function programmaAggiornamento(p) {
  clearTimeout(AUTO_TIMER);
  var inCorso = p.richieste.some(function (q) { return IN_CORSO[q.stato.codice]; });
  var nota = document.getElementById('nota-aggiornamento');
  var ora = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  nota.textContent = inCorso ? 'Stato aggiornato alle ' + ora + ': la pagina si aggiorna da sola ogni minuto.' : '';
  if (inCorso) AUTO_TIMER = setTimeout(aggiornaDaSolo, 60000);
}

function aggiornaDaSolo() {
  if (document.visibilityState !== 'visible') { AUTO_TIMER = 'in-attesa'; return; }
  var id = progettoScelto() === NUOVO ? DATI.radiceId : progettoScelto();
  chiama('pProgetto', K, id).then(function (p) {
    var adesso = progettoScelto() === NUOVO ? DATI.radiceId : progettoScelto();
    if (adesso !== id) return;   // nel frattempo è stato scelto un altro progetto
    if (impronta(p) !== AUTO_IMPRONTA) disegnaElenco(p); else programmaAggiornamento(p);
  }).catch(function () { AUTO_TIMER = setTimeout(aggiornaDaSolo, 60000); });
}

document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible' && AUTO_TIMER === 'in-attesa') aggiornaDaSolo();
});

function caricaElenco() {
  var id = progettoScelto() === NUOVO ? DATI.radiceId : progettoScelto();
  var r = document.getElementById('richieste');
  var f = document.getElementById('file');
  clearTimeout(AUTO_TIMER);
  r.innerHTML = '';
  f.innerHTML = '';
  r.appendChild(el('div', { classe: 'messaggio info', testo: 'Leggo le richieste…' }));
  chiama('pProgetto', K, id).then(function (p) {
    if ((progettoScelto() === NUOVO ? DATI.radiceId : progettoScelto()) !== id) return;
    disegnaElenco(p);
  }).catch(function (err) {
    r.innerHTML = '';
    r.appendChild(el('div', { classe: 'messaggio errore', testo: err.message }));
  });
}

function disegnaElenco(p) {
    var r = document.getElementById('richieste');
    var f = document.getElementById('file');
    f.innerHTML = '';
    AUTO_IMPRONTA = impronta(p);
    document.getElementById('titolo-elenco').textContent = p.generali ? 'Richieste generali (nuovi progetti)' : 'Richieste e risposte — ' + p.nome;
    r.innerHTML = '';
    if (!p.richieste.length) r.appendChild(el('p', { classe: 'aiuto', testo: 'Ancora nessuna richiesta.' }));
    p.richieste.forEach(function (q, i) { r.appendChild(disegnaRichiesta(q, i === 0)); });
    p.file.forEach(function (gruppo) { f.appendChild(disegnaCartella(gruppo)); });
    preparaArchivia(p);
    programmaAggiornamento(p);
}

function disegnaRichiesta(q, aperta) {
  var box = el('div', { classe: 'richiesta' }, [
    el('div', { classe: 'testa' }, [
      el('span', { testo: q.numero ? 'Richiesta ' + q.numero : q.titolo }),
      el('span', { classe: 'stato ' + q.stato.codice, testo: q.stato.testo })
    ])
  ]);
  var testo = el('details', aperta ? { open: '' } : null, [
    el('summary', { testo: 'Cosa è stato chiesto' }),
    el('div', { classe: 'testo-richiesta', testo: q.testo.replace(/\n?PRONTA\s*$/i, '').trim() })
  ]);
  box.appendChild(testo);
  if (q.risposte.length) {
    var r = el('div', { classe: 'risposta' });
    var lista = null;
    q.risposte.forEach(function (b) {
      if (b.tipo !== 'voce') lista = null;
      if (b.tipo === 'titolo') r.appendChild(el('h3', { testo: testoDi(b) }));
      else if (b.tipo === 'sottotitolo') r.appendChild(el('p', null, [el('strong', null, pezzi(b))]));
      else if (b.tipo !== 'tabella' && conFile(b)) { lista = null; schedeFile(b).forEach(function (x) { r.appendChild(x); }); }
      else if (b.tipo === 'voce') {
        if (!lista) { lista = el('ul'); r.appendChild(lista); }
        lista.appendChild(el('li', null, pezzi(b)));
      } else if (b.tipo === 'tabella') {
        var t = el('table');
        b.righe.forEach(function (riga) { t.appendChild(el('tr', null, riga.map(function (c) { return el('td', { testo: c }); }))); });
        r.appendChild(el('div', { classe: 'tabella' }, [t]));
      } else r.appendChild(el('p', null, pezzi(b)));
    });
    box.appendChild(el('details', aperta ? { open: '' } : null, [el('summary', { testo: 'Risposta' }), r]));
  }
  return box;
}

function testoDi(b) { return (b.parti || []).map(function (p) { return p.t; }).join(''); }

function pezzi(b) {
  var out = [];
  (b.parti || []).forEach(function (p) {
    if (p.fileId) {
      out.push(el('strong', { testo: p.t }));
      pulsantiFile(p.fileId, p.fileTipo, p.fileNome).forEach(function (x) { out.push(x); });
    } else if (p.link) {
      out.push(el('a', { href: p.link, target: '_blank', rel: 'noopener', testo: p.t }));
    } else out.push(p.t);
  });
  return out;
}

function conFile(b) { return (b.parti || []).some(function (p) { return p.fileId; }); }

// Ogni file prodotto in una scheda a sé: tipo, nome, pulsanti. Il testo fuori dal link
// (es. "– 12 domande") resta sotto il nome.
function schedeFile(b) {
  var altro = (b.parti || []).filter(function (p) { return !p.fileId; }).map(function (p) { return p.t; })
    .join('').replace(/^[\s:–—-]+|[\s:–—-]+$/g, '');
  return (b.parti || []).filter(function (p) { return p.fileId; }).map(function (p) {
    var tipo = tipoDocumento(p.fileNome || p.t);
    return el('div', { classe: 'scheda-file ' + tipo.classe }, [
      el('div', { classe: 'info' }, [
        el('div', { classe: 'etichetta', testo: tipo.testo }),
        el('div', { classe: 'nome', testo: p.fileNome || p.t }),
        altro ? el('div', { classe: 'data', testo: altro }) : null
      ]),
      el('div', { classe: 'pulsanti' }, pulsantiFile(p.fileId, p.fileTipo, p.fileNome || p.t))
    ]);
  });
}

function tipoDocumento(nome) {
  if (/domande.*ufficio.?tecnico/i.test(nome)) return { classe: 'tecnico', testo: 'Domande per l\'ufficio tecnico' };
  if (/domande.*redazione/i.test(nome)) return { classe: 'redazione', testo: 'Domande per la redazione' };
  if (/annotat/i.test(nome)) return { classe: 'lavoro', testo: 'Bozza con le correzioni annotate' };
  if (/verifica|correzion/i.test(nome)) return { classe: 'lavoro', testo: 'Correzioni' };
  if (/bozza|convers|format/i.test(nome)) return { classe: 'lavoro', testo: 'Documento convertito' };
  return { classe: 'lavoro', testo: 'Documento' };
}

// Google Doc: si apre in Google Docs (serve un account Google con accesso alla cartella) o si
// scarica in PDF; il Word resta solo per i file di domande, per chi risponde senza account Google.
function pulsantiFile(id, tipo, nome) {
  if (tipo === 'doc') {
    var p = [
      el('a', { classe: 'pulsante piccolo', href: 'https://docs.google.com/document/d/' + id + '/edit', target: '_blank', rel: 'noopener', testo: 'Apri Google Doc' }),
      el('button', { classe: 'piccolo', testo: 'PDF', click: function (e) { scarica(e.target, id, 'pdf'); } })
    ];
    if (/domande/i.test(nome || '')) p.push(el('button', { classe: 'piccolo', testo: 'Word', click: function (e) { scarica(e.target, id, 'docx'); } }));
    return p;
  }
  if (tipo === 'foglio') return [el('button', { classe: 'piccolo', testo: 'Excel', click: function (e) { scarica(e.target, id, 'xlsx'); } })];
  return [el('button', { classe: 'piccolo', testo: 'Scarica', click: function (e) { scarica(e.target, id, ''); } })];
}

function disegnaCartella(g) {
  var box = el('div', null, [el('h3', { testo: g.cartella })]);
  if (!g.elementi.length) box.appendChild(el('p', { classe: 'aiuto', testo: 'Vuota.' }));
  g.elementi.forEach(function (f) {
    box.appendChild(el('div', { classe: 'file' }, [
      el('div', null, [el('div', { testo: f.nome }), el('div', { classe: 'data', testo: data(f.modificato) })]),
      el('div', null, pulsantiFile(f.id, f.tipo, f.nome))
    ]));
  });
  return box;
}

function scarica(pulsante, id, formato) {
  var prima = pulsante.textContent;
  pulsante.disabled = true;
  pulsante.textContent = '…';
  chiama('pScarica', K, id, formato).then(function (r) {
    var b = atob(r.base64);
    var byte = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) byte[i] = b.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([byte], { type: r.mime }));
    var a = el('a', { href: url, download: r.nome });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 2000);
  }).catch(function (err) {
    alert(err.message);
  }).then(function () {
    pulsante.disabled = false;
    pulsante.textContent = prima;
  });
}

// ------------------------------------------------------------------ archiviare un progetto

function preparaArchivia(p) {
  var box = document.getElementById('azioni-progetto');
  if (p.generali) { box.classList.add('nascosto'); return; }
  var b = document.getElementById('archivia');
  b.dataset.conferma = '';
  b.dataset.azione = p.archiviato ? 'riattiva' : 'archivia';
  b.dataset.nome = p.nome;
  b.textContent = p.archiviato ? 'Riattiva il progetto' : 'Archivia il progetto';
  document.getElementById('aiuto-archivia').textContent = p.archiviato
    ? 'Il progetto torna tra quelli attivi e puoi di nuovo inviare richieste.'
    : 'Quando il lavoro è finito: il progetto esce dall\'elenco e non viene più lavorato. I file restano e si possono sempre consultare tra i «Progetti archiviati»; puoi riattivarlo quando vuoi.';
  box.classList.remove('nascosto');
}

function archiviaORiattiva() {
  var b = document.getElementById('archivia');
  var archivia = b.dataset.azione === 'archivia';
  if (archivia && !b.dataset.conferma) {
    // Doppio clic voluto: niente finestre del browser, la conferma sta nel pulsante.
    b.dataset.conferma = '1';
    b.textContent = 'Confermi? Archivia «' + b.dataset.nome + '»';
    setTimeout(function () {
      if (b.dataset.conferma && !b.disabled) { b.dataset.conferma = ''; b.textContent = 'Archivia il progetto'; }
    }, 8000);
    return;
  }
  var id = progettoScelto();
  b.disabled = true;
  messaggio('esito-archivia', 'info', archivia ? 'Archivio il progetto…' : 'Riattivo il progetto…');
  chiama(archivia ? 'pArchivia' : 'pRiattiva', K, id).then(function (r) {
    if (archivia) { try { localStorage.removeItem('progetto'); } catch (e) {} }
    return avvio().then(function () {
      if (archivia) {
        messaggio('esito-invio', 'ok', 'Progetto «' + r.nome + '» archiviato. Lo trovi in fondo all\'elenco dei progetti, tra quelli archiviati.');
      } else {
        document.getElementById('progetto').value = id;
        try { localStorage.setItem('progetto', id); } catch (e) {}
        cambiaProgetto();
        messaggio('esito-invio', 'ok', 'Progetto «' + r.nome + '» di nuovo attivo.');
      }
    });
  }).catch(function (err) { messaggio('esito-archivia', 'errore', err.message); })
    .then(function () { b.disabled = false; });
}

// ------------------------------------------------------------------ invio

// Il testo parla di un file? Serve ad avvisare chi dimentica di sceglierlo (caso del 17/11/2026).
var PAROLE_FILE = /allegat|caricat|carico |in allegato|\bfile\b|\bpdf\b|excel|xlsx|\bword\b|docx|listino nuovo|nuovo listino|versione nuova/i;

function leggiPezzo(file, inizio, fine) {
  return new Promise(function (ok, ko) {
    var r = new FileReader();
    r.onload = function () { ok(String(r.result).split(',')[1] || ''); };
    r.onerror = function () { ko(new Error('Non riesco a leggere il file ' + file.name + '. Di solito succede se il file è aperto in un altro programma (per esempio Excel) o se è stato modificato dopo averlo scelto: chiudilo, sceglilo di nuovo e riprova. Se il file sta in una cartella di rete o su OneDrive, copialo prima sul desktop.')); };
    r.readAsDataURL(file.slice(inizio, fine));
  });
}

function caricaFile(progetto, file, tipo, avanzamento) {
  return chiama('pIniziaCaricamento', K, progetto, file.name, file.type, file.size, tipo).then(function (s) {
    var inizio = 0;
    function prossimo() {
      var fine = Math.min(inizio + PEZZO, file.size);
      avanzamento(Math.round(inizio / file.size * 100));
      return leggiPezzo(file, inizio, fine).then(function (b64) {
        return chiama('pCaricaPezzo', K, s.sessione, b64, inizio);
      }).then(function (r) {
        inizio = fine;
        if (r.fatto) return s.nome;
        if (inizio >= file.size) throw new Error('Caricamento di ' + file.name + ' non concluso: riprova.');
        return prossimo();
      });
    }
    return prossimo();
  });
}

function invia() {
  var pulsante = document.getElementById('invia');
  var progetto = progettoScelto();
  var testo, cartella, daCaricare = [];
  if (progetto === NUOVO) {
    var prodotto = document.getElementById('n-prodotto').value.trim();
    if (!prodotto) return messaggio('esito-invio', 'errore', 'Scrivi il nome del prodotto.');
    var note = document.getElementById('n-note').value.trim();
    testo = 'Apri un nuovo progetto.\nProdotto: ' + prodotto + '\nTipo di documento: ' + document.getElementById('n-tipo').value + (note ? '\nNote: ' + note : '');
    cartella = DATI.radiceId;
  } else {
    testo = document.getElementById('testo').value.trim();
    if (!testo) return messaggio('esito-invio', 'errore', 'Scrivi cosa vuoi che faccia.');
    cartella = progetto;
    FONTI.forEach(function (f) { daCaricare.push({ file: f, tipo: 'fonte' }); });
    if (!daCaricare.length && PAROLE_FILE.test(testo) && !AVVISO_FILE_DATO) {
      AVVISO_FILE_DATO = true;
      return messaggio('esito-invio', 'errore', 'Nel testo parli di un file, ma non ne hai scelto nessuno da caricare. Se il file serve, sceglilo in «Fonti». Se invece è già stato caricato prima, premi di nuovo «Invia richiesta».');
    }
  }
  AVVISO_FILE_DATO = false;
  pulsante.disabled = true;
  CARICAMENTO = daCaricare.length > 0;
  var caricati = [];
  var catena = Promise.resolve();
  daCaricare.forEach(function (x, i) {
    catena = catena.then(function () {
      return caricaFile(cartella, x.file, x.tipo, function (perc) {
        messaggio('esito-invio', 'info', 'Carico ' + x.file.name + ' (' + (i + 1) + ' di ' + daCaricare.length + '): ' + perc + '%');
      }).then(function (nome) { caricati.push(nome); });
    });
  });
  catena.then(function () {
    messaggio('esito-invio', 'info', 'Invio la richiesta…');
    return chiama('pInviaRichiesta', K, cartella, testo, caricati);
  }).then(function (r) {
    messaggio('esito-invio', 'ok', 'Richiesta ' + r.numero + ' inviata. Riceverai un\'email quando è pronta; di solito ci vuole meno di mezz\'ora.');
    ['testo', 'n-prodotto', 'n-note', 'f-fonti'].forEach(function (id) { document.getElementById(id).value = ''; });
    FONTI = [];
    mostraFonti();
    caricaElenco();
  }).catch(function (err) {
    var gia = caricati.length ? ' I file già caricati sono in 01-Fonti: ' + caricati.join(', ') + '. Per riprovare, non serve ricaricarli: citali nel testo.' : '';
    messaggio('esito-invio', 'errore', err.message + gia);
  }).then(function () { pulsante.disabled = false; CARICAMENTO = false; });
}
