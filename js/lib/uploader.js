// Componente de seleção de imagens com pré-visualização.
import { icon } from './icons.js';

export function createUploader(container, { multiple = true, max = 8 } = {}) {
  const files = [];
  const urls = new Map();

  container.innerHTML = `
    <input type="file" accept="image/*" ${multiple ? 'multiple' : ''} hidden>
    <div class="preview-grid" hidden></div>
    <button type="button" class="uploader">
      ${icon('camera')}
      <strong>Adicionar foto${multiple ? 's' : ''}</strong>
      <span>Toque para escolher da galeria ou câmera</span>
    </button>`;

  const input = container.querySelector('input');
  const grid = container.querySelector('.preview-grid');
  const trigger = container.querySelector('.uploader');

  trigger.addEventListener('click', () => input.click());

  input.addEventListener('change', () => {
    for (const f of input.files) {
      if (!f.type.startsWith('image/')) continue;
      if (files.length >= max) break;
      files.push(f);
    }
    input.value = '';
    renderGrid();
  });

  function renderGrid() {
    grid.hidden = files.length === 0;
    trigger.hidden = !multiple && files.length >= 1;
    grid.innerHTML = files.map((f, i) => {
      let url = urls.get(f);
      if (!url) { url = URL.createObjectURL(f); urls.set(f, url); }
      return `<div class="preview-thumb">
        <img src="${url}" alt="">
        <button type="button" class="remove" data-i="${i}" aria-label="Remover">${icon('x')}</button>
      </div>`;
    }).join('');
    grid.querySelectorAll('.remove').forEach((b) => b.addEventListener('click', () => {
      const f = files[Number(b.dataset.i)];
      const u = urls.get(f); if (u) { URL.revokeObjectURL(u); urls.delete(f); }
      files.splice(Number(b.dataset.i), 1);
      renderGrid();
    }));
  }

  return {
    getFiles: () => files.slice(),
    hasFiles: () => files.length > 0,
    destroy() { urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear(); },
  };
}
