// Choosing which part of the grammar to practise: everything, one step, or one note.
import { inStudyOrder } from './categories.js';
import { el } from './dom.js';

/** `part` is a grammar step, the id of one note, or empty for everything. */
export const isInPart = ({ noteId, topic }, part) => !part || [noteId, topic].includes(part);

export function partSelect(questions, categories, selected, onchange) {
  const steps = inStudyOrder(categories.grammar, questions.map(({ topic }) => topic));
  const stepOptions = (step) => {
    const titles = new Map(questions.filter(({ topic }) => topic === step).map(({ noteId, title }) => [noteId, title]));
    return el('optgroup', { label: step }, el('option', { value: step }, `Whole step ${step}`),
      [...titles].map(([id, title]) => el('option', { value: id }, title)));
  };
  const select = el('select', { onchange }, el('option', { value: '' }, 'All my grammar'), steps.map(stepOptions));
  select.value = selected;
  return select;
}
