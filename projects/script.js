const filters = document.querySelector('.filters');
const buttons = filters.querySelectorAll('button');
const entries = document.querySelectorAll('[data-topics]');

function filterProjects(topic) {
    let count = 0;
    for (const entry of entries) {
        entry.hidden = topic !== 'all' && !entry.dataset.topics.split(' ').includes(topic);
        if (!entry.hidden) count++;
    }
    for (const section of document.querySelectorAll('main section')) {
        section.hidden = !section.querySelector('[data-topics]:not([hidden])');
    }
    for (const button of buttons) {
        button.setAttribute('aria-pressed', button.dataset.filter === topic);
    }
    filters.querySelector('[role="status"]').textContent = count + ' projects';
}

for (const button of buttons) {
    button.addEventListener('click', () => filterProjects(button.dataset.filter));
}
filterProjects('all');
filters.hidden = false;
