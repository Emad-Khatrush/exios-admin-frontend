import { ReactNode } from 'react';
import { Gift, Package, Plane, Ship, ShoppingBag, Star, TrendingDown, TrendingUp } from 'lucide-react';
import moment from 'moment';
import { cityName, count, decimal, usdWhole } from '../CustomerAnalytics/format';
import { Num } from './shared';
import { Profile, ProfileOrder } from './types';

// The customer in one look before the call (owner 2026-12-19): how they ship (air / sea, how much),
// the last shipment by date, the purchase service, packages still on the way, spending and habit.
const date = (value?: string | null) => (value ? moment(value).format('DD/MM/YYYY') : '—');
const ago = (value?: string | null) => (value ? `منذ ${Math.max(moment().diff(moment(value), 'days'), 0)} يوم` : '');
const METHOD_TEXT = { air: 'جوي', sea: 'بحري' };
const weight = (o: ProfileOrder) => [o.kg ? `${decimal(o.kg, 2)} كغ` : '', o.cbm ? `${decimal(o.cbm, 3)} م³` : ''].filter(Boolean).join(' + ') || '—';
const kindText = (o: ProfileOrder) => (o.kind === 'purchase' ? 'شراء وشحن' : 'شحن');
const handedText = (o: ProfileOrder) => (!o.packages ? '—'
  : o.handed === o.packages ? `سُلّمت ${date(o.deliveredAt)}`
    : o.handed ? `سُلّم ${o.handed} من ${o.packages}` : 'لم تُسلَّم بعد');

const Stat = ({ label, children, hint }: { label: string, children: ReactNode, hint?: ReactNode }) => (
  <div className="fu-prof__stat">
    <span className="fu-prof__label">{label}</span>
    <strong>{children}</strong>
    {hint && <small>{hint}</small>}
  </div>
);

