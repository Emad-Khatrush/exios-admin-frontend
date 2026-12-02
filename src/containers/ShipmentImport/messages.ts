import { removeBr } from '../EditInvoice/orderConstants';
import { specialPriceMessage, SpecialPrices } from '../../utils/specialPrices';
import { shippingPriceCountry } from '../../utils/shipmentPrices';
import { Method } from './types';

const SITE = 'https://www.exioslibya.com/login';

type GeneralPrice = { shippingType: string, sellingPrice: number, country: string, priceDescription?: string };

// The «arrived at our warehouse» WhatsApp message with prices, for every order of one customer in
// the batch at once (owner 2026-12-01: one message per customer). The same wording and price
// lines as the order page's message (EditInvoice/orderConstants customerMessages + OrderSidebar).
export const customerImportMessage = ({ name, orderIds, methods, country, generalPrices, specialPrices }: {
  name: string, orderIds: string[], methods: Method[], country: string, generalPrices: GeneralPrice[], specialPrices?: SpecialPrices,
}): string => {
  const several = orderIds.length > 1;
  const arrived = `
اهلا بك عميلنا ${name}
لقد حدثنا ${several ? 'طلبياتك' : 'طلبيتك'} رقم ${orderIds.join(' و ')} على ان ${several ? 'تم وصولها' : 'تم وصوله'} الى مخازننا الخارجية
يرجى زيارة موقعنا الاكتروني لكي تتابع شحنتك بالتفصيل
${SITE}
شركة اكسيوس للشراء والشحن
شكرا لكم
    `;
  const origin = shippingPriceCountry(country);
  let special = false;
  const blocks = Array.from(new Set(methods)).filter((method) => method === 'air' || method === 'sea').map((method) => {
    const own = specialPriceMessage(specialPrices, method, origin);
    if (own) {
      special = true;
      return own;
    }
    const price = generalPrices.find((item) => item.shippingType === method && shippingPriceCountry(item.country) === origin);
    if (!price) return '';
    return price.priceDescription || `سعر الشحن: ${price.sellingPrice} دولار / ${price.shippingType === 'sea' ? 'متر مكعب' : 'كجم'}`;
  }).filter(Boolean);
  const prices = blocks.length ? ` -----------------------\n${blocks.join('\n\n')}` : '';
  return removeBr(`${special ? 'سعر حصري لك\n\n' : ''}${arrived}${prices}`);
};
