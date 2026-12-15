import { usdWhole } from '../CustomerAnalytics/format';
import { Num, pct, REASON_TEXT } from './shared';
import { Metrics } from './types';

// «نسبي» (owner 2026-12-15): what the employee's calls give, beside the whole team, so each person
// knows how their work turns into sales. Last 180 days.
const Compare = ({ me, team }: { me: number | null, team: number | null }) => {
  if (me == null || team == null) return <small className="ca-tile__hint">الفريق {pct(team)}</small>;
  const diff = Math.round((me - team) * 100);
  const tone = diff >= 5 ? 'fu-good' : diff <= -5 ? 'fu-bad' : '';
  return (
    <small className="ca-tile__hint">
      الفريق {pct(team)}{diff !== 0 && <> · <span className={tone}>{diff > 0 ? 'أعلى' : 'أقل'} بـ <Num>{Math.abs(diff)}</Num> نقطة</span></>}
    </small>
  );
};

const Rate = ({ label, me, team, hint }: { label: string, me: number | null, team: number | null, hint: string }) => (
  <div className="ca-tile">
    <span className="ca-tile__label">{label}</span>
    <strong className="ca-tile__value"><Num>{pct(me)}</Num></strong>
    <Compare me={me} team={team} />
    <small className="ca-tile__hint">{hint}</small>
  </div>
);

const MyRates = ({ metrics, successDays }: { metrics: Metrics, successDays: number }) => {
  const { me, team, holdoutRate, minSample } = metrics;
  const reasons = Object.entries(me.byReason || {});
  const few = me.judged < minSample;
  return (
    <section className="ca-panel fu-rates" aria-label="نسبي">
      <div className="ca-panel__head">
        <div>
          <h2>نسبي</h2>
          <p className="ca-panel__sub">ماذا تجلب اتصالاتك من مبيعات، مقارنة بمعدل الفريق. آخر 6 أشهر.</p>
        </div>
      </div>
      <div className="ca-tiles">
        <div className="ca-tile fu-rates__main">
          <span className="ca-tile__label">نسبة الرجوع</span>
          <strong className="ca-tile__value"><Num>{pct(me.returnRate)}</Num></strong>
          <Compare me={me.returnRate} team={team.returnRate} />
          <small className="ca-tile__hint">
            من طلب خلال <Num>{successDays}</Num> يوماً من اتصالك. من لم نتصل بهم: <Num>{pct(holdoutRate)}</Num>.
            {few && <span> {`العدد ما زال قليلاً للحكم (${me.judged} من ${minSample}).`}</span>}
          </small>
        </div>
        <div className="ca-tile fu-rates__main">
          <span className="ca-tile__label">مبيعات بعد اتصالاتي</span>
          <strong className="ca-tile__value"><Num>{usdWhole(me.valueCents)}</Num></strong>
          <small className="ca-tile__hint">
            <Num>{me.orders}</Num> طلب، منها شحن <Num>{usdWhole(me.shippingCents)}</Num>. ما طلبه عملاؤك خلال <Num>{successDays}</Num> يوماً من اتصالك.
          </small>
        </div>
        <Rate label="الإنجاز في الموعد" me={me.onTimeRate} team={team.onTimeRate} hint="من المهام المنجزة، ما أُنجز قبل موعده." />
        <Rate label="ردّ على الاتصال" me={me.answerRate} team={team.answerRate} hint="من كل محاولات الاتصال، كم مرة ردّ العميل." />
        <Rate label="وعد بطلب" me={me.promiseRate} team={team.promiseRate} hint="ممن ردّوا، كم واحد وعد بطلب." />
      </div>
      {!!reasons.length && (
        <div className="ca-table-wrap">
          <table className="ca-table">
            <thead><tr><th>نوع المهمة</th><th className="is-num">مهام</th><th className="is-num">أنجزت</th><th className="is-num">رجعوا</th></tr></thead>
            <tbody>
              {reasons.map(([reason, r]) => (
                <tr key={reason}>
                  <td>{REASON_TEXT[reason] || reason}</td>
                  <td className="is-num">{r.tasks}</td>
                  <td className="is-num">{r.done}</td>
                  <td className="is-num">{pct(r.rate)}{r.judged > 0 && <span className="ca-muted"> (<Num>{r.returned}</Num> من <Num>{r.judged}</Num>)</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export default MyRates;