const Way = ({ icon, title, main, lines, empty }: { icon: ReactNode, title: string, main?: boolean, lines: [string, ReactNode][], empty?: string }) => (
  <div className={`fu-prof__way${main ? ' is-main' : ''}${empty ? ' is-empty' : ''}`}>
    <div className="fu-prof__way-head">{icon}<span>{title}</span>{main && <em>الأكثر</em>}</div>
    {empty ? <p className="fu-prof__none">{empty}</p> : (
      <dl>{lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    )}
  </div>
);

const CustomerProfile = ({ profile: p, city }: { profile: Profile, city?: string | null }) => {
  if (!p.orders) {
    return (
      <section className="fu-prof" aria-label="ملف العميل">
        <h4 className="fu-prof__title">ملف العميل</h4>
        <p className="fu-prof__none">لم يرسل أي طلب بعد. سجّل في <Num>{date(p.since)}</Num> · المدينة: {cityName(city)}</p>
      </section>
    );
  }
  const slower = p.trend.prev90 > 0 && p.trend.last90 < p.trend.prev90;
  const faster = p.trend.last90 > p.trend.prev90;
  const last = p.last;
  return (
    <section className="fu-prof" aria-label="ملف العميل">
      <h4 className="fu-prof__title">ملف العميل</h4>

      <div className="fu-prof__stats">
        <Stat label="عميل منذ" hint={<>أول طلب <Num>{date(p.firstOrderAt)}</Num></>}><Num>{date(p.since)}</Num></Stat>
        <Stat label="الطلبات" hint={p.habitDays != null ? <>عادته كل <Num>{p.habitDays}</Num> يوم</> : 'طلب مرة واحدة'}><Num>{count(p.orders)}</Num></Stat>
        <Stat label="آخر طلب" hint={ago(last?.at)}><Num>{date(last?.at)}</Num></Stat>
        <Stat label="المدينة">{cityName(city)}</Stat>
        <Stat label="مجموع ما دفعه" hint={<>آخر 12 شهراً <Num>{usdWhole(p.spent.last12Cents)}</Num></>}><Num>{usdWhole(p.spent.totalCents)}</Num></Stat>
        <Stat
          label="آخر 90 يوماً"
          hint={slower ? <span className="fu-bad">أقل من الـ 90 يوماً قبلها (<Num>{p.trend.prev90}</Num>)</span>
            : faster ? <span className="fu-good">أكثر من الـ 90 يوماً قبلها (<Num>{p.trend.prev90}</Num>)</span>
              : <>مثل الـ 90 يوماً قبلها</>}
        >
          {slower ? <TrendingDown size={15} className="fu-bad" /> : faster ? <TrendingUp size={15} className="fu-good" /> : null} <Num>{p.trend.last90}</Num> طلب
        </Stat>
      </div>

      <div className="fu-prof__ways">
        <Way
          icon={<Plane size={16} />} title="جوي" main={p.main === 'air'}
          empty={p.air.orders ? undefined : 'لم يشحن جوي'}
          lines={[
            ['الشحنات', <Num>{p.air.orders}</Num>],
            ['الوزن', <Num>{`${decimal(p.air.kg, 2)} كغ`}</Num>],
            ['معدل الشحنة', <Num>{`${decimal(p.air.avgKg)} كغ`}</Num>],
            ['آخر شحنة', <Num>{date(p.air.lastAt)}</Num>],
          ]}
        />
        <Way
          icon={<Ship size={16} />} title="بحري" main={p.main === 'sea'}
          empty={p.sea.orders ? undefined : 'لم يشحن بحري'}
          lines={[
            ['الشحنات', <Num>{p.sea.orders}</Num>],
            ['الحجم', <Num>{`${decimal(p.sea.cbm, 3)} م³`}</Num>],
            ['آخر شحنة', <Num>{date(p.sea.lastAt)}</Num>],
          ]}
        />
        <Way
          icon={<ShoppingBag size={16} />} title="خدمة الشراء"
          empty={p.purchase.orders ? undefined : 'لم يستعملها'}
          lines={[
            ['الطلبات', <Num>{p.purchase.orders}</Num>],
            ['قيمة المشتريات', <Num>{usdWhole(p.purchase.totalCents)}</Num>],
            ['آخر شراء', <Num>{date(p.purchase.lastAt)}</Num>],
          ]}
        />
      </div>

      {last && (
        <p className="fu-prof__last">
          <Package size={15} />
          <span><strong>آخر شحنة:</strong> <Num>{date(last.at)}</Num> · {last.method ? METHOD_TEXT[last.method] : 'طريقة غير محددة'} · {kindText(last)}
            {' · '}<Num>{last.packages}</Num> طرد · <Num>{weight(last)}</Num> · {handedText(last)}</span>
        </p>
      )}
      {p.open.packages > 0 && (
        <p className="fu-prof__alert">
          عنده <Num>{p.open.packages}</Num> طرد لم يُسلَّم له بعد منذ <Num>{date(p.open.since)}</Num>:{' '}
          {[
            p.open.libya ? <><Num>{p.open.libya}</Num> وصل ليبيا ينتظر الاستلام</> : null,
            p.open.abroad ? <><Num>{p.open.abroad}</Num> في مخزننا بالخارج</> : null,
            p.open.waiting ? <><Num>{p.open.waiting}</Num> لم يصل المخزن بعد</> : null,
          ].filter(Boolean).map((part, i) => <span key={i}>{i ? ' · ' : ''}{part}</span>)}
          . اسأله عنها أو طمئنه.
        </p>
      )}
      {(p.points > 0 || p.rating?.count) && (
        <p className="fu-prof__chips">
          {p.points > 0 && <span><Gift size={14} /> <Num>{count(p.points)}</Num> نقطة</span>}
          {!!p.rating?.count && <span><Star size={14} /> تقييمه <Num>{decimal(p.rating.avg)}</Num> من 5 (<Num>{p.rating.count}</Num>)</span>}
        </p>
      )}

      {!!p.recent.length && (
        <details className="fu-prof__recent">
          <summary>آخر <Num>{p.recent.length}</Num> طلبات</summary>
          <div className="ca-table-wrap">
            <table className="ca-table">
              <thead><tr><th>التاريخ</th><th>النوع</th><th>الطريقة</th><th>الطرود</th><th>الوزن</th><th>القيمة</th><th>التسليم</th></tr></thead>
              <tbody>
                {p.recent.map((o) => (
                  <tr key={`${o.at}${o.valueCents}`}>
                    <td><Num>{date(o.at)}</Num></td>
                    <td>{kindText(o)}</td>
                    <td>{o.method ? METHOD_TEXT[o.method] : '—'}</td>
                    <td><Num>{o.packages}</Num></td>
                    <td><Num>{weight(o)}</Num></td>
                    <td><Num>{usdWhole(o.valueCents)}</Num></td>
                    <td>{handedText(o)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
};

export default CustomerProfile;
