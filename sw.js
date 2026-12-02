/* Magazzino — uso senza rete.
   Tiene sul dispositivo una copia dell'app (pagina, icone e librerie) così si può aprire e usare anche dove
   il segnale non arriva. I dati e le modifiche fatte offline li gestisce Firestore (vedi index.html).

   Regola importante per non restare mai su una versione vecchia: la pagina e i file dell'app vengono
   SEMPRE prima richiesti alla rete (se risponde entro 4 secondi); la copia salvata serve solo quando la
   rete manca o è troppo lenta. Cambiando questa stringa si svuota la vecchia copia. */
var CACHE = 'magazzino-rev14';

var LOCAL = ['./', 'index.html', 'firebase-config.js', 'manifest.webmanifest', 'favicon.svg', 'favicon-32.png',
             'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
var LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js'
];

self.addEventListener('install', function(e){
  e.waitUntil(caches.open(CACHE).then(function(cache){
    var jobs = LOCAL.map(function(u){
      return fetch(new Request(u, { cache: 'reload' })).then(function(r){ if (r.ok) return cache.put(u, r); }).catch(function(){});
    });
    // le librerie sono di altri siti: si salvano come risposta "opaca", che i tag <script> sanno usare
    LIBS.forEach(function(u){
      jobs.push(fetch(new Request(u, { mode: 'no-cors' })).then(function(r){ return cache.put(u, r); }).catch(function(){}));
    });
    return Promise.all(jobs);
  }).then(function(){ return self.skipWaiting(); }));
});

self.addEventListener('activate', function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});

function networkFirst(req){
  return new Promise(function(resolve){
    var done = false;
    function finish(res){ if (!done){ done = true; resolve(res); } }
    var timer = setTimeout(function(){
      // rete lenta: se ho una copia la uso subito, ma continuo ad aspettare la rete per aggiornarla
      caches.match(req, { ignoreSearch: true }).then(function(m){ if (m) finish(m); });
    }, 4000);
    fetch(req, { cache: 'no-store' }).then(function(res){
      clearTimeout(timer);
      if (res && res.ok){ var copy = res.clone(); caches.open(CACHE).then(function(c){ c.put(req, copy); }); }
      finish(res);
    }).catch(function(){
      clearTimeout(timer);
      caches.match(req, { ignoreSearch: true }).then(function(m){
        if (m) return finish(m);
        if (req.mode === 'navigate') return caches.match('index.html').then(function(p){ finish(p || Response.error()); });
        finish(Response.error());
      });
    });
  });
}

self.addEventListener('fetch', function(e){
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (LIBS.indexOf(req.url) !== -1){
    // librerie con versione nel nome: la copia salvata va sempre bene
    e.respondWith(caches.match(req.url).then(function(m){
      return m || fetch(req).then(function(res){ var copy = res.clone(); caches.open(CACHE).then(function(c){ c.put(req.url, copy); }); return res; });
    }));
    return;
  }
  if (url.origin === self.location.origin){
    e.respondWith(networkFirst(req));
  }
  // tutto il resto (il database Firestore, i font) passa senza intermediari
});
