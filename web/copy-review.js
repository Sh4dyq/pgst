// TODO(copy-cleanup): remove the marked optional/technical copy before final design.
// Markers do not change appearance or remove operational UI/error messages.
window.PANDEMONIUM_COPY_REVIEW = {
  status: 'remove-later',
  selectors: [
    '.sidebar-bottom p', '.sidebar-bottom .fan-tag', '.adult', '.footer > span',
    '.brand small', '.side-label', '.modal .eyebrow', '[data-action="help"]',
    '.hero > .eyebrow', '.hero > p', '.hero-bottom > span:not(.round)',
    '.section-heading .eyebrow', '.count-label', '.page-heading > .eyebrow',
    '.page-heading > p', '.first-vote', '.rail-note', '.session-mini > small',
    '.round-panel > p', '.round-panel > small', '.settings-panel > p',
    '.note', '#price-preview', '.host-controls > span',
  ],
  fragments: [
    'Фанатский бар к релизному стриму',
    '18+ · Только для совершеннолетних',
    'Один голос на аккаунт ChatGPT',
    'Это отдельный сайт. Twitch и сервис донатов пока не подключены.',
    'Оригинальные иллюстрации интерфейса появятся на следующем этапе.',
    'Голосуй за следующий коктейль.',
    'Донатные заказы ведущий добавляет вручную после проверки оплаты.',
    '«Выпито» одновременно обновляет журнал',
    'Рецептуры из рабочей карты:',
    'Текущая минимальная сумма.',
    'Добавляй после проверки поступления доната.',
    'Перед донатом согласуй заказ с ведущим.',
    'Для половины напитка укажи 0,5.',
  ],
};
window.markReviewCopy = function(root=document) {
  const review=window.PANDEMONIUM_COPY_REVIEW;
  const mark=(node,kind)=>{node.dataset.copyReview=review.status;node.dataset.copyReason=kind;};
  for(const node of root.querySelectorAll(review.selectors.join(',')))mark(node,'optional-copy');
  for(const node of root.querySelectorAll('p,small,span,.notice')) {
    if(review.fragments.some(fragment=>node.textContent.includes(fragment)))mark(node,'technical-or-explanatory-copy');
  }
};
