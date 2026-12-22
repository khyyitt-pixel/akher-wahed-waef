// recite.js — background recitation by الشيخ أسامة الواعظ.
// Nothing is hosted in this repo: every track streams from his official SoundCloud
// page through SoundCloud's own player widget, so the player stays visible and the
// audio stays on their side.

// Plain ordered array — add, remove or reorder lines here; no logic below needs to change.
// `track` is the soundcloud.com path after the domain.
export const RECITE_PLAYLIST = [
  // — what he asked for first, in his order —
  { title: 'عرف الحبيب مكانه فتدللا — بهاء الدين زهير', track: 'bitznclm0rtq/pbqmcnvbgade' },
  { title: 'لعينيك ما يلقى الفؤاد وما لقي — المتنبي', track: 'bitznclm0rtq/yu3rjnkobaue' },
  { title: 'دعوا الوشاة وما قالوا وما نقلوا — بهاء الدين زهير', track: 'bitznclm0rtq/fsa0rh5afkxv' },
  { title: 'نهاك عن الغواية ما نهاكا — بهاء الدين زهير', track: 'bitznclm0rtq/rupmm4q7nmbb' },
  { title: 'واعتزل ذكر الأغاني والغزل (لامية ابن الوردي)', track: 'bitznclm0rtq/nwx10yovbchy' },
  // — then the rest of his love and parting poems —
  { title: 'بان الخليط — جرير', track: 'bitznclm0rtq/0a5kuxko4gsq' },
  { title: 'عيون المها بين الرصافة والجسر — علي بن الجهم', track: 'bitznclm0rtq/loz53ee4klfq' },
  { title: 'على البان قمرية تسجع', track: 'bitznclm0rtq/xnzcrgk94bc8' },
  { title: 'أضحى التنائي بديلاً من تنائينا — ابن زيدون', track: 'bitznclm0rtq/5sdkwnybvnze' },
  { title: 'اليوم عهدكمُ فأين الموعدُ — المتنبي', track: 'bitznclm0rtq/ol5btd0tm6mq' },
  { title: 'سلام عليكم لا وفاء ولا عهد', track: 'bitznclm0rtq/xklg9efw6rsw' },
  { title: 'سكن الظلام — حافظ إبراهيم', track: 'bitznclm0rtq/fihu0ukfcuuv' },
  { title: 'تطاول ليلُك بالأثمُد — امرؤ القيس', track: 'bitznclm0rtq/wav-1' },
  { title: 'الدهر يفجع (البسامة) — ابن عبدون', track: 'bitznclm0rtq/faun8hemxmhq' },
];

const VOLUME = 22;              // low on purpose: sits under the gunfire
const STORE_KEY = 'aw.recite';  // '1' open + playing, '0' closed + quiet (remembered)

const API_SRC = 'https://w.soundcloud.com/player/api.js';

function trackUrl(track) {
  return 'https://w.soundcloud.com/player/?url=' + encodeURIComponent('https://soundcloud.com/' + track) +
    '&color=%23c8a24a&auto_play=false&hide_related=true&show_comments=false&show_user=true' +
    '&show_reposts=false&show_teaser=false&visual=false&download=false&buying=false&sharing=false';
}

