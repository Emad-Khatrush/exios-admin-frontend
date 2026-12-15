import { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { Guide } from './guides';

// «ما هذا القسم؟» at the top of every section (owner 2026-12-15): the question it answers is always
// shown; how it is counted, how to read it and what to do open below. Open by default; the choice is
// remembered for this browser.
const STORE_KEY = 'ca-guide-open';
const readOpen = () => {
  try { return window.localStorage.getItem(STORE_KEY) !== '0'; } catch { return true; }
};

const List = ({ title, items }: { title: string, items: string[] }) => (items.length ? (
  <div className="ca-guide__part">
    <h3>{title}</h3>
    <ul>{items.map((text) => <li key={text}>{text}</li>)}</ul>
  </div>
) : null);

const SectionGuide = ({ guide }: { guide?: Guide }) => {
  const [open, setOpen] = useState(readOpen);
  if (!guide) return null;
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try { window.localStorage.setItem(STORE_KEY, next ? '1' : '0'); } catch { /* storage blocked: lasts this visit */ }
  };
  return (
    <section className={`ca-guide${open ? ' is-open' : ''}`} aria-label="شرح القسم">
      <button type="button" className="ca-guide__toggle" aria-expanded={open} onClick={toggle}>
        <HelpCircle size={18} aria-hidden="true" />
        <span className="ca-guide__q"><strong>ما هذا القسم؟ </strong>{guide.question}</span>
        <span className="ca-guide__state">{open ? 'إخفاء الشرح' : 'اشرح لي'}</span>
        <ChevronDown size={16} className="ca-guide__chev" aria-hidden="true" />
      </button>
      {open && (
        <div className="ca-guide__body">
          <List title="كيف تُحسب الأرقام" items={guide.how} />
          <List title="كيف أقرأها" items={guide.read} />
          <List title="ماذا أفعل بها" items={guide.act} />
        </div>
      )}
    </section>
  );
};

export default SectionGuide;
