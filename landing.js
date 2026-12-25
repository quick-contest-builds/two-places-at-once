// The installation page has one job: get the app onto the device it is opened on.
const $ = (id) => document.getElementById(id);

// Some browsers put this page itself on the home screen. Opened from there, it goes straight to the app.
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) location.replace('app/');

const ua = navigator.userAgent;
const device = /android/i.test(ua) ? 'android' : /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1) ? 'iphone' : 'laptop';
const card = document.querySelector(`[data-for="${device}"]`);
card.classList.add('yours');
card.querySelector('h3').append(Object.assign(document.createElement('span'), { textContent: 'your device' }));

let offer = null; // the browser's own install box, where it has one
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; });
addEventListener('appinstalled', () => { offer = null; $('note').textContent = 'Installed. Open it from its icon.'; });

$('install').onclick = async () => {
  if (offer) {
    const o = offer; offer = null;
    o.prompt();
    if ((await o.userChoice).outcome !== 'accepted') $('note').textContent = 'Not installed. The steps below work at any time.';
    return;
  }
  $('note').textContent = 'Your browser adds it from its own menu. Here are the steps for your device.';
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
