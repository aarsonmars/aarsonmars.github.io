const burger = document.querySelector('.burger');
const nav = document.querySelector('.nav-links');
const navLinks = document.querySelectorAll('.nav-links a');

// Mobile menu toggle
burger.addEventListener('click', () => {
    const expanded = burger.getAttribute('aria-expanded') === 'true';
    burger.setAttribute('aria-expanded', (!expanded).toString());
    nav.classList.toggle('nav-active');
    burger.classList.toggle('toggle');
});

// Close mobile nav when a link is clicked
nav.addEventListener('click', (e) => {
    if (e.target.tagName === 'A') {
        nav.classList.remove('nav-active');
        burger.classList.remove('toggle');
        burger.setAttribute('aria-expanded', 'false');
    }
});

document.addEventListener('click', (e) => {
    if (nav.classList.contains('nav-active') && !nav.contains(e.target) && !burger.contains(e.target)) {
        nav.classList.remove('nav-active');
        burger.classList.remove('toggle');
        burger.setAttribute('aria-expanded', 'false');
    }
});

// Scroll effects (shrink navbar + back-to-top visibility + progress bar)
window.addEventListener('scroll', () => {
    const navbar = document.querySelector('.navbar');
    const backToTopButton = document.querySelector('.back-to-top');
    const scrollProgress = document.getElementById('scrollProgress');
    const scrollY = window.scrollY;

    navbar.classList.toggle('scrolled', scrollY > 50);
    backToTopButton.classList.toggle('visible', scrollY > 300);

    // Scroll progress bar
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const scrollPercent = docHeight > 0 ? (scrollY / docHeight) * 100 : 0;
    if (scrollProgress) scrollProgress.style.width = scrollPercent + '%';
});

// Active link highlighting using IntersectionObserver
const sections = document.querySelectorAll('section[id]');
const navMap = {};
navLinks.forEach(link => {
    const hash = link.getAttribute('href');
    if (hash && hash.startsWith('#')) navMap[hash.substring(1)] = link; // map id -> link
});

const setActive = (id) => {
    if (!id || !navMap[id]) return;
    navLinks.forEach(a => a.classList.remove('active'));
    navMap[id].classList.add('active');
    // update aria-current
    navLinks.forEach(a => a.removeAttribute('aria-current'));
    navMap[id].setAttribute('aria-current', 'page');
};

function highlightSection() {
    const marker = window.innerHeight * 0.35;
    const current = Array.from(sections).reverse().find(section =>
        section.getBoundingClientRect().top <= marker
    );
    if (current && !navMap[current.id]?.classList.contains('active')) {
        setActive(current.id);
    }
}
window.addEventListener('scroll', highlightSection, { passive: true });
window.addEventListener('resize', highlightSection);
highlightSection();

