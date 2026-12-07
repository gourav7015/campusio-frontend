/**
 * How much a person may type into a field when the form has not said otherwise. Every text box has a ceiling, so a pasted novel or a held-down key can
 * never reach the server (which keeps its own, tighter limit per field and answers with a plain message). A form that needs more or less sets `maxLength`.
 */
const TEXT_MAX = { text: 150, search: 100, email: 254, tel: 20, url: 300, password: 128 };
export const defaultMax = (type = 'text') => TEXT_MAX[type];
export const TEXTAREA_MAX = 2000;
