function createChapterPhotoGallery(onClose) {
  // Photos appear in list order. Add more entries to Friday as her birthday unfolds.
  const albums = {
    wednesday: [
      {file: 'panama-sign.webp', alt: 'Tal sitting beside the blue Panamá sign at the waterfront'}
    ],
    thursday: [
      {file: 'canal.webp', alt: 'Tal smiling above the Panama Canal locks'}
    ],
    friday: [
      {file: 'birthday-palms.webp', alt: 'A birthday view from a hammock beneath palm trees on the beach'}
    ]
  };
  const dialog = document.getElementById('chapter-gallery');
  const display = dialog.querySelector('.chapter-photo-display');
  const stage = dialog.querySelector('.chapter-photo-stage');
  const feedback = dialog.querySelector('.chapter-photo-feedback');
  const retry = dialog.querySelector('#chapter-photo-retry');
  const nav = dialog.querySelector('.chapter-photo-nav');
  const prev = dialog.querySelector('#chapter-photo-prev');
  const next = dialog.querySelector('#chapter-photo-next');
  const count = dialog.querySelector('#chapter-photo-count');
  const cards = document.querySelectorAll('.clue[data-chapter-photos]');
  let available, card, photos = [], requested = 0, generation = 0, swipe;

  async function show(index) {
    if (index < 0 || index >= photos.length) return;
    requested = index;
    const turn = ++generation;
    prev.disabled = index === 0;
    next.disabled = index === photos.length - 1;
    feedback.hidden = display.childElementCount > 0;
    feedback.querySelector('[role="status"]').textContent = 'Opening photo…';
    retry.hidden = true;
    const photo = photos[index];
    const img = new Image();
    img.alt = photo.alt;
    img.draggable = false;
    img.src = 'chapter-photos/' + photo.file;
    try {
      await img.decode();
    } catch {
      if (turn !== generation || !dialog.open) return;
      feedback.hidden = false;
      feedback.querySelector('[role="status"]').textContent = 'The photo couldn’t load.';
      retry.hidden = false;
      return;
    }
    if (turn !== generation || !dialog.open) return;
    // Start the flares on the same paint as the decoded photograph.
    const flares = document.getElementById('chapter-photo-flares').content.cloneNode(true);
    display.replaceChildren(img, flares);
    feedback.hidden = true;
    count.textContent = (index + 1) + ' of ' + photos.length;
  }

  function open(trigger) {
    if (!available || !albums[trigger.dataset.chapterPhotos]) return false;
    card = trigger;
    photos = albums[card.dataset.chapterPhotos];
    dialog.querySelector('#chapter-photo-day').textContent = card.querySelector('.tag').textContent;
    dialog.querySelector('#chapter-photo-title').textContent = card.querySelector('h3').textContent;
    dialog.querySelector('#chapter-photo-hint').textContent = card.querySelector('.hint').textContent;
    display.replaceChildren();
    count.textContent = '';
    nav.hidden = photos.length < 2;
    card.setAttribute('aria-expanded', 'true');
    card.classList.add('open');
    document.documentElement.classList.add('viewing-chapter');
    dialog.showModal();
    show(0);
    return true;
  }

  dialog.querySelector('#chapter-photo-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right ||
        event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open || !card) return;
    generation++;
    document.documentElement.classList.remove('viewing-chapter');
    display.replaceChildren();
    card.setAttribute('aria-expanded', 'false');
    card.classList.remove('open');
    card.focus({preventScroll:true});
    onClose(card);
    card = null;
    photos = [];
    swipe = null;
  });
  retry.addEventListener('click', () => show(requested));
  prev.addEventListener('click', () => show(requested - 1));
  next.addEventListener('click', () => show(requested + 1));
  dialog.addEventListener('keydown', event => {
    if (photos.length < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    show(requested + (event.key === 'ArrowRight' ? 1 : -1));
  });
  stage.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || photos.length < 2 || event.target.closest('button')) {
      swipe = null;
      return;
    }
    swipe = {id:event.pointerId, x:event.clientX, y:event.clientY};
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointercancel', () => { swipe = null; });
  stage.addEventListener('pointerup', event => {
    if (!swipe || swipe.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > 1.3 * Math.abs(dy)) show(requested + (dx < 0 ? 1 : -1));
  });
  function setAvailable(value) {
    if (available === value) return;
    available = value;
    for (const trigger of cards) {
      if (available) {
        trigger.setAttribute('aria-haspopup', 'dialog');
        trigger.setAttribute('aria-controls', dialog.id);
      } else {
        trigger.removeAttribute('aria-haspopup');
        trigger.removeAttribute('aria-controls');
      }
      trigger.querySelector('.prompt').textContent = available ? 'Open this chapter ✦' : 'Tap for your clue ✦';
    }
    if (!available && dialog.open) dialog.close();
  }
  return {open, setAvailable};
}
