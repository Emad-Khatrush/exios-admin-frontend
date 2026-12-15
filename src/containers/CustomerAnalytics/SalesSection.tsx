import { Bar } from 'react-chartjs-2';
import { baseOptions, barStyle, C1, C2 } from './charts';
import { Versus } from './compare';
import { count, decimal, monthName, monthShort, officeName, usd, usdWhole } from './format';
import { Empty, Loading, Num, Panel, PeriodLine, SectionError, Tile, useEnv, useSection } from './shared';
import InsightsPanel from './InsightsPanel';
import { SalesData } from './types';

const dollars = (cents: number) => Math.round(cents) / 100;
const kg = (n?: number | null) => (n == null ? '—' : `${decimal(n, 1)} كغ`);
const cbm = (n?: number | null) => (n == null ? '—' : `${decimal(n, 2)} CBM`);

// ملخص المبيعات (owner 2026-12-15): what was sold, month by month and by office. Shipping revenue is
// what the company earns on shipping; purchase invoices are the goods bought for customers (a large
// amount with a small commission), so they are shown apart and not added to the revenue.
const SalesSection = () => {
  const { filters } = useEnv();
  const { data, error, loading, retry } = useSection<SalesData>('sales', filters);

  if (error) return <SectionError error={error} retry={retry} />;
  if (!data) return <Loading tiles={6} />;

  const t = data.totals;
  const months = data.months || [];
  const offices = data.offices || [];
  const labels = months.map((m) => monthShort(m.month));

  return (
    <div className={`ca-section${loading ? ' is-loading' : ''}`}>
      <PeriodLine period={data.period} extra={<> · <Num>{count(t.orders)}</Num> طلب</>} />
      <InsightsPanel insights={data.insights} />
      <div className="ca-tiles ca-tiles--six">
        <Tile label="إيراد الشحن" en="Shipping Revenue" value={usd(t.shippingCents)} hint="الوزن × السعر: ما نكسبه من الشحن" foot={<Versus data={data} path="totals.shippingCents" unit="money" better="up" />} />
        <Tile label="فواتير الشراء" en="Purchase Invoices" value={usdWhole(t.purchaseCents)} hint="قيمة البضاعة المشتراة للعملاء، ربحنا منها عمولة صغيرة" foot={<Versus data={data} path="totals.purchaseCents" unit="money" better="up" />} />
        <Tile label="الشحن الجوي" en="Air" value={kg(t.airKg)} foot={<Versus data={data} path="totals.airKg" unit="decimal" better="up" />} />
        <Tile label="الشحن البحري" en="Sea" value={cbm(t.seaCbm)} foot={<Versus data={data} path="totals.seaCbm" unit="decimal" better="up" />} />
        <Tile label="عملاء طلبوا" en="Active Customers" value={count(t.customers)} hint={<><Num>{count(t.visits)}</Num> زيارة (طلبات الأسبوع الواحد مرة واحدة)</>} foot={<Versus data={data} path="totals.customers" unit="count" better="up" />} />
        <Tile label="عملاء جدد" en="New Customers" value={count(t.newCustomers)} hint="أول طلب لهم على الإطلاق كان في الفترة" foot={<Versus data={data} path="totals.newCustomers" unit="count" better="up" />} />
      </div>

      {!t.orders ? <Empty>لا توجد طلبات في هذه الفترة.</Empty> : (
        <>
          <div className="ca-grid">
            <Panel title="إيراد الشحن كل شهر" en="Monthly Shipping Revenue" sub="بالدولار. فواتير الشراء غير داخلة (انظر الجدول).">
              <div className="ca-chart" dir="ltr">
                <Bar
                  data={{ labels, datasets: [{ label: 'إيراد الشحن', data: months.map((m) => dollars(m.shippingCents)), backgroundColor: C1, ...barStyle }] }}
                  options={baseOptions({ legend: false, money: true })}
                />
              </div>
            </Panel>
            <Panel title="العملاء كل شهر" en="Customers per Month" sub="كل من طلب في الشهر، ومنهم الجدد.">
              <div className="ca-chart" dir="ltr">
                <Bar
                  data={{
                    labels,
                    datasets: [
                      { label: 'عملاء طلبوا', data: months.map((m) => m.customers), backgroundColor: C1, ...barStyle },
                      { label: 'جدد', data: months.map((m) => m.newCustomers), backgroundColor: C2, ...barStyle },
                    ],
                  }}
                  options={baseOptions()}
                />
              </div>
            </Panel>
          </div>

          <Panel title="الأرقام كل شهر" en="Monthly Figures">
            <div className="ca-table-wrap">
              <table className="ca-table">
                <thead>
                  <tr>
                    <th>الشهر</th><th className="is-num">الطلبات</th><th className="is-num">عملاء</th><th className="is-num">جدد</th>
                    <th className="is-num">إيراد الشحن</th><th className="is-num">فواتير الشراء</th><th className="is-num">جوي</th><th className="is-num">بحري</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr key={m.month}>
                      <td>{monthName(m.month)}</td>
                      <td className="is-num"><Num>{count(m.orders)}</Num></td>
                      <td className="is-num"><Num>{count(m.customers)}</Num></td>
                      <td className="is-num"><Num>{count(m.newCustomers)}</Num></td>
                      <td className="is-num"><Num>{usdWhole(m.shippingCents)}</Num></td>
                      <td className="is-num"><Num>{usdWhole(m.purchaseCents)}</Num></td>
                      <td className="is-num"><Num>{kg(m.airKg)}</Num></td>
                      <td className="is-num"><Num>{cbm(m.seaCbm)}</Num></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="ca-note">الشهر الحالي غير مكتمل بعد، فلا تقارنه بالأشهر الكاملة.</p>
          </Panel>

          <Panel title="المكاتب" en="Offices" sub="المكتب الذي سُجّل عليه الطلب.">
            <div className="ca-table-wrap">
              <table className="ca-table">
                <thead>
                  <tr>
                    <th>المكتب</th><th className="is-num">الطلبات</th><th className="is-num">عملاء</th>
                    <th className="is-num">إيراد الشحن</th><th className="is-num">فواتير الشراء</th><th className="is-num">جوي</th><th className="is-num">بحري</th>
                  </tr>
                </thead>
                <tbody>
                  {offices.map((o) => (
                    <tr key={o.office || 'none'}>
                      <td>{officeName(o.office)}</td>
                      <td className="is-num"><Num>{count(o.orders)}</Num></td>
                      <td className="is-num"><Num>{count(o.customers)}</Num></td>
                      <td className="is-num"><Num>{usdWhole(o.shippingCents)}</Num></td>
                      <td className="is-num"><Num>{usdWhole(o.purchaseCents)}</Num></td>
                      <td className="is-num"><Num>{kg(o.airKg)}</Num></td>
                      <td className="is-num"><Num>{cbm(o.seaCbm)}</Num></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
};

export default SalesSection;
