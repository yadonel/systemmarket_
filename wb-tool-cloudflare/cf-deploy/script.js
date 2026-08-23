let competitorCount = 0;
const MAX_COMPETITORS = 4;
const productFilesData = [];
const competitorFilesData = {};
const compUrlManagers = {};
let productUrlManager = null;

function fileToBase64Resized(file, maxW) {
  maxW = maxW || 640;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
        const base64 = dataUrl.split(',')[1];
        const sizeKB = Math.round(base64.length * 3 / 4 / 1024);
        resolve({ dataUrl, base64, mediaType: 'image/jpeg', name: file.name, sizeKB });
      };
      img.onerror = () => reject(new Error('Не удалось прочитать файл «' + file.name + '» как изображение — возможно, файл повреждён или не является картинкой.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Не удалось прочитать файл «' + file.name + '».'));
    reader.readAsDataURL(file);
  });
}

const MAX_UPLOAD_MB = 20;

function checkRawFileSize(file, errEl) {
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
    errEl.textContent = 'Файл «' + file.name + '» (' + (Math.round(file.size / 1024 / 1024 * 10) / 10) + ' МБ) больше ' + MAX_UPLOAD_MB + ' МБ — выберите файл меньшего размера.';
    errEl.classList.add('show');
    return false;
  }
  return true;
}

