// A notification marketing sends to customers' phones (owner 2026-12-02): the form's rules, apart
// from the page so they can be tested. The API checks the same (Exios-Api/controllers/pushNotifications.js).

// Short enough for a phone's notification to show whole
export const TITLE_MAX = 60;
export const BODY_MAX = 200;

// Where a tap opens: pages of the client app, or another address typed by hand
export const OPEN_PAGES = [
  { value: '/home', label: 'Home page' },
  { value: '/points', label: 'Points' },
  { value: '/invite', label: 'Invite a friend' },
  { value: '/rate', label: 'Rate orders' },
  { value: 'custom', label: 'Another link' },
];

export type PushForm = { title: string, body: string, open: string, customUrl: string, audience: 'all' | 'city' | 'codes' | string, city: string, codes: string };

export const parseCodes = (text: string) => Array.from(new Set(String(text || '').split(/[\s,،]+/).map((c) => c.trim().toUpperCase()).filter(Boolean)));

export const audienceOf = (form: PushForm) => {
  if (form.audience === 'city') return { type: 'city', city: form.city };
  if (form.audience === 'codes') return { type: 'codes', codes: parseCodes(form.codes) };
  return { type: 'all' };
};

export const urlOf = (form: PushForm) => (form.open === 'custom' ? form.customUrl.trim() : form.open);

// '' when it can be sent, else why not
export const formProblem = (form: PushForm) => {
  if (!form.title.trim()) return 'Write the notification title';
  if (form.title.trim().length > TITLE_MAX) return `The title is longer than ${TITLE_MAX} characters`;
  if (form.body.trim().length > BODY_MAX) return `The message is longer than ${BODY_MAX} characters`;
  if (form.audience === 'city' && !form.city) return 'Choose the city';
  if (form.audience === 'codes' && !parseCodes(form.codes).length) return 'Write the customer codes';
  const url = urlOf(form);
  if (!/^\/\S*$/.test(url) && !/^https?:\/\/\S+$/i.test(url)) return 'The link starts with / for an app page, or with https://';
  return '';
};
