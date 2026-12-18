(() => {
  const media = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  let choice;
  try {
    choice = localStorage.getItem('theme');
  } catch {}
  function paint() {
    const mode = ['dark', 'light'].includes(choice) ? choice : media.matches ? 'dark' : 'light';
    root.dataset.theme = mode;
    const toggle = document.getElementById('theme');
    if (toggle) {
      toggle.title = mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      toggle.setAttribute('aria-label', toggle.title);
    }
  }
  paint();
  media.addEventListener('change', paint);
  addEventListener('storage', (e) => {
    if (e.key === 'theme') {
      choice = e.newValue;
      paint();
    }
  });
  addEventListener('DOMContentLoaded', () => {
    paint();
    document.getElementById('theme').onclick = () => {
      choice = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('theme', choice);
      } catch {}
      paint();
      window.dispatchEvent(new Event('vb-theme'));
    };
    const projects = document.querySelector('.kd-family');
    document.addEventListener('click', (e) => {
      if (!projects.contains(e.target)) projects.open = false;
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && projects.open) {
        projects.open = false;
        projects.querySelector('summary').focus();
      }
      if (
        e.key !== '/' ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.target.closest('input,textarea,select,[contenteditable]') ||
        document.querySelector('dialog[open]')
      )
        return;
      const search = document.querySelector('main input[type="search"]');
      if (search?.offsetWidth) {
        e.preventDefault();
        search.focus();
        search.select();
      }
    });
  });
})();
