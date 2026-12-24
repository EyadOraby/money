// What money is spent on and comes from, in the words people use here. Saved by id ("coffee"), shown in
// the language on the page. `alias` is what may be typed or stand in a bank message; `hours` is when it
// usually happens, used only until there are entries to learn from.
import { fold } from './parse.js';

export const CATS = [
  { id: 'coffee', icon: 'cup', hue: 28, alias: ['coffee', 'cafe', 'café', 'restaurant', 'lunch', 'dinner', 'breakfast', 'food', 'starbucks', 'costa', 'cilantro', 'talabat', 'elmenus', 'mcdonald', 'kfc', 'pizza', 'burger', 'قهوه', 'كافيه', 'مطعم', 'غدا', 'عشا', 'فطار', 'اكل', 'طلبات', 'شاورما', 'كشري', 'بيتزا', 'شاي'], hours: [8, 14] },
  { id: 'groceries', icon: 'basket', hue: 140, alias: ['groceries', 'grocery', 'supermarket', 'market', 'carrefour', 'seoudi', 'gourmet', 'spinneys', 'metro market', 'kazyon', 'breadfast', 'rabbit', 'bakery', 'سوبر ماركت', 'سوبرماركت', 'ماركت', 'بقاله', 'خضار', 'فاكهه', 'لحمه', 'فراخ', 'عيش', 'كارفور', 'سعودي', 'كازيون', 'بيم'], hours: [18] },
  { id: 'transport', icon: 'bus', hue: 212, alias: ['transport', 'uber', 'careem', 'didi', 'indrive', 'taxi', 'metro', 'bus', 'train', 'swvl', 'مواصلات', 'اوبر', 'كريم', 'تاكسي', 'مترو', 'ميكروباص', 'اتوبيس', 'قطر', 'توكتوك', 'ديدي'], hours: [8, 17] },
  { id: 'car', icon: 'fuel', hue: 200, alias: ['car', 'fuel', 'petrol', 'gas station', 'benzine', 'parking', 'garage', 'mechanic', 'tyres', 'wataniya', 'chillout', 'عربيه', 'بنزين', 'جراج', 'ركنه', 'ميكانيكي', 'كاوتش', 'سايس', 'كارته', 'وطنيه'], hours: [17] },
  { id: 'bills', icon: 'bill', hue: 48, alias: ['bills', 'bill', 'electricity', 'water', 'gas', 'internet', 'phone', 'vodafone', 'orange', 'etisalat', 'fawry', 'recharge', 'insurance', 'فواتير', 'فاتوره', 'كهربا', 'كهرباء', 'مياه', 'غاز', 'نت', 'انترنت', 'موبايل', 'رصيد', 'شحن', 'فودافون', 'اورنج', 'اتصالات', 'فوري', 'تامين'], hours: [] },
  { id: 'rent', icon: 'key', hue: 258, alias: ['rent', 'ايجار'], hours: [] },
  { id: 'home', icon: 'home', hue: 95, alias: ['home', 'house', 'furniture', 'ikea', 'maintenance', 'plumber', 'electrician', 'doorman', 'cleaning', 'البيت', 'بيت', 'عفش', 'صيانه', 'سباك', 'كهربائي', 'بواب', 'تنضيف'], hours: [] },
  { id: 'health', icon: 'health', hue: 350, alias: ['health', 'pharmacy', 'doctor', 'medicine', 'dentist', 'clinic', 'hospital', 'lab', 'gym', 'صحه', 'صيدليه', 'دكتور', 'دوا', 'علاج', 'اسنان', 'عياده', 'مستشفي', 'تحاليل', 'جيم'], hours: [] },
  { id: 'kids', icon: 'kids', hue: 316, alias: ['kids', 'children', 'school', 'nursery', 'diapers', 'toys', 'lessons', 'اولاد', 'عيال', 'مدرسه', 'حضانه', 'حفاضات', 'لعب', 'دروس', 'مصاريف المدرسه'], hours: [] },
  { id: 'fun', icon: 'ticket', hue: 280, alias: ['fun', 'going out', 'cinema', 'movie', 'football', 'game', 'playstation', 'club', 'outing', 'خروج', 'خروجه', 'سينما', 'فسحه', 'كوره', 'ملعب', 'بلايستيشن', 'نادي'], hours: [21] },
  { id: 'clothes', icon: 'shirt', hue: 232, alias: ['clothes', 'shoes', 'zara', 'h&m', 'lc waikiki', 'defacto', 'لبس', 'هدوم', 'جزمه', 'ملابس'], hours: [] },
  { id: 'shopping', icon: 'bag', hue: 18, alias: ['shopping', 'amazon', 'noon', 'jumia', 'btech', 'b.tech', 'electronics', 'مشتريات', 'امازون', 'نون', 'جوميا'], hours: [] },
  { id: 'subs', icon: 'repeat', hue: 178, alias: ['subscriptions', 'subscription', 'netflix', 'spotify', 'youtube', 'icloud', 'google one', 'shahid', 'watch it', 'اشتراك', 'اشتراكات', 'نتفليكس', 'شاهد'], hours: [] },
  { id: 'travel', icon: 'plane', hue: 190, alias: ['travel', 'hotel', 'flight', 'airbnb', 'booking', 'سفر', 'فندق', 'طيران', 'ساحل'], hours: [] },
  { id: 'gifts', icon: 'gift', hue: 335, alias: ['gift', 'gifts', 'birthday', 'wedding', 'هديه', 'هدايا', 'عيد ميلاد', 'نقطه', 'عيديه'], hours: [] },
  { id: 'gameya', icon: 'circle', hue: 160, alias: ["gam'eya", 'gameya', 'savings circle', 'جمعيه'], hours: [] },
  { id: 'charity', icon: 'heart', hue: 5, alias: ['charity', 'donation', 'zakat', 'sadaqa', 'صدقه', 'زكاه', 'تبرع'], hours: [] },
  { id: 'fees', icon: 'percent', hue: 60, alias: ['fees', 'fee', 'bank fee', 'interest', 'commission', 'رسوم', 'عموله', 'مصاريف اداريه', 'فوايد'], hours: [] },
  { id: 'debt', icon: 'debt', hue: 0, alias: ['loan', 'instalment', 'installment', 'debt', 'قسط', 'اقساط', 'قرض', 'سلف'], hours: [] },
  { id: 'other', icon: 'dots', hue: 250, alias: ['other', 'misc', 'حاجات', 'تانيه'], hours: [] },
];
export const CATS_IN = [
  { id: 'salary', icon: 'in', hue: 140, alias: ['salary', 'payroll', 'مرتب', 'راتب', 'قبضت', 'المرتب'] },
  { id: 'freelance', icon: 'in', hue: 178, alias: ['freelance', 'client', 'فريلانس', 'عمل حر', 'عميل'] },
  { id: 'interest', icon: 'cd', hue: 212, alias: ['cd interest', 'عايد', 'العائد', 'عائد'] },
  { id: 'gotgift', icon: 'gift', hue: 335, alias: ['got gift', 'bonus', 'مكافاه', 'حوافز', 'بونص'] },
  { id: 'rentin', icon: 'key', hue: 258, alias: ['rent received', 'ايجار محصل'] },
  { id: 'gameyain', icon: 'circle', hue: 160, alias: ['gameya payout', 'قبض الجمعيه', 'قبضت الجمعيه'] },
  { id: 'otherin', icon: 'in', hue: 250, alias: ['income', 'received', 'دخل', 'استلمت', 'وصلني'] },
];
export const CAT = Object.fromEntries([...CATS, ...CATS_IN].map((c) => [c.id, c]));