document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('nav-active')) {
        burger.click();
        burger.focus();
    }
});
// Each heading is a station. The bus travels in document coordinates,
// while the fixed SVG shows only the part of the route currently in view.
(function initTransitMap() {
    const map = document.querySelector('.scroll-network');
    const headings = [...document.querySelectorAll('main section h2')];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const svg = (parent, tag, attrs) => {
        const node = document.createElementNS(map.namespaceURI, tag);
        for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
        parent.append(node);
        return node;
    };
    const route = svg(map, 'g', {});
    const defs = svg(map, 'defs', {});
    const fade = svg(defs, 'linearGradient', { id: 'road-fade', x2: '0%', y2: '100%' });
    svg(fade, 'stop', { offset: '0%', 'stop-color': 'white' });
    svg(fade, 'stop', { offset: '100%', 'stop-color': 'white', 'stop-opacity': 0 });
    const mask = svg(defs, 'mask', { id: 'road-reveal', maskUnits: 'userSpaceOnUse' });
    const reveal = svg(mask, 'rect', { width: '100%', fill: 'white' });
    const tip = svg(mask, 'rect', { width: '100%', fill: 'url(#road-fade)' });
    const road = svg(route, 'g', { mask: 'url(#road-reveal)' });
    const track = svg(road, 'path', { class: 'track' });
    const markings = svg(road, 'path', { class: 'markings' });
    const stops = headings.map(heading => ({
        heading,
        marker: svg(road, 'circle', { class: 'station', r: 5 })
    }));
    const bus = svg(route, 'g', { class: 'vehicle' });
    svg(bus, 'rect', { x: -6, y: -12, width: 12, height: 24, rx: 3 });
    svg(bus, 'path', { d: 'M-4 -8H4 M-4 6H4' });
    svg(bus, 'path', { class: 'lights', d: 'M-4 9h2 M2 9h2' });

    let start, bend;
    function measure() {
        const width = map.clientWidth;
        const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 96;
        const limit = document.documentElement.scrollHeight - innerHeight;
        const margin = Math.max(width <= 768 ? 11 : 20, (width - 1136) / 2);
        bend = Math.min(54, Math.max(1.5, margin * .48 - 7));
        start = { x: margin * .5 + 4, y: inset + 35, depart: 0 };
        let previous = start;
        let d = 'M' + start.x + ' ' + start.y;
        stops.forEach((stop, index) => {
            const bounds = stop.heading.getBoundingClientRect();
            const section = stop.heading.closest('section').getBoundingClientRect();
            stop.x = start.x + (index % 2 ? -bend : bend);
            stop.y = scrollY + bounds.top + (bounds.height - parseFloat(getComputedStyle(stop.heading).paddingBottom)) / 2;
            // Cover both the navigation anchor and the heading reaching the navbar.
            stop.arrive = Math.min(limit, scrollY + section.top - inset);
            stop.depart = Math.min(limit, scrollY + bounds.top - inset + 12);
            stop.marker.setAttribute('cx', stop.x);
            stop.marker.setAttribute('cy', stop.y);
            // Alternate the turn location so each section reveals a different stretch.
            const length = stop.y - previous.y;
            stop.turn = previous.y + length * (index % 2 ? .18 : .42);
            stop.run = Math.min(length * .36, 180);
            d += ' V' + stop.turn + ' C' + [previous.x, stop.turn + stop.run / 3,
                stop.x, stop.turn + 2 * stop.run / 3, stop.x, stop.turn + stop.run].join(' ') + ' V' + stop.y;
            previous = stop;
        });
        track.setAttribute('d', d);
        markings.setAttribute('d', d);
        mask.setAttribute('y', 0);
        mask.setAttribute('height', previous.y + 16);
        mask.setAttribute('x', 0);
        mask.setAttribute('width', width);
        tip.setAttribute('height', Math.min(120, innerHeight * .13));
        syncMap();
    }

    function syncMap() {
        if (!start || reduced.matches) return;
        const scroll = Math.max(0, scrollY);
        map.style.opacity = .68 * Math.min(1, scroll / 180);
        route.setAttribute('transform', 'translate(0 ' + -scroll + ')');
        let previous = start;
        for (const stop of stops) {
            if (scroll <= stop.depart || stop === stops.at(-1)) {
                const distance = Math.max(1, stop.arrive - previous.depart);
                const t = Math.min(1, Math.max(0, (scroll - previous.depart) / distance));
                const y = previous.y + (stop.y - previous.y) * t;
                const u = Math.min(1, Math.max(0, (y - stop.turn) / stop.run));
                const dx = stop.x - previous.x;
                const x = previous.x + dx * u * u * (3 - 2 * u);
                const angle = -Math.atan(6 * dx * u * (1 - u) / stop.run) * 180 / Math.PI;
                bus.setAttribute('transform', 'translate(' + x + ' ' + y + ') rotate(' + angle + ')');
                const fadeStart = y + Math.min(270, innerHeight * .3);
                reveal.setAttribute('height', fadeStart);
                tip.setAttribute('y', fadeStart);
                break;
            }
            previous = stop;
        }
    }

    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    headings.forEach(heading => observer.observe(heading.closest('section')));
    window.addEventListener('scroll', syncMap, { passive: true });
    window.addEventListener('resize', measure);
    window.addEventListener('pageshow', measure);
    reduced.addEventListener('change', measure);
    document.fonts.ready.then(measure);
})();

(function initContactForm() {
    const form = document.querySelector('.contact-form');
    if (!form) return;

    const submitButton = form.querySelector('button[type="submit"]');
    const status = form.querySelector('.contact-status');
    const buttonLabel = submitButton.innerHTML;

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        submitButton.disabled = true;
        form.setAttribute('aria-busy', 'true');
        status.classList.remove('error');
        status.textContent = 'Sending your message...';
        submitButton.textContent = 'Sending...';

        try {
            const response = await fetch(form.action, {
                method: form.method,
                body: new FormData(form),
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || 'Your message could not be sent. Please try again.');
            }

            form.reset();
            status.textContent = 'Thanks for reaching out! Your message has been sent.';
        } catch (error) {
            console.error('Contact form submission failed:', error);
            status.classList.add('error');
            status.textContent = error instanceof Error
                ? error.message
                : 'Your message could not be sent. Please try again.';
        } finally {
            submitButton.disabled = false;
            submitButton.innerHTML = buttonLabel;
            form.removeAttribute('aria-busy');
        }
    });
})();
