// Ready-made choices that make entry quick: banks, their current CDs, and common
// income and cost names. CD rates are the banks' published rates for new
// certificates as reported in December 2026; a certificate bought earlier keeps
// the rate printed on it, so the form always lets you change it.

export const CD_RATES_AS_OF = 'Dec 2026';

export const BANKS = [
  { name: 'NBE', full: 'National Bank of Egypt', color: '#0e7c47', alias: ['nbe', 'ahly', 'al ahly', 'national bank', 'الأهلي', 'الاهلي', 'البنك الأهلي', 'البنك الاهلي'] },
  { name: 'Banque Misr', full: 'Banque Misr', color: '#a0172f', alias: ['banque misr', 'bank misr', 'misr', 'bm', 'بنك مصر', 'مصر'] },
  { name: 'CIB', full: 'Commercial International Bank', color: '#1d4f91', alias: ['cib', 'commercial international', 'التجاري الدولي'] },
  { name: 'Banque du Caire', full: 'Banque du Caire', color: '#b5651d', alias: ['banque du caire', 'bdc', 'cairo', 'بنك القاهرة', 'القاهرة'] },
  { name: 'QNB', full: 'QNB Egypt', color: '#5c1f4a', alias: ['qnb'] },
  { name: 'AAIB', full: 'Arab African International Bank', color: '#2a6f6f', alias: ['aaib', 'arab african', 'العربي الأفريقي'] },
  { name: 'HSBC', full: 'HSBC Egypt', color: '#b3112d', alias: ['hsbc'] },
  { name: 'Alexbank', full: 'Bank of Alexandria', color: '#7a4b99', alias: ['alexbank', 'alex bank', 'alexandria', 'بنك الإسكندرية', 'الاسكندرية'] },
  { name: 'Nasser Bank', full: 'Nasser Social Bank', color: '#3d6b2f', alias: ['nasser', 'ناصر'] },
];

/* rates: payout -> yearly rate per year of the certificate (one number = the same every year). */
export const CD_PRODUCTS = [
  { id: 'nbe-platinum-fixed', bank: 'NBE', name: 'Platinum, fixed rate', ar: 'البلاتينية الثابتة', years: 3, type: 'Fixed', rates: { monthly: [18.75], quarterly: [18.85] }, alias: ['platinum fixed', 'بلاتينية ثابتة', 'البلاتينية الثابتة'] },
  { id: 'nbe-platinum-variable', bank: 'NBE', name: 'Platinum, variable rate', ar: 'البلاتينية المتغيرة', years: 3, type: 'Variable', rates: { monthly: [20.5] }, alias: ['platinum variable', 'variable', 'متغيرة', 'البلاتينية المتغيرة'] },
  { id: 'bm-ibn-misr', bank: 'Banque Misr', name: 'Ibn Misr', ar: 'ابن مصر', years: 3, type: 'Steps down each year', rates: { annual: [22, 17.5, 13.25], monthly: [20.5, 16.25, 12.25] }, alias: ['ibn misr', 'ebn masr', 'ibn masr', 'ابن مصر'] },
  { id: 'bm-qemma', bank: 'Banque Misr', name: 'Al Qemma', ar: 'القمة', years: 3, type: 'Fixed', rates: { monthly: [18.75], quarterly: [18.85] }, alias: ['qemma', 'qimma', 'al qemma', 'القمة'] },
  { id: 'bm-yomaty', bank: 'Banque Misr', name: 'Yomaty', ar: 'يومياتي', years: 3, type: 'Variable, paid daily', rates: { daily: [20] }, alias: ['yomaty', 'yawmiaty', 'yomiaty', 'يومياتي', 'يوماتي'] },
  { id: 'bm-triple-variable', bank: 'Banque Misr', name: 'Triple, variable rate', ar: 'الثلاثية المتغيرة', years: 3, type: 'Variable', rates: { monthly: [19.638] }, alias: ['triple variable', 'الثلاثية'] },
];

export const TERMS = [
  { label: '1 year', months: 12 },
  { label: '18 months', months: 18 },
  { label: '3 years', months: 36 },
  { label: '5 years', months: 60 },
  { label: '7 years', months: 84 },
];

export const INCOME_NAMES = ['Salary', 'Freelance', 'Bonus', 'Rent received', 'Fund payout', 'Gift', 'Other income'];
export const COST_NAMES = ['Rent', 'Bills', 'Internet', 'Phone', 'Fuel', 'Car', 'Food', 'Groceries', 'Gym', 'Subscriptions', 'Transport', 'Insurance', 'Family', 'Other'];

export const bankOf = (name) => BANKS.find((b) => b.name === name);
export const productOf = (id) => CD_PRODUCTS.find((p) => p.id === id);
