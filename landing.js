// The installation page has one job: get the app onto the device it is opened on.
const $ = (id) => document.getElementById(id);

// Some browsers put this page itself on the home screen. Opened from there, it goes straight to the app.
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) location.replace('app/');

const ua = navigator.userAgent;
const device = /android/i.test(ua) ? 'android' : /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1) ? 'iphone' : 'laptop';
const card = document.querySelector(`[data-for="${device}"]`);
card.classList.add('yours');
card.querySelector('h3').append(Object.assign(document.createElement('span'), { textContent: 'your device' }));

// The browser's own install box, where it has one. Chrome holds it back until someone has tapped the page and spent about
// half a minute on it, so a quick press can come too early. Then the button says so, and speaks up once the box is there.
let offer = null, early = false;
const note = (t) => { $('note').textContent = t; };
const again = Object.assign(document.createElement('button'), { textContent: 'Install the app', hidden: true });
const wait = Object.assign(document.createElement('p'), { textContent: 'Chrome and Edge offer their own install box after about half a minute on this page. When it is ready, a button appears here.', className: 'wait', hidden: true });
card.append(wait, again);
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); offer = e;
  if (early) { note('Ready now. Press Install the app.'); wait.hidden = true; again.hidden = false; }
});
addEventListener('appinstalled', () => { offer = null; early = false; wait.hidden = again.hidden = true; note('Installed. Open it from its icon.'); });

$('install').onclick = again.onclick = async () => {
  if (offer) {
    const o = offer; offer = null; early = false; wait.hidden = again.hidden = true;
    o.prompt();
    if ((await o.userChoice).outcome !== 'accepted') note('Not installed. The steps below work at any time.');
    return;
  }
  early = 'onbeforeinstallprompt' in window; wait.hidden = !early;
  note(early ? 'Your browser’s install box isn’t ready yet. The steps below work right now.' : 'Your browser adds it from its own menu. Here are the steps for your device.');
  $('how').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  $('how').focus({ preventScroll: true });
};

// The step clips load and play only while they are on screen. Someone who asked for less motion gets play buttons instead.
const clips = [...document.querySelectorAll('.clip')];
if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const v = document.querySelector('.loop'); v.autoplay = false; v.pause();
  [v, ...clips].forEach((x) => { x.controls = true; });
} else if ('IntersectionObserver' in window) {
  const seen = new IntersectionObserver((list) => list.forEach(({ target, isIntersecting }) => { if (isIntersecting) target.play().catch(() => { target.controls = true; }); else target.pause(); }), { threshold: 0.4 });
  clips.forEach((x) => seen.observe(x));
} else clips.forEach((x) => { x.controls = true; });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* the page works without it */ });