function makeDropZone(zoneEl, inputEl) {
  if (!zoneEl || !inputEl) return;
  ['dragenter', 'dragover'].forEach(evt => zoneEl.addEventListener(evt, (e) => {
    e.preventDefault();
    zoneEl.classList.add('drag-active');
  }));
  ['dragleave', 'drop'].forEach(evt => zoneEl.addEventListener(evt, (e) => {
    e.preventDefault();
    zoneEl.classList.remove('drag-active');
  }));
  zoneEl.addEventListener('drop', (e) => {
    const files = e.dataTransfer && e.dataTransfer.files;
    if (files && files.length) {
      inputEl.files = files;
      inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
}

function renderFileThumb(container, dataArray, item) {
  const wrap = document.createElement('div');
  wrap.className = 'thumb-wrap';
  const img = document.createElement('img');
  img.src = item.dataUrl;
  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'thumb-remove';
  removeBtn.setAttribute('aria-label', 'Удалить фото');
  removeBtn.textContent = '\u00d7';
  removeBtn.addEventListener('click', () => {
    const i = dataArray.indexOf(item);
    if (i > -1) dataArray.splice(i, 1);
    wrap.remove();
    scheduleSave();
  });
  wrap.appendChild(img);
  wrap.appendChild(removeBtn);
  container.appendChild(wrap);
}

const MAX_SINGLE_FILE_KB = 2000;
const MAX_TOTAL_KB = 15000;

function checkPayloadSize(label, files) {
  const problems = [];
  let total = 0;
  (files || []).forEach(f => {
    total += f.sizeKB || 0;
    if (f.sizeKB > MAX_SINGLE_FILE_KB) {
      problems.push('«' + label + '» — файл «' + f.name + '» подозрительно большой (' + f.sizeKB + ' КБ). Попробуйте другое фото или файл меньшего размера.');
    }
  });
  if (total > MAX_TOTAL_KB) {
    problems.push('«' + label + '» — суммарный размер фото ' + (Math.round(total / 1024 * 10) / 10) + ' МБ, это много. Уберите часть фото или замените на файлы поменьше.');
  }
  return problems;
}

function addCompetitorBlock() {
  if (competitorCount >= MAX_COMPETITORS) return;
  competitorCount++;
  const idx = competitorCount;
  competitorFilesData[idx] = [];
  const div = document.createElement('div');
  div.className = 'competitor-block';
  div.id = 'competitor-' + idx;
  const linkTag = idx === 1 ? '<span class="tag req">(обязательно)</span>' : '<span class="tag opt">(необязательно)</span>';
  div.innerHTML =
    '<p class="comp-title">Конкурент ' + idx + '</p>' +
    '<div class="field"><label>Ссылка на карточку / артикул ' + linkTag + '</label><input type="text" id="compLink' + idx + '" placeholder="wildberries.ru/catalog/... или просто артикул">' +
    '<div class="field-err" id="err-compLink' + idx + '">Укажите ссылку/артикул — некорректно или пусто.</div></div>' +
    '<div class="filerow"><label>Фото из его карточки <span class="tag opt">(необязательно)</span></label>' +
    '<p class="step-sub" style="margin:0 0 8px;">Без фото разбор будет только по ссылке/артикулу — точнее с фото, но можно и без них.</p>' +
    '<div class="dropzone" id="compDropzone' + idx + '">' +
    '<label class="filebtn"><input type="file" id="compFiles' + idx + '" accept="image/*" multiple style="display:none"> Загрузить фото</label>' +
    '<p class="drop-hint">или перетащите файлы сюда</p>' +
    '<div class="thumbs" id="compThumbs' + idx + '"></div>' +
    '</div>' +
    '<div class="field-err" id="err-compFiles' + idx + '">Не удалось прочитать один из файлов — попробуйте jpg или png.</div>' +
    '<label style="display:block;margin-top:14px;">Или прямые ссылки на его фото <span class="tag opt">(необязательно)</span></label>' +
    '<div class="url-rows" id="compUrlRows' + idx + '"></div>' +
    '<button type="button" class="add-link" id="addCompUrl' + idx + '">+ добавить ссылку на фото</button>' +
    '<p class="step-sub" style="margin:8px 0 0;">Можно вставить сразу несколько ссылок в одно поле.</p>' +
    '<div class="field-err" id="err-compImgUrls' + idx + '">Одна из ссылок не похожа на прямой адрес изображения.</div></div>';
  document.getElementById('competitors').appendChild(div);

  document.getElementById('compFiles' + idx).addEventListener('change', async (e) => {
    const thumbs = document.getElementById('compThumbs' + idx);
    const errEl = document.getElementById('err-compFiles' + idx);
    errEl.classList.remove('show');
    for (const file of e.target.files) {
      if (!checkRawFileSize(file, errEl)) continue;
      try {
        const data = await fileToBase64Resized(file);
        competitorFilesData[idx].push(data);
        renderFileThumb(thumbs, competitorFilesData[idx], data);
      } catch (err) {
        errEl.classList.add('show');
      }
    }
    e.target.value = '';
    scheduleSave();
  });
  document.getElementById('compLink' + idx).addEventListener('input', (e) => {
    e.target.classList.remove('invalid');
    document.getElementById('err-compLink' + idx).classList.remove('show');
  });

  compUrlManagers[idx] = makeUrlRowManager('compUrlRows' + idx, 'addCompUrl' + idx, 'err-compImgUrls' + idx);
  makeDropZone(document.getElementById('compDropzone' + idx), document.getElementById('compFiles' + idx));

  if (competitorCount >= MAX_COMPETITORS) {
    document.getElementById('addCompetitor').disabled = true;
    document.getElementById('addCompetitor').textContent = 'максимум 4 конкурента';
  }
}

document.getElementById('addCompetitor').addEventListener('click', () => { addCompetitorBlock(); scheduleSave(); });
productUrlManager = makeUrlRowManager('productUrlRows', 'addProductUrl', 'err-productImgUrls');
makeDropZone(document.getElementById('productDropzone'), document.getElementById('productFiles'));

document.getElementById('productFiles').addEventListener('change', async (e) => {
  const thumbs = document.getElementById('productThumbs');
  const errEl = document.getElementById('err-productFiles');
  for (const file of e.target.files) {
    if (!checkRawFileSize(file, errEl)) continue;
    try {
      const data = await fileToBase64Resized(file);
      productFilesData.push(data);
      renderFileThumb(thumbs, productFilesData, data);
      errEl.classList.remove('show');
    } catch (err) {
      errEl.classList.add('show');
      errEl.textContent = 'Не удалось прочитать один из файлов — попробуйте jpg или png.';
    }
  }
  e.target.value = '';
  scheduleSave();
});

['productLink','chMaterial','chDiff'].forEach(id => {
  document.getElementById(id).addEventListener('input', (e) => {
    e.target.classList.remove('invalid');
    const errEl = document.getElementById('err-' + id);
    if (errEl) errEl.classList.remove('show');
  });
});

function isValidLinkOrArticle(value) {
  const v = (value || '').trim();
  if (!v) return false;
  if (/^https?:\/\//i.test(v)) return true;
  if (/^\d{5,15}$/.test(v)) return true;
  if (/[a-zA-Zа-яА-Я0-9\-]+\.[a-zA-Zа-я]{2,}/.test(v)) return true;
  return false;
}

function isValidImageUrl(value) {
  const v = (value || '').trim();
  if (!/^https?:\/\//i.test(v)) return false;
  return /\.(jpe?g|png|gif|webp)(\?.*)?$/i.test(v);
}

function classifyUrlProblem(value) {
  const v = (value || '').trim();
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) {
    return 'Это не похоже на ссылку — она должна начинаться с http:// или https://. Попробуйте вставить прямой адрес фото или просто загрузите файл кнопкой выше.';
  }
  if (!/\.(jpe?g|png|gif|webp)(\?.*)?$/i.test(v)) {
    return 'Похоже, это ссылка на страницу товара, а не на файл фото. Альтернативы: 1) вставьте адрес самого изображения — правый клик по фото → «Копировать адрес изображения»; 2) загрузите файл кнопкой выше.';
  }
  return null;
}

function makeUrlRowManager(containerId, addBtnId, errId) {
  const container = document.getElementById(containerId);
  const errEl = document.getElementById(errId);
  const brokenUrls = new Set();

  function addRow(value) {
    const wrap = document.createElement('div');
    wrap.className = 'url-row-wrap';
    wrap.innerHTML = '<div class="url-row">' +
      '<input type="text" class="url-input" placeholder="https://.../photo.jpg">' +
      '<img class="url-thumb">' +
      '<button type="button" class="url-remove" aria-label="Удалить ссылку">\u00d7</button>' +
      '</div><div class="url-row-err"></div>';
    const input = wrap.querySelector('.url-input');
    const thumb = wrap.querySelector('.url-thumb');
    const rowErr = wrap.querySelector('.url-row-err');
    if (value) input.value = value;

    function refreshThumb() {
      const v = input.value.trim();
      brokenUrls.delete(v);
      if (v && isValidImageUrl(v)) {
        thumb.src = v;
        thumb.style.display = 'block';
        thumb.onload = () => { brokenUrls.delete(v); };
        thumb.onerror = () => { thumb.style.display = 'none'; brokenUrls.add(v); };
      } else {
        thumb.style.display = 'none';
      }
    }

    function clearError() {
      input.classList.remove('invalid');
      rowErr.classList.remove('show');
      errEl.classList.remove('show');
    }

    function showRowError() {
      const problem = classifyUrlProblem(input.value);
      if (problem) {
        input.classList.add('invalid');
        rowErr.textContent = problem;
        rowErr.classList.add('show');
      }
    }

    input.addEventListener('input', () => { clearError(); refreshThumb(); });
    input.addEventListener('blur', showRowError);
    input.addEventListener('paste', (e) => {
      const text = (e.clipboardData || window.clipboardData).getData('text');
      const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
      if (lines.length > 1) {
        e.preventDefault();
        input.value = lines[0];
        refreshThumb();
        lines.slice(1).forEach(l => addRow(l));
      }
    });
    wrap.querySelector('.url-remove').addEventListener('click', () => { brokenUrls.delete(input.value.trim()); wrap.remove(); scheduleSave(); });

    container.appendChild(wrap);
    if (value) refreshThumb();
  }

  document.getElementById(addBtnId).addEventListener('click', () => addRow());
  addRow();

  return {
    getValues: () => Array.from(container.querySelectorAll('.url-input')).map(i => i.value.trim()).filter(Boolean),
    markInvalid: () => {
      container.querySelectorAll('.url-input').forEach(i => i.dispatchEvent(new Event('blur')));
    },
    getBrokenUrls: () => {
      const current = new Set(Array.from(container.querySelectorAll('.url-input')).map(i => i.value.trim()));
      return Array.from(brokenUrls).filter(u => current.has(u));
    },
    setValues: (urls) => {
      container.innerHTML = '';
      brokenUrls.clear();
      if (urls && urls.length) {
        urls.forEach(u => addRow(u));
      } else {
        addRow();
      }
    }
  };
}

function urlBlocks(urls) {
  return urls.map(u => ({ type: 'image', source: { type: 'url', url: u } }));
}

function setStatus(text, isErr) {
  const el = document.getElementById('status');
  el.innerHTML = isErr ? '<span class="err">' + text + '</span>' : text;
}

function showErrorList(errors) {
  const el = document.getElementById('status');
  el.innerHTML = '<div class="error-list"><p>Проверьте поля:</p><ul>' +
    errors.map(e => '<li>' + e.message + '</li>').join('') + '</ul></div>';
  errors.forEach(e => {
    const field = document.getElementById(e.id);
    if (field) field.classList.add('invalid');
    const errEl = document.getElementById('err-' + e.id);
    if (errEl) errEl.classList.add('show');
  });
  if (errors[0]) {
    const field = document.getElementById(errors[0].id);
    if (field) field.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function validateForm(ch, productLink, competitorsInput, productUrls) {
  const errors = [];
  if (!ch.material.trim()) errors.push({ id: 'chMaterial', message: '«Материал / состав» не заполнено' });
  if (!ch.diff.trim()) errors.push({ id: 'chDiff', message: '«Ключевая особенность» не заполнено' });
  if (!productFilesData.length && !productUrls.length) errors.push({ id: 'productFiles', message: 'Загрузите фото товара или вставьте прямые ссылки на фото' });
  productUrls.forEach(u => {
    const problem = classifyUrlProblem(u);
    if (problem) errors.push({ id: 'productImgUrls', message: 'Ссылка «' + u.slice(0,40) + '…» — ' + problem });
  });
  if (productLink.trim() && !isValidLinkOrArticle(productLink)) errors.push({ id: 'productLink', message: 'Ссылка на карточку товара выглядит некорректно' });

  const comp1Link = document.getElementById('compLink1') ? document.getElementById('compLink1').value : '';
  if (!comp1Link.trim()) errors.push({ id: 'compLink1', message: '«Конкурент 1» — не указана ссылка/артикул' });

  competitorsInput.forEach(c => {
    if (c.link && !isValidLinkOrArticle(c.link)) {
      errors.push({ id: 'compLink' + c.idx, message: '«Конкурент ' + c.idx + '» — ссылка/артикул выглядит некорректно' });
    }
    (c.urls || []).forEach(u => {
      const problem = classifyUrlProblem(u);
      if (problem) errors.push({ id: 'compImgUrls' + c.idx, message: '«Конкурент ' + c.idx + '», ссылка «' + u.slice(0,32) + '…» — ' + problem });
    });
  });

  // Известные нерабочие ссылки (уже не загрузились как превью)
  if (productUrlManager) {
    productUrlManager.getBrokenUrls().forEach(u => {
      errors.push({ id: 'productImgUrls', message: 'Товар: ссылка «' + u.slice(0,50) + '…» не загрузилась как изображение — проверьте её или замените на файл.' });
    });
  }
  competitorsInput.forEach(c => {
    if (compUrlManagers[c.idx]) {
      compUrlManagers[c.idx].getBrokenUrls().forEach(u => {
        errors.push({ id: 'compImgUrls' + c.idx, message: '«Конкурент ' + c.idx + '»: ссылка «' + u.slice(0,50) + '…» не загрузилась как изображение — проверьте её или замените на файл.' });
      });
    }
  });

  // Слишком большие/тяжёлые файлы
  checkPayloadSize('Товар', productFilesData).forEach(m => errors.push({ id: 'productFiles', message: m }));
  competitorsInput.forEach(c => {
    checkPayloadSize('Конкурент ' + c.idx, c.files).forEach(m => errors.push({ id: 'compFiles' + c.idx, message: m }));
  });

  return errors;
}

function stripFence(text) {
  return text.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
}

async function callClaude(systemPrompt, contentBlocks, tools) {
  let response;
  try {
    const body = {
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      system: systemPrompt,
      messages: [{ role: "user", content: contentBlocks }]
    };
    if (tools) body.tools = tools;
    response = await fetch("/api/claude", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch (networkErr) {
    const err = new Error('Запрос не дошёл до сервера (Failed to fetch). Часто причина — одно из фото: слишком большой файл, недоступная по ссылке картинка или битый файл. Попробуйте другой способ ввода фото: если использовали ссылку — загрузите файл, если файл — попробуйте прямую ссылку на изображение; либо уменьшите количество/размер фото и повторите.');
    err.raw = networkErr.message;
    throw err;
  }
  const data = await response.json();
  if (!response.ok || data.type === 'error') {
    const raw = (data.error && data.error.message) || 'неизвестная ошибка запроса';
    let friendly = raw;
    if (/could not process|invalid image|fetch.*image|download.*image|url.*image/i.test(raw)) {
      friendly = 'Не удалось загрузить одно из фото по ссылке — сервер не смог его скачать (ссылка недоступна извне или это не прямой файл изображения). Попробуйте вставить другую прямую ссылку на файл или загрузить фото файлом вместо ссылки.';
    }
    const err = new Error(friendly);
    err.raw = raw;
    throw err;
  }
  const text = (data.content || []).map(b => b.type === 'text' ? b.text : '').join('\n');
  const cleaned = stripFence(text);
  try {
    return JSON.parse(cleaned);
  } catch (e) {
    return { _raw: text };
  }
}

function imgBlocks(files) {
  return files.map(f => ({ type: 'image', source: { type: 'base64', media_type: f.mediaType, data: f.base64 } }));
}

function describeCallImages(files, urls) {
  const names = (files || []).map(f => '«' + f.name + '» (' + f.sizeKB + ' КБ)');
  const links = (urls || []).map(u => '«' + u.slice(0, 50) + '…»');
  return [...names, ...links];
}

async function withImageContext(promiseFn, files, urls) {
  try {
    return await promiseFn();
  } catch (e) {
    if (/Failed to fetch|запрос не дошёл/i.test(e.message)) {
      const list = describeCallImages(files, urls);
      if (list.length) {
        e.message = 'Запрос не дошёл до сервера. Похоже, дело в одном из этих фото: ' + list.join(', ') + '. Попробуйте убрать/заменить их по одному, либо для ссылок — загрузить файл вместо ссылки.';
      }
    }
    throw e;
  }
}

async function analyzeProduct(ch, link, files, urls) {
  const sys = "Ты арт-директор и e-commerce маркетолог, разрабатываешь ТЗ на инфографику карточки товара на маркетплейсе. Отвечай ТОЛЬКО валидным JSON, без markdown-обрамления, без преамбулы. Не придумывай характеристики, которых нет в предоставленных данных.";
  const blocks = [
    { type: 'text', text: 'Ссылка на товар: ' + (link || 'нет') + '\nМатериал/состав: ' + (ch.material || 'не указано') + '\nЦвет: ' + (ch.color || 'не указано') + '\nКлючевая особенность: ' + (ch.diff || 'не указано') + '\nЦелевая аудитория: ' + (ch.audience || 'не указано') + '\nДругие детали: ' + (ch.other || 'не указано') + '\n\nНа основе этого и приложенных фото товара верни JSON вида:\n{"productAnalysis": "3-5 подтверждённых фактов о товаре одной строкой через точку с запятой", "targetAudience": "1-2 предложения", "bigIdea": "короткая позиционирующая идея в 1 предложение, формата \'Х для Y\'", "listingConcept": "1-2 предложения о том, чем первая картинка должна выделяться среди типового листинга маркетплейса именно для этой категории товара"}' },
    ...imgBlocks(files),
    ...urlBlocks(urls)
  ];
  return withImageContext(() => callClaude(sys, blocks), files, urls);
}

async function analyzeCompetitor(idx, link, files, ch, urls) {
  const sys = "Ты арт-директор, анализируешь карточку конкурента на маркетплейсе по присланным фото, чтобы взять лучшее для карточки другого товара (не копируя дословно, только суть позы/света/приёма). Отвечай ТОЛЬКО валидным JSON, без markdown-обрамления.";
  const blocks = [
    { type: 'text', text: 'Это конкурент №' + idx + ', ссылка/артикул: ' + (link || 'не указан') + '. Наш товар для сравнения: материал ' + (ch.material||'-') + ', особенность: ' + (ch.diff||'-') + '. Приложенные фото — это фото конкурента (первое фото считай его главной обложкой, если их несколько). Верни JSON:\n{"strengths":"сильные стороны конкурента одной строкой через точку с запятой","weaknesses":"слабые стороны одной строкой через точку с запятой","slide1":{"kadr":"...","poza":"...","svet":"...","fon":"...","palette":"...","essence":"суть позы/настроения одним предложением, что переносим не копируя"},"poseNotes":[{"targetSlide":2,"note":"Референс: Конкурент '+idx+', фото N — что именно за поза и что перенести (1 предложение)"}]}\nПоле poseNotes — 0 до 2 записи, targetSlide — число от 2 до 8, где 2=Посадка/внешний вид,3=Главная функциональная особенность,4=Детали,5=Материал/тактильность,6=Сценарии использования,7=Снятие возражений,8=Финальное ощущение. Добавляй запись только если поза конкурента реально даёт что перенять для этого слайда.' },
    ...imgBlocks(files),
    ...urlBlocks(urls)
  ];
  return withImageContext(() => callClaude(sys, blocks), files, urls);
}

async function generateBaseSlides(ch, bigIdea) {
  const sys = "Ты копирайтер-маркетолог, пишешь короткие заголовки и тезисы для слайдов инфографики карточки товара. Тезисы — короткие теги в 2-4 слова, читаются за 2-3 секунды. Заголовки живые, без клише вроде 'высокое качество' или 'стильный дизайн'. Отвечай ТОЛЬКО валидным JSON.";
  const blocks = [{ type: 'text', text: 'Позиционирующая идея: ' + (bigIdea || '-') + '\nМатериал: ' + (ch.material||'-') + '\nОсобенность: ' + (ch.diff||'-') + '\nАудитория: ' + (ch.audience||'-') + '\nДругое: ' + (ch.other||'-') + '\n\nВерни JSON: {"slides":[{"num":2,"label":"Посадка/внешний вид","note":"1 предложение — визуальная идея кадра","headline":"...","tezisy":["...","..."]}, ...]} для num от 2 до 8: 2=Посадка/внешний вид, 3=Главная функциональная особенность, 4=Детали, 5=Материал/тактильность, 6=Сценарии использования, 7=Снятие возражений, 8=Финальное ощущение. Тезисы — массив из 2-4 коротких тегов.' }];
  return callClaude(sys, blocks);
}

function esc(s) { return (s || '').toString().replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }

function renderThumbs(files, urls) {
  let html = '';
  if (files && files.length) html += files.map(f => '<img src="' + f.dataUrl + '">').join('');
  if (urls && urls.length) html += urls.map(u => '<img src="' + u + '">').join('');
  return html ? '<div class="thumbs">' + html + '</div>' : '';
}

let lastRenderedHTML = '';

function render(productAnalysis, competitors, baseSlides, ch, productUrls) {
  const slideMeta = {
    2: 'Посадка / внешний вид', 3: 'Главная функциональная особенность', 4: 'Детали',
    5: 'Материал / тактильность', 6: 'Сценарии использования', 7: 'Снятие возражений', 8: 'Финальное ощущение'
  };

  let html = '<div class="doc-title">ТЗ на инфографику</div>';

  const audienceText = (ch.audience && ch.audience.trim()) ? ch.audience : productAnalysis.targetAudience;
  const audienceSrc = (ch.audience && ch.audience.trim()) ? '' : ' <span style="color:var(--ink-mute);font-size:12px;">(определено автоматически)</span>';
  html += '<div class="row"><div class="label">Анализ товара и ЦА</div><div class="content">' +
    '<p>' + esc(productAnalysis.productAnalysis) + '</p>' +
    '<p><b>Аудитория:</b> ' + esc(audienceText) + audienceSrc + '</p>' +
    '<p><b>Идея:</b> ' + esc(productAnalysis.bigIdea) + '</p></div></div>';

  html += '<div class="row"><div class="label">Фото и исходники</div><div class="content">' +
    ((productFilesData.length || productUrls.length) ? renderThumbs(productFilesData, productUrls) : '<p>не загружены</p>') + '</div></div>';

  html += '<div class="row"><div class="label">Концепция листинга</div><div class="content"><p>' + esc(productAnalysis.listingConcept) + '</p></div></div>';

  html += '<div class="section-tag">Конкуренты</div>';
  competitors.forEach(c => {
    if (c.error) {
      html += '<div class="row"><div class="label">Конкурент ' + c.idx + '<span class="sub">' + esc(c.link || '') + '</span></div><div class="content">' +
        '<div class="alt"><b>Не удалось разобрать этого конкурента</b>' + esc(c.error) + '</div></div></div>';
      return;
    }
    if (!c.data || c.data._raw) return;
    html += '<div class="row"><div class="label">Конкурент ' + c.idx + '<span class="sub">' + esc(c.link || '') + '</span></div><div class="content">' +
      '<div class="swot-cols"><div><div class="h">Сильные стороны</div><p>' + esc(c.data.strengths) + '</p></div>' +
      '<div><div class="h">Слабые стороны</div><p>' + esc(c.data.weaknesses) + '</p></div></div>' +
      renderThumbs(c.files, c.urls) + '</div></div>';
  });

  html += '<div class="section-tag">Обложка — по вариантам</div>';
  competitors.forEach(c => {
    if (c.error || !c.data || c.data._raw || !c.data.slide1) return;
    const s1 = c.data.slide1;
    html += '<div class="row"><div class="label">Слайд 1 — Вариант ' + c.idx + '<span class="sub">Конкурент ' + c.idx + '</span></div><div class="content">' +
      '<p><b>Суть:</b> ' + esc(s1.essence) + '</p>' +
      '<p><b>Кадр:</b> ' + esc(s1.kadr) + '</p>' +
      '<p><b>Поза:</b> ' + esc(s1.poza) + '</p>' +
      '<p><b>Свет:</b> ' + esc(s1.svet) + '</p>' +
      '<p><b>Фон:</b> ' + esc(s1.fon) + '</p>' +
      '<p><b>Палитра:</b> ' + esc(s1.palette) + '</p>' +
      renderThumbs(c.files.slice(0,1), c.urls ? c.urls.slice(0,1) : []) + '</div></div>';
  });

  html += '<div class="section-tag">Слайды воронки</div>';
  const slides = (baseSlides.slides || []).sort((a,b) => a.num - b.num);
  slides.forEach(s => {
    let refs = '';
    competitors.forEach(c => {
      if (!c.data || !c.data.poseNotes) return;
      c.data.poseNotes.filter(p => p.targetSlide === s.num).forEach(p => {
        refs += '<div class="ref">' + esc(p.note) + '</div>';
      });
    });
    html += '<div class="row"><div class="label">' + s.num + ' страница<span class="sub">' + esc(s.label || slideMeta[s.num] || '') + '</span></div><div class="content">' +
      '<p>' + esc(s.note) + '</p>' + refs +
      '<div class="headline">' + esc(s.headline) + '</div>' +
      '<ul>' + (s.tezisy || []).map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' +
      '</div></div>';
  });

  const material = ch.material ? esc(ch.material) : 'см. характеристики';
  html += '<div class="row"><div class="label">Обязательно на листинге</div><div class="content"><p>Указать бренд. Шрифты — читаемые, крупные на мобильном превью. Материал/состав (' + material + ') — можно вынести на слайд с деталями. Цветовая гамма — отличающаяся от типовой заливки конкурентов на первом слайде.</p></div></div>';

  html += '<div class="row"><div class="label">Как будет выглядеть на выдаче</div><div class="content"><p>Смоделировать, как обложка карточки будет смотреться в сетке поиска рядом с загруженными конкурентами — и как наш вариант выделяется на их фоне.</p></div></div>';

  document.getElementById('result').innerHTML = html;
  lastRenderedHTML = html;

  html += '<div class="download-row"><button class="secondary" id="downloadBtn">Скачать как .doc</button></div>';
  document.getElementById('result').innerHTML = html;
  document.getElementById('downloadBtn').addEventListener('click', downloadDoc);
}

function downloadDoc() {
  const wrapper = "<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>" +
    "<head><meta charset='utf-8'><title>ТЗ</title></head><body style=\"font-family:Calibri,sans-serif;\">" + lastRenderedHTML + "</body></html>";
  const blob = new Blob(['\ufeff', wrapper], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'ТЗ.doc';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

document.getElementById('generateBtn').addEventListener('click', async () => {
  const ch = {
    material: document.getElementById('chMaterial').value,
    color: document.getElementById('chColor').value,
    diff: document.getElementById('chDiff').value,
    audience: document.getElementById('chAudience').value,
    other: document.getElementById('chOther').value
  };
  const productLink = document.getElementById('productLink').value;
  const productUrls = productUrlManager ? productUrlManager.getValues() : [];

  document.querySelectorAll('.invalid').forEach(el => el.classList.remove('invalid'));
  document.querySelectorAll('.field-err.show').forEach(el => el.classList.remove('show'));

  const competitorsInput = [];
  for (let i = 1; i <= competitorCount; i++) {
    const linkEl = document.getElementById('compLink' + i);
    if (!linkEl) continue;
    const link = linkEl.value;
    const files = competitorFilesData[i] || [];
    const urls = compUrlManagers[i] ? compUrlManagers[i].getValues() : [];
    if (link || files.length || urls.length) competitorsInput.push({ idx: i, link, files, urls });
  }

  const errors = validateForm(ch, productLink, competitorsInput, productUrls);
  if (errors.length) {
    showErrorList(errors);
    if (productUrlManager) productUrlManager.markInvalid();
    Object.values(compUrlManagers).forEach(m => m && m.markInvalid());
    return;
  }

  document.getElementById('generateBtn').disabled = true;
  document.getElementById('result').innerHTML = '';

  try {
    setStatus('Анализирую товар…');
    const productPromise = analyzeProduct(ch, productLink, productFilesData, productUrls);

    setStatus('Собираю базовые слайды воронки…');
    const slidesPromise = generateBaseSlides(ch, ch.diff);

    const competitorPromises = competitorsInput.map(c =>
      analyzeCompetitor(c.idx, c.link, c.files, ch, c.urls)
        .then(data => ({ ...c, data }))
        .catch(err => ({ ...c, error: err.message }))
    );

    setStatus('Разбираю конкурентов (' + competitorsInput.length + ')…');
    const [productResult, slidesResult, ...competitors] = await Promise.allSettled([productPromise, slidesPromise, ...competitorPromises]);

    if (productResult.status === 'rejected') {
      setStatus('Не получилось проанализировать товар: ' + productResult.reason.message, true);
      return;
    }
    if (slidesResult.status === 'rejected') {
      setStatus('Не получилось собрать слайды воронки: ' + slidesResult.reason.message, true);
      return;
    }

    const productAnalysis = productResult.value;
    const baseSlides = slidesResult.value;
    const competitorsSettled = competitors.map(r => r.value);

    const failedCompetitors = competitorsSettled.filter(c => c.error);
    if (productAnalysis._raw || baseSlides._raw) {
      setStatus('Модель вернула не совсем то, что ожидалось — попробуйте собрать ещё раз.', true);
    } else if (failedCompetitors.length) {
      setStatus('Готово, но ' + failedCompetitors.length + ' конкурент(а) не удалось разобрать — подробности в самом ТЗ ниже.', true);
    } else {
      setStatus('Готово.');
    }

    render(productAnalysis, competitorsSettled, baseSlides, ch, productUrls);
  } catch (e) {
    setStatus('Не получилось собрать ТЗ: ' + e.message, true);
  } finally {
    document.getElementById('generateBtn').disabled = false;
  }
});

// --- Сохранение и восстановление состояния формы между обновлениями страницы ---

function collectState() {
  const ch = {
    material: document.getElementById('chMaterial').value,
    color: document.getElementById('chColor').value,
    diff: document.getElementById('chDiff').value,
    audience: document.getElementById('chAudience').value,
    other: document.getElementById('chOther').value
  };
  const competitors = [];
  for (let i = 1; i <= competitorCount; i++) {
    const linkEl = document.getElementById('compLink' + i);
    if (!linkEl) continue;
    competitors.push({
      idx: i,
      link: linkEl.value,
      files: competitorFilesData[i] || [],
      urls: compUrlManagers[i] ? compUrlManagers[i].getValues() : []
    });
  }
  return {
    productLink: document.getElementById('productLink').value,
    ch,
    productFilesData,
    productUrls: productUrlManager ? productUrlManager.getValues() : [],
    competitors,
    seoOurTitle: document.getElementById('seoOurTitle') ? document.getElementById('seoOurTitle').value : '',
    seoCompetitors: collectSeoCompetitors(),
    activeTab: document.getElementById('tabBtnSeo') && document.getElementById('tabBtnSeo').classList.contains('active') ? 'seo' : 'competitors'
  };
}

let saveTimer = null;
function scheduleSave() {
  if (!window.storage) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveState, 600);
}

async function saveState() {
  if (!window.storage) return;
  const state = collectState();
  try {
    const result = await window.storage.set('form-state', JSON.stringify(state), false);
    if (!result) throw new Error('save failed');
  } catch (e) {
    // Слишком большой объём (много/тяжёлые фото) — сохраняем без файлов, хотя бы текст и ссылки не потеряются
    try {
      const light = {
        ...state,
        productFilesData: [],
        competitors: state.competitors.map(c => ({ ...c, files: [] }))
      };
      await window.storage.set('form-state', JSON.stringify(light), false);
    } catch (e2) {
      // сохранение недоступно — просто продолжаем без него
    }
  }
}

async function restoreState() {
  if (!window.storage) return false;
  let saved;
  try {
    const result = await window.storage.get('form-state', false);
    if (!result || !result.value) return false;
    saved = JSON.parse(result.value);
  } catch (e) {
    return false;
  }
  if (!saved) return false;

  document.getElementById('productLink').value = saved.productLink || '';
  document.getElementById('chMaterial').value = (saved.ch && saved.ch.material) || '';
  document.getElementById('chColor').value = (saved.ch && saved.ch.color) || '';
  document.getElementById('chDiff').value = (saved.ch && saved.ch.diff) || '';
  document.getElementById('chAudience').value = (saved.ch && saved.ch.audience) || '';
  document.getElementById('chOther').value = (saved.ch && saved.ch.other) || '';

  (saved.productFilesData || []).forEach(item => {
    productFilesData.push(item);
    renderFileThumb(document.getElementById('productThumbs'), productFilesData, item);
  });

  if (productUrlManager) productUrlManager.setValues(saved.productUrls || []);

  const comps = (saved.competitors && saved.competitors.length) ? saved.competitors : [{ link: '', files: [], urls: [] }];
  comps.forEach((c) => {
    addCompetitorBlock();
    const idx = competitorCount;
    const linkEl = document.getElementById('compLink' + idx);
    if (linkEl) linkEl.value = c.link || '';
    (c.files || []).forEach(item => {
      competitorFilesData[idx].push(item);
      renderFileThumb(document.getElementById('compThumbs' + idx), competitorFilesData[idx], item);
    });
    if (compUrlManagers[idx]) compUrlManagers[idx].setValues(c.urls || []);
  });

  if (document.getElementById('seoOurTitle')) document.getElementById('seoOurTitle').value = saved.seoOurTitle || '';
  if (saved.seoCompetitors && saved.seoCompetitors.length) {
    saved.seoCompetitors.forEach(c => {
      const titleEl = document.getElementById('seoCompTitle' + c.idx);
      const descEl = document.getElementById('seoCompDesc' + c.idx);
      if (titleEl) titleEl.value = c.title || '';
      if (descEl) descEl.value = c.desc || '';
    });
  }
  if (saved.activeTab === 'seo' && typeof switchTab === 'function') switchTab('seo');

  return true;
}

const TAB_IDS = {
  competitors: { btn: 'tabBtnCompetitors', content: 'tabCompetitors' },
  seo: { btn: 'tabBtnSeo', content: 'tabSeo' },
  traffic: { btn: 'tabBtnTraffic', content: 'tabTraffic' }
};
function switchTab(tab) {
  Object.keys(TAB_IDS).forEach(key => {
    const isActive = key === tab;
    document.getElementById(TAB_IDS[key].btn).classList.toggle('active', isActive);
    document.getElementById(TAB_IDS[key].content).classList.toggle('active', isActive);
  });
}
document.getElementById('tabBtnCompetitors').addEventListener('click', () => { switchTab('competitors'); scheduleSave(); });
document.getElementById('tabBtnSeo').addEventListener('click', () => { switchTab('seo'); scheduleSave(); });
document.getElementById('tabBtnTraffic').addEventListener('click', () => { switchTab('traffic'); scheduleSave(); });

function setSeoStatus(text, isErr) {
  const el = document.getElementById('seoStatus');
  el.innerHTML = isErr ? '<span class="err">' + text + '</span>' : text;
}

// --- Блок 2: заголовки и описания конкурентов (4 статичных карточки) ---
function buildSeoCompetitorBlocks() {
  const container = document.getElementById('seoCompetitors');
  for (let i = 1; i <= 4; i++) {
    const tag = i === 1 ? '<span class="tag req">(обязательно)</span>' : '<span class="tag opt">(необязательно)</span>';
    const div = document.createElement('div');
    div.className = 'competitor-block';
    div.innerHTML =
      '<p class="comp-title">Конкурент ' + i + '</p>' +
      '<div class="field"><label>Заголовок ' + tag + '</label><input type="text" id="seoCompTitle' + i + '" placeholder="заголовок карточки конкурента"></div>' +
      '<div class="field"><label>Описание <span class="tag opt">(необязательно)</span></label><textarea id="seoCompDesc' + i + '" placeholder="описание карточки конкурента"></textarea></div>';
    container.appendChild(div);
  }
}
buildSeoCompetitorBlocks();

// --- Вкладка «Трафик и конверсии»: разбор отчёта «Сравнение карточек» ---

function parseDuration(str) {
  if (typeof str !== 'string') return null;
  const m = str.match(/(\d+)\s*д\s*(-?\d+)\s*ч/);
  if (!m) return null;
  return parseInt(m[1], 10) * 24 + parseInt(m[2], 10);
}

function toNum(v) {
  if (v === null || v === undefined || v === '-' || v === '') return null;
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? null : n;
}

const FUNNEL_METRICS = [
  { name: 'Рейтинг карточки', dir: 'higher' },
  { name: 'Рейтинг по отзывам', dir: 'higher' },
  { name: 'Количество отзывов', dir: 'higher' },
  { name: 'Медианная цена покупателя, ₽', dir: 'neutral' },
  { name: 'Среднее время доставки', dir: 'lower', duration: true },
  { name: 'Средняя позиция', dir: 'lower' },
  { name: 'Показы', dir: 'higher' },
  { name: 'Переход в карточку, шт', dir: 'higher' },
  { name: 'CTR', dir: 'higher' },
  { name: 'Добавления в корзину, шт', dir: 'higher' },
  { name: 'Конверсия в корзину, %', dir: 'higher' },
  { name: 'Заказы, шт', dir: 'higher' },
  { name: 'Конверсия в заказ, %', dir: 'higher' },
  { name: 'Выкупы, шт', dir: 'higher' },
  { name: 'Процент выкупа', dir: 'higher' },
  { name: 'Отмены, шт', dir: 'lower' },
];

function findArticleColumns(headerRow) {
  const map = {};
  (headerRow || []).forEach((h, i) => {
    if (typeof h === 'string') {
      const m = h.match(/^Артикул WB (\d+)$/);
      if (m) map[m[1]] = i;
    }
  });
  return map;
}

function parseGeneralInfo(rows) {
  const articles = [];
  (rows || []).forEach(r => {
    if (r && typeof r[0] === 'string' && /^Выбранная номенклатура \d+$/.test(r[0])) {
      articles.push(String(r[1]));
    }
  });
  return articles;
}

function parseIndicators(rows, articleIds) {
  // rows[0] = заголовок отчёта (title), rows[1] = настоящие заголовки колонок, rows[2+] = данные
  const header = (rows && rows[1]) || [];
  const colMap = findArticleColumns(header);
  const metrics = {};
  for (let i = 2; i < (rows || []).length; i++) {
    const row = rows[i];
    if (!row || !row[0]) continue;
    const name = String(row[0]).trim();
    const values = {};
    articleIds.forEach(id => {
      const col = colMap[id];
      values[id] = col !== undefined ? row[col] : null;
    });
    metrics[name] = values;
  }
  return metrics;
}

function parseQuerySheet(rows) {
  const out = [];
  for (let i = 2; i < (rows || []).length; i++) {
    const r = rows[i];
    if (!r || !r[0]) continue;
    out.push({
      query: r[0],
      count: toNum(r[1]) || 0,
      basketConv: toNum(r[3]),
      orderConv: toNum(r[5])
    });
  }
  return out;
}

function extractArticleFromTitle(text) {
  if (typeof text !== 'string') return null;
  const m = text.match(/по артикулу (\d+)/);
  return m ? m[1] : null;
}

function compareCell(ourVal, compVal, direction) {
  if (ourVal === null || compVal === null || direction === 'neutral') return { cls: 'neutral', diffAbs: null, diffPct: null };
  const diffAbs = compVal - ourVal;
  const diffPct = ourVal !== 0 ? (diffAbs / Math.abs(ourVal) * 100) : null;
  let cls = 'neutral';
  if (direction === 'higher') cls = ourVal > compVal ? 'better' : (ourVal < compVal ? 'worse' : 'neutral');
  else if (direction === 'lower') cls = ourVal < compVal ? 'better' : (ourVal > compVal ? 'worse' : 'neutral');
  return { cls, diffAbs, diffPct };
}

let lastTrafficData = null;

function determineOurId(articleIds) {
  const link = document.getElementById('productLink') ? document.getElementById('productLink').value : '';
  const fromLink = extractArticleFromLink(link);
  if (fromLink && articleIds.indexOf(fromLink) !== -1) return { id: fromLink, source: 'link' };
  return { id: articleIds[0], source: 'fallback' };
}

function processTrafficWorkbook(wb) {
  const sheetRows = (name) => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null, raw: true });

  if (!wb.Sheets['Общая информация']) throw new Error('Не нашёл лист «Общая информация» — это не отчёт «Сравнение карточек»?');
  const articleIds = parseGeneralInfo(sheetRows('Общая информация'));
  if (!articleIds.length) throw new Error('Не нашёл артикулы в листе «Общая информация».');

  const metrics = wb.Sheets['Показатели'] ? parseIndicators(sheetRows('Показатели'), articleIds) : {};

  const queryBySheetArticle = {};
  wb.SheetNames.forEach(name => {
    if (/Поисковые запросы по артик/i.test(name) && !/по всем/i.test(name)) {
      const rows = sheetRows(name);
      const articleId = extractArticleFromTitle(rows[0] && rows[0][0]);
      if (articleId) queryBySheetArticle[articleId] = parseQuerySheet(rows);
    }
  });

  return { articleIds, metrics, queryBySheetArticle };
}

const COMPETITOR_COLORS = ['#E0A45C', '#5CB89B', '#6FA3D6', '#C98FC4'];

function getBrand(metrics, id) {
  const row = metrics && metrics['Бренд'];
  return row && row[id] ? String(row[id]) : null;
}

function articleLabel(id, metrics) {
  const brand = getBrand(metrics, id);
  return id + (brand ? ' (' + brand + ')' : '');
}

function compColorDot(idx) {
  const color = COMPETITOR_COLORS[idx % COMPETITOR_COLORS.length];
  return '<span class="article-dot" style="background:' + color + '"></span>';
}

function aggregateStatus(metrics, ourId, compIds, metricNames) {
  let worseCount = 0, betterCount = 0, total = 0;
  metricNames.forEach(name => {
    const row = metrics[name];
    if (!row) return;
    const ourVal = toNum(row[ourId]);
    compIds.forEach(id => {
      const compVal = toNum(row[id]);
      const cmp = compareCell(ourVal, compVal, 'higher');
      if (cmp.cls === 'worse') worseCount++;
      else if (cmp.cls === 'better') betterCount++;
      if (cmp.cls !== 'neutral' || (ourVal !== null && compVal !== null)) total++;
    });
  });
  return { worseCount, betterCount, total, behind: worseCount > betterCount };
}

function findMissingQueries(queryBySheetArticle, ourId, compIds, metrics) {
  const ourMap = new Map();
  (queryBySheetArticle[ourId] || []).forEach(q => ourMap.set(String(q.query).toLowerCase().trim(), q.count || 0));
  const missing = new Map();
  compIds.forEach((id) => {
    (queryBySheetArticle[id] || []).forEach(q => {
      const key = String(q.query).toLowerCase().trim();
      const ourCount = ourMap.get(key) || 0;
      if ((q.count || 0) > 0 && ourCount < (q.count || 0) * 0.1) {
        const existing = missing.get(key) || { query: q.query, ourCount, maxCount: 0, sources: [] };
        existing.maxCount = Math.max(existing.maxCount, q.count || 0);
        existing.sources.push(articleLabel(id, metrics) + ': ' + (q.count || 0));
        missing.set(key, existing);
      }
    });
  });
  return Array.from(missing.values()).sort((a, b) => b.maxCount - a.maxCount).slice(0, 15);
}

function extractArticleFromLink(link) {
  if (!link) return null;
  const m = String(link).match(/catalog\/(\d+)/);
  if (m) return m[1];
  const trimmed = String(link).trim();
  return /^\d{5,15}$/.test(trimmed) ? trimmed : null;
}

function getTZCompetitorPhotosByArticle(articleId) {
  for (let i = 1; i <= competitorCount; i++) {
    const linkEl = document.getElementById('compLink' + i);
    if (!linkEl) continue;
    const art = extractArticleFromLink(linkEl.value);
    if (art === articleId) {
      return { files: competitorFilesData[i] || [], urls: compUrlManagers[i] ? compUrlManagers[i].getValues() : [], idx: i };
    }
  }
  return null;
}

async function fetchTextRecommendation(promptText) {
  const sys = "Ты консультант по продажам на Wildberries. Даёшь конкретные, практичные рекомендации, опираясь на актуальные практики — используй поиск в интернете, если это поможет дать более точный совет. 3-5 пунктов, коротко, по делу, без markdown-разметки и звёздочек, обычным текстом.";
  const blocks = [{ type: 'text', text: promptText }];
  const result = await callClaude(sys, blocks, [{ type: 'web_search_20250305', name: 'web_search' }]);
  return result._raw ? result._raw : (typeof result === 'string' ? result : JSON.stringify(result));
}

async function fetchBasketRecommendation(data) {
  const ourId = data.ourId;
  const compIds = data.articleIds.filter(id => id !== ourId);
  const ourFiles = productFilesData;
  const ourUrls = productUrlManager ? productUrlManager.getValues() : [];
  let matchedComp = null, matchedCompId = null;
  for (const id of compIds) {
    const found = getTZCompetitorPhotosByArticle(id);
    if (found && (found.files.length || found.urls.length)) { matchedComp = found; matchedCompId = id; break; }
  }
  const havePhotos = (ourFiles.length || ourUrls.length) || matchedComp;
  const sys = "Ты консультант по карточкам Wildberries. Даёшь конкретные, практичные рекомендации по повышению конверсии в корзину, опираясь на актуальные практики (используй поиск в интернете) и, если приложены фото, на визуальное сравнение карточек. 3-5 пунктов, коротко, по делу, без markdown-разметки и звёздочек, обычным текстом.";
  const textParts = ['Наша карточка на Wildberries отстаёт по конверсии в корзину от конкурентов.'];
  if (!havePhotos) {
    textParts.push('Фото не приложены — дай рекомендации как гипотезы на основе цифр и общих практик по категории женское бельё, и в конце явно укажи отдельным пунктом, что для более точного анализа нужно загрузить наши и конкурентные фото во вкладку «Составление ТЗ».');
  } else {
    textParts.push('Приложены фото нашей карточки' + (matchedComp ? ' и карточки конкурента (арт. ' + matchedCompId + ')' : '') + ' — сравни визуально, что может быть слабее, и дай рекомендации по факту увиденного, а не только общие.');
  }
  textParts.push('Дай 3-5 конкретных рекомендаций.');
  const blocks = [{ type: 'text', text: textParts.join(' ') }];
  if (havePhotos) {
    blocks.push(...imgBlocks(ourFiles), ...urlBlocks(ourUrls));
    if (matchedComp) blocks.push(...imgBlocks(matchedComp.files), ...urlBlocks(matchedComp.urls));
  }
  const result = await callClaude(sys, blocks, [{ type: 'web_search_20250305', name: 'web_search' }]);
  return result._raw ? result._raw : (typeof result === 'string' ? result : JSON.stringify(result));
}

function renderQueries(data) {
  const { metrics, queryBySheetArticle } = data;
  const ourId = data.ourId;
  const compIds = data.articleIds.filter(id => id !== ourId);
  let html = '';

  html += '<div class="field" style="margin-left:0;max-width:420px;">' +
    '<label>Какой артикул — наш? <span class="tag opt">' + (data.ourSource === 'link' ? 'определено по ссылке на товар' : (data.ourSource === 'manual' ? 'выбрано вручную' : 'не нашли по ссылке — выбран первый, проверь')) + '</span></label>' +
    '<select id="ourArticleSelect">' +
    data.articleIds.map(id => '<option value="' + id + '"' + (id === ourId ? ' selected' : '') + '>' + esc(articleLabel(id, metrics)) + '</option>').join('') +
    '</select></div>';

  html += '<div class="section-tag">Наши топ-5 запросов — ' + esc(articleLabel(ourId, metrics)) + '</div>';
  const ourQueries = (queryBySheetArticle[ourId] || []).slice().sort((a, b) => b.count - a.count).slice(0, 5);
  html += '<table class="traffic-table"><tr><th>Запрос</th><th class="num">Трафик</th><th class="num">Конв. в корзину</th><th class="num">Конв. в заказ</th></tr>';
  ourQueries.forEach(q => {
    html += '<tr class="highlight"><td>' + esc(q.query) + '</td><td class="num">' + q.count + '</td><td class="num">' + (q.basketConv != null ? q.basketConv + '%' : '-') + '</td><td class="num">' + (q.orderConv != null ? q.orderConv + '%' : '-') + '</td></tr>';
  });
  html += '</table>';

  html += '<div class="section-tag">Лучшие запросы конкурентов (частотность × конверсия в заказ)</div>';
  compIds.forEach((id, idx) => {
    const list = (queryBySheetArticle[id] || []).map(q => Object.assign({}, q, { score: q.count * ((q.orderConv || 0) / 100) })).sort((a, b) => b.score - a.score).slice(0, 10);
    html += '<p class="comp-col-head"><span class="article-chip">' + compColorDot(idx) + esc(articleLabel(id, metrics)) + '</span></p>';
    html += '<table class="traffic-table"><tr><th>Запрос</th><th class="num">Трафик</th><th class="num">Конв. в корзину</th><th class="num">Конв. в заказ</th></tr>';
    list.forEach(q => {
      html += '<tr><td>' + esc(q.query) + '</td><td class="num">' + q.count + '</td><td class="num">' + (q.basketConv != null ? q.basketConv + '%' : '-') + '</td><td class="num">' + (q.orderConv != null ? q.orderConv + '%' : '-') + '</td></tr>';
    });
    html += '</table>';
  });

  document.getElementById('trafficResultQueries').innerHTML = html;

  document.getElementById('ourArticleSelect').addEventListener('change', (e) => {
    lastTrafficData.ourId = e.target.value;
    lastTrafficData.ourSource = 'manual';
    renderAllTraffic(lastTrafficData);
  });
}

function renderComparison(data) {
  const { metrics } = data;
  const ourId = data.ourId;
  const compIds = data.articleIds.filter(id => id !== ourId);
  let html = '<table class="traffic-table"><tr><th>Показатель</th><th class="num">' + esc(articleLabel(ourId, metrics)) + '</th>';
  compIds.forEach((id, idx) => { html += '<th class="num"><span class="article-chip">' + compColorDot(idx) + esc(articleLabel(id, metrics)) + '</span></th>'; });
  html += '</tr>';
  FUNNEL_METRICS.forEach(m => {
    const row = metrics[m.name];
    if (!row) return;
    const ourRaw = row[ourId];
    const ourVal = m.duration ? parseDuration(ourRaw) : toNum(ourRaw);
    html += '<tr><td class="metric-name">' + esc(m.name) + '</td><td class="num">' + (ourRaw != null ? esc(String(ourRaw)) : '-') + '</td>';
    compIds.forEach(id => {
      const compRaw = row[id];
      const compVal = m.duration ? parseDuration(compRaw) : toNum(compRaw);
      const cmp = compareCell(ourVal, compVal, m.dir);
      const diffText = cmp.diffPct !== null ? (cmp.diffAbs >= 0 ? '+' : '') + Math.round(cmp.diffPct) + '%' : '';
      html += '<td class="num ' + cmp.cls + '">' + (compRaw != null ? esc(String(compRaw)) : '-') + (diffText ? ' <span class="diff-badge">' + diffText + '</span>' : '') + '</td>';
    });
    html += '</tr>';
  });
  html += '</table>';
  document.getElementById('trafficResultComparison').innerHTML = html;
}

async function renderRecommendations(data) {
  const container = document.getElementById('trafficResultRecommend');
  const { metrics, queryBySheetArticle } = data;
  const ourId = data.ourId;
  const compIds = data.articleIds.filter(id => id !== ourId);

  const trafficStatus = aggregateStatus(metrics, ourId, compIds, ['Показы', 'Переход в карточку, шт']);
  const basketStatus = aggregateStatus(metrics, ourId, compIds, ['Конверсия в корзину, %']);
  const orderStatus = aggregateStatus(metrics, ourId, compIds, ['Конверсия в заказ, %']);

  const tasks = [];

  if (trafficStatus.behind) {
    const missing = findMissingQueries(queryBySheetArticle, ourId, compIds, metrics);
    const missingHtml = missing.length
      ? '<table class="traffic-table"><tr><th>Запрос</th><th class="num">Наш трафик</th><th>Есть у</th></tr>' +
        missing.map(m => '<tr><td>' + esc(m.query) + '</td><td class="num">' + m.ourCount + '</td><td>' + esc(m.sources.join(', ')) + '</td></tr>').join('') +
        '</table>'
      : '<p class="step-sub">По конкретным запросам разрыва не нашлось — возможно, дело не в наборе запросов, а в общей видимости карточки (позиция, рейтинг).</p>';
    tasks.push({
      title: 'Трафик ниже конкурентов',
      extraHtml: missingHtml,
      run: () => fetchTextRecommendation('Наша карточка на Wildberries получает заметно меньше показов и переходов, чем у конкурентов в той же категории. Топ упущенных запросов: ' + missing.slice(0, 8).map(m => m.query).join(', ') + '. Дай короткие практичные рекомендации, как поднять видимость карточки в поиске WB по этим и похожим запросам (SEO карточки: заголовок, описание, характеристики — не платная реклама).')
    });
  }

  if (basketStatus.behind) {
    tasks.push({
      title: 'Конверсия в корзину ниже конкурентов',
      extraHtml: '',
      run: () => fetchBasketRecommendation(data)
    });
  }

  if (orderStatus.behind) {
    const priceRow = metrics['Медианная цена покупателя, ₽'] || {};
    const deliveryRow = metrics['Среднее время доставки'] || {};
    tasks.push({
      title: 'Конверсия в заказ ниже конкурентов',
      extraHtml: '',
      run: () => fetchTextRecommendation('Наша карточка на Wildberries: покупатели кладут товар в корзину, но реже оформляют заказ, чем у конкурентов. Наша медианная цена: ' + (priceRow[ourId] != null ? priceRow[ourId] : 'нет данных') + ' ₽, среднее время доставки: ' + (deliveryRow[ourId] || 'нет данных') + '. Дай короткие практичные рекомендации, как поднять конверсию из корзины в заказ на Wildberries.')
    });
  }

  if (!tasks.length) {
    container.innerHTML = '<div class="diagnosis-block positive">По трафику и конверсиям заметного отставания не нашлось — по этим показателям карточка не уступает конкурентам.</div>';
    return;
  }

  container.innerHTML = '<div class="status">Собираю рекомендации, ищу актуальные практики…</div>';

  const results = await Promise.all(tasks.map(async t => {
    try {
      const text = await t.run();
      return { title: t.title, extraHtml: t.extraHtml, text };
    } catch (e) {
      return { title: t.title, extraHtml: t.extraHtml, text: null, error: e.message };
    }
  }));

  let html = '<div class="section-tag">Где отстаём и что делать</div>';
  results.forEach(r => {
    html += '<div class="diagnosis-block"><b>' + esc(r.title) + '.</b></div>';
    if (r.extraHtml) html += r.extraHtml;
    if (r.text) {
      html += '<div class="diagnosis-block">' + esc(r.text).replace(/\n+/g, '<br>') + '</div>';
    } else {
      html += '<div class="diagnosis-block"><span class="err">Не удалось получить рекомендации: ' + esc(r.error || 'ошибка запроса') + '</span></div>';
    }
  });
  container.innerHTML = html;
}

function renderAllTraffic(data) {
  document.getElementById('trafficSubtabsNav').style.display = 'flex';
  renderQueries(data);
  renderComparison(data);
  renderRecommendations(data);
}

const TRAFFIC_SUBTAB_IDS = {
  queries: { btn: 'subtabBtnQueries', content: 'trafficResultQueries' },
  comparison: { btn: 'subtabBtnComparison', content: 'trafficResultComparison' },
  recommend: { btn: 'subtabBtnRecommend', content: 'trafficResultRecommend' }
};
function switchTrafficSubtab(tab) {
  Object.keys(TRAFFIC_SUBTAB_IDS).forEach(key => {
    const isActive = key === tab;
    document.getElementById(TRAFFIC_SUBTAB_IDS[key].btn).classList.toggle('active', isActive);
    document.getElementById(TRAFFIC_SUBTAB_IDS[key].content).classList.toggle('active', isActive);
  });
}
document.getElementById('subtabBtnQueries').addEventListener('click', () => switchTrafficSubtab('queries'));
document.getElementById('subtabBtnComparison').addEventListener('click', () => switchTrafficSubtab('comparison'));
document.getElementById('subtabBtnRecommend').addEventListener('click', () => switchTrafficSubtab('recommend'));

document.getElementById('trafficExcelFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  document.getElementById('trafficExcelFileName').textContent = 'Загружен: ' + file.name;
  document.getElementById('trafficStatus').textContent = 'Разбираю файл…';
  document.getElementById('trafficResultQueries').innerHTML = '';
  document.getElementById('trafficResultComparison').innerHTML = '';
  document.getElementById('trafficResultRecommend').innerHTML = '';
  try {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const data = processTrafficWorkbook(wb);
    const detected = determineOurId(data.articleIds);
    data.ourId = detected.id;
    data.ourSource = detected.source;
    lastTrafficData = data;
    renderAllTraffic(data);
    document.getElementById('trafficStatus').textContent = 'Готово.';
  } catch (err) {
    document.getElementById('trafficStatus').innerHTML = '<span class="err">Не удалось разобрать файл: ' + esc(err.message) + '. Проверьте, что это тот же формат отчёта «Сравнение карточек».</span>';
  }
});
makeDropZone(document.getElementById('trafficDropzone'), document.getElementById('trafficExcelFile'));


function collectSeoCompetitors() {
  const list = [];
  for (let i = 1; i <= 4; i++) {
    const titleEl = document.getElementById('seoCompTitle' + i);
    const descEl = document.getElementById('seoCompDesc' + i);
    if (!titleEl) continue;
    const title = titleEl.value.trim();
    const desc = descEl ? descEl.value.trim() : '';
    if (title || desc) list.push({ idx: i, title, desc });
  }
  return list;
}

async function generateSeo(ch, ourTitle, competitors) {
  const sys = "Ты SEO-специалист по карточкам Wildberries. Составляешь заголовок и описание на основе характеристик нашего товара и того, как оформлены карточки конкурентов, без переспама ключами, живым языком. Отвечай ТОЛЬКО валидным JSON, без markdown-обрамления.";
  const compText = competitors.length
    ? competitors.map(c => 'Конкурент ' + c.idx + ' — заголовок: ' + (c.title || 'не указан') + '; описание: ' + (c.desc || 'не указано')).join('\n')
    : 'не предоставлены';
  const blocks = [{ type: 'text', text:
    'Наш товар.\nТекущий заголовок (если уже опубликован, иначе можно игнорировать): ' + (ourTitle || 'не указан') +
    '\nМатериал: ' + (ch.material || '-') + '\nЦвет: ' + (ch.color || '-') + '\nКлючевая особенность: ' + (ch.diff || '-') + '\nЦелевая аудитория: ' + (ch.audience || '-') + '\nДругие детали: ' + (ch.other || '-') +
    '\n\nКонкуренты (заголовки и описания их карточек):\n' + compText +
    '\n\nВерни JSON: {"titles": ["вариант 1", "вариант 2", "вариант 3"], "description": "текст описания, 3-4 абзаца"}. Заголовки — до 100 символов, самая важная фраза в начале, не копируй формулировки конкурентов дословно. Если дан текущий заголовок — можно оттолкнуться от него, но не обязательно повторять. Описание — живым языком, без переспама ключами, вплетает характеристики нашего товара и отстраивается от конкурентов там, где это уместно.'
  }];
  return callClaude(sys, blocks);
}

function renderSeoResult(data) {
  let html = '';
  (data.titles || []).forEach(t => {
    html += '<div class="title-variant">' + esc(t) + '</div>';
  });
  if (data.description) {
    html += '<div class="section-tag">Описание</div><div class="desc-block">' + esc(data.description) + '</div>';
  }
  document.getElementById('seoResult').innerHTML = html;
}

document.getElementById('generateSeoBtn').addEventListener('click', async () => {
  const ch = {
    material: document.getElementById('chMaterial').value,
    color: document.getElementById('chColor').value,
    diff: document.getElementById('chDiff').value,
    audience: document.getElementById('chAudience').value,
    other: document.getElementById('chOther').value
  };
  if (!ch.material.trim() && !ch.diff.trim()) {
    setSeoStatus('Заполните характеристики товара во вкладке «Составление ТЗ» — материал или ключевую особенность.', true);
    return;
  }
  const competitors = collectSeoCompetitors();
  const comp1Title = document.getElementById('seoCompTitle1').value.trim();
  if (!comp1Title) {
    setSeoStatus('Заполните заголовок «Конкурент 1» — это обязательно.', true);
    document.getElementById('seoCompTitle1').classList.add('invalid');
    return;
  }

  document.getElementById('generateSeoBtn').disabled = true;
  document.getElementById('seoResult').innerHTML = '';
  setSeoStatus('Собираю заголовок и описание…');

  try {
    const ourTitle = document.getElementById('seoOurTitle').value.trim();
    const data = await generateSeo(ch, ourTitle, competitors);
    if (data._raw) {
      setSeoStatus('Модель вернула не совсем то, что ожидалось — попробуйте ещё раз.', true);
    } else {
      setSeoStatus('Готово.');
      renderSeoResult(data);
    }
  } catch (e) {
    setSeoStatus('Не получилось собрать: ' + e.message, true);
  } finally {
    document.getElementById('generateSeoBtn').disabled = false;
  }
});

(async function initPersistence() {
  const restored = await restoreState();
  if (!restored) {
    addCompetitorBlock();
  } else {
    setStatus('Черновик восстановлен с прошлого раза.');
    setTimeout(() => setStatus(''), 4000);
  }
  document.querySelector('.wrap').addEventListener('input', scheduleSave);
  document.querySelector('.wrap').addEventListener('change', scheduleSave);
})();