export const Recite = (() => {
  let box = null, body = null, btn = null, frame = null, widget = null;
  let panel = null, listEl = null, nowEl = null, poemsBtn = null, fab = null;
  let apiState = 0;   // 0 not asked, 1 loading, 2 ready, 3 failed
  let idx = 0, wantPlay = false, ready = false, on = false;

  function remember() {
    try { localStorage.setItem(STORE_KEY, on ? '1' : '0'); } catch (e) {}
  }

  function paint() {
    if (!box || !btn) return;
    box.classList.toggle('open', on);
    btn.classList.toggle('off', !on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on ? 'إقفال الإلقاء' : 'تشغيل الإلقاء';
    // while a poem is playing there is always one obvious way back to the list
    if (fab) fab.classList.toggle('hide', !on);
  }

  function vol() {
    if (!widget) return;
    try { widget.setVolume(VOLUME); } catch (e) {}
  }

  function tryPlay() {
    if (!widget || !wantPlay) return;
    try { widget.play(); } catch (e) {}
    // a refused play() (autoplay policy) is retried once, silently
    setTimeout(() => {
      if (!widget || !wantPlay) return;
      try {
        widget.isPaused((paused) => {
          if (paused && wantPlay) { try { widget.play(); } catch (e) {} }
        });
      } catch (e) {}
    }, 900);
  }

  // advance by pointing the frame at the next track (a plain iframe load; no API call
  // that can stall) — the frame's load event re-binds the widget and READY restarts it
  function load(i) {
    idx = ((i % RECITE_PLAYLIST.length) + RECITE_PLAYLIST.length) % RECITE_PLAYLIST.length;
    paintList();
    if (!frame) return;
    try { frame.src = trackUrl(RECITE_PLAYLIST[idx].track); } catch (e) {}
  }

  function next() { load(idx + 1); }
  function prev() { load(idx - 1); }

  function jumpTo(i) {
    wantPlay = true;
    if (!on) { on = true; paint(); remember(); mount(); }
    load(i);
    if (ready) tryPlay();
  }

  function paintList() {
    if (nowEl) nowEl.textContent = RECITE_PLAYLIST[idx].title;
    if (!listEl) return;
    listEl.innerHTML = '';
    RECITE_PLAYLIST.forEach((p, i) => {
      const li = document.createElement('li');
      if (i === idx) li.className = 'on';
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = (i === idx ? '▸ ' : '') + p.title;
      b.addEventListener('click', (e) => { e.stopPropagation(); jumpTo(i); });
      li.appendChild(b);
      listEl.appendChild(li);
    });
    const cur = listEl.querySelector('li.on');
    if (cur && cur.scrollIntoView) { try { cur.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
  }

  function openPanel(open) {
    if (!panel) return;
    if (fab) fab.classList.toggle('hide', open || !on);
    panel.classList.toggle('hide', !open);
    if (poemsBtn) poemsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) paintList();
  }

  function bind() {
    const SC = window.SC;
    if (!frame || !SC || !SC.Widget) { apiState = 3; return; }
    apiState = 2;
    try {
      widget = SC.Widget(frame);
      widget.bind(SC.Widget.Events.READY, () => {
        ready = true;
        vol();
        if (wantPlay) tryPlay();
      });
      widget.bind(SC.Widget.Events.FINISH, () => next());
      widget.bind(SC.Widget.Events.PLAY, () => { vol(); });
    } catch (e) { widget = null; }
  }

  function loadApi() {
    if (window.SC && window.SC.Widget) { bind(); return; }
    if (apiState !== 0) return;
    apiState = 1;
    const s = document.createElement('script');
    s.src = API_SRC;
    s.async = true;
    s.onload = () => bind();
    s.onerror = () => { apiState = 3; };  // silent: the widget itself still plays by hand
    document.head.appendChild(s);
  }

  function mount() {
    if (frame || !body) return;
    frame = document.createElement('iframe');
    frame.id = 'reciteFrame';
    frame.setAttribute('allow', 'autoplay');
    frame.setAttribute('scrolling', 'no');
    frame.setAttribute('frameborder', 'no');
    frame.title = 'إلقاء الشيخ أسامة الواعظ';
    frame.src = trackUrl(RECITE_PLAYLIST[idx].track);
    frame.addEventListener('load', () => bind());
    body.appendChild(frame);
    loadApi();
  }

  function init() {
    box = document.getElementById('recite');
    body = document.getElementById('reciteBody');
    btn = document.getElementById('reciteBtn');
    panel = document.getElementById('poemPanel');
    listEl = document.getElementById('poemList');
    nowEl = document.getElementById('poemNow');
    poemsBtn = document.getElementById('poemsBtn');
    if (!box || !body || !btn) return;
    // always starts collapsed to its pill, whatever an earlier session chose
    on = false;
    paint();
    mount();
    paintList();
    // the pill shows or hides the player itself; the recitation keeps playing either
    // way, and the real pause button lives on the SoundCloud player inside the panel
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      on = !on;
      paint();
      remember();
      if (on) { mount(); wantPlay = true; if (ready) tryPlay(); }
    });
    if (poemsBtn) {
      poemsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openPanel(panel.classList.contains('hide'));
      });
    }
    // the list button that stays on screen the whole time a poem is playing
    fab = document.createElement('button');
    fab.id = 'poemFab';
    fab.className = 'hide';
    fab.type = 'button';
    fab.textContent = '♪ القصايد';
    fab.setAttribute('aria-label', 'ارجع لقايمة القصايد');
    ['pointerdown', 'touchstart', 'mousedown'].forEach((ev) =>
      fab.addEventListener(ev, (e) => e.stopPropagation()));
    fab.addEventListener('click', (e) => {
      e.stopPropagation();
      openPanel(panel.classList.contains('hide'));
    });
    (document.getElementById('stage') || document.body).appendChild(fab);
    const close = document.getElementById('poemClose');
    if (close) close.addEventListener('click', (e) => { e.stopPropagation(); openPanel(false); });
    const nx = document.getElementById('poemNext');
    const pv = document.getElementById('poemPrev');
    if (nx) nx.addEventListener('click', (e) => { e.stopPropagation(); next(); });
    if (pv) pv.addEventListener('click', (e) => { e.stopPropagation(); prev(); });
    // keep taps on the player from reaching the game's canvas/joystick
    ['pointerdown', 'touchstart', 'mousedown'].forEach((ev) =>
      box.addEventListener(ev, (e) => e.stopPropagation()));
  }

  // called from the first tap into the game: audio must be audible from that gesture
  function start() {
    wantPlay = true;
    mount();
    if (ready) tryPlay();
  }

  return { init, start, list: () => RECITE_PLAYLIST, currentIndex: () => idx, jumpTo, next, prev };
})();
