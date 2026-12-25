(() => {
  const project = document.getElementById('codex-profiles');
  if (!project) return;

  const choices = project.querySelectorAll('.cp-choices button');
  const dials = project.querySelectorAll('.cp-dial');
  choices.forEach((choice) => {
    choice.addEventListener('click', () => {
      choices.forEach((button) => button.setAttribute('aria-pressed', String(button === choice)));
      const values = [choice.dataset.short, choice.dataset.week];
      dials.forEach((dial, index) => {
        dial.querySelector('strong').textContent = values[index] + '%';
        dial.querySelector('circle:last-child').setAttribute('stroke-dashoffset', 100 - values[index]);
      });
    });
  });

  const preview = project.querySelector('dialog');
  if (!preview.showModal) return;
  const zoom = preview.querySelector('.cp-zoom');
  const viewport = preview.querySelector('.cp-viewport');
  zoom.addEventListener('click', (event) => {
    const enlarge = zoom.getAttribute('aria-pressed') !== 'true';
    const rect = zoom.getBoundingClientRect();
    const x = event.detail ? (event.clientX - rect.left) / rect.width : 0.5;
    const y = event.detail ? (event.clientY - rect.top) / rect.height : 0.5;
    zoom.setAttribute('aria-pressed', String(enlarge));
    viewport.scrollLeft = zoom.offsetWidth * x - viewport.clientWidth / 2;
    viewport.scrollTop = zoom.offsetHeight * y - viewport.clientHeight / 2;
  });
  preview.addEventListener('close', () => zoom.setAttribute('aria-pressed', 'false'));
  project.querySelector('.project-entry__link').addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    preview.showModal();
  });
  preview.addEventListener('click', (event) => {
    if (event.target === preview) preview.close();
  });
})();