/* The category of a planned cost or income that was added by its ready-made name. */
const PLAN_CAT = {
  Rent: 'rent', Bills: 'bills', Internet: 'bills', Phone: 'bills', Fuel: 'car', Car: 'car', Food: 'coffee', Groceries: 'groceries', Gym: 'health',
  Subscriptions: 'subs', Transport: 'transport', Insurance: 'bills', Family: 'home', Other: 'other',
  Salary: 'salary', Freelance: 'freelance', Bonus: 'gotgift', 'Rent received': 'rentin', 'Fund payout': 'interest', Gift: 'gotgift', 'Other income': 'otherin',
};
const flat = [...CATS.filter((c) => !['debt', 'other'].includes(c.id))].flatMap((c) => c.alias.map((a) => [fold(a), c.id])).sort((a, b) => b[0].length - a[0].length);
/* Or by the words in the name the user gave it: "Football with friends" is going out. */
const byWords = (name) => {
  const t = ` ${fold(name).replace(/[^\p{L}\p{N}&.]+/gu, ' ')} `;
  return flat.find(([a]) => t.includes(` ${a} `))?.[1];
};
export const planCat = (item) => {
  if (item.kind === 'debt') return 'debt';
  if (item.kind === 'cd') return 'interest';
  return PLAN_CAT[item.name] || (item.kind === 'income' ? 'otherin' : byWords(item.name) || 'other');
};
