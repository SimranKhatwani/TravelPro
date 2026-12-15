import { round2 } from './formatters.js';

export const DEFAULT_GST_CONFIG = {
  enabled: true,
  companyStateCode: '08', // Rajasthan
  registrationType: 'Regular',
  categoryRates: {
    'Flight Booking': { gstRate: 18, sac: '998551', applyOn: 'Service Charge & Markup', itcEligible: true },
    'Hotel Booking': { gstRate: 12, sac: '998553', applyOn: 'Taxable Value', itcEligible: true },
    'Holiday Package': { gstRate: 5, sac: '998554', applyOn: 'Gross Package', itcEligible: false },
    'Tour Package': { gstRate: 5, sac: '998555', applyOn: 'Gross Package', itcEligible: false },
    'Bus Booking': { gstRate: 5, sac: '998552', applyOn: 'Taxable Value', itcEligible: false },
    'Train Booking': { gstRate: 5, sac: '998552', applyOn: 'Service Charge & AC Fare', itcEligible: false },
    'Visa Service': { gstRate: 18, sac: '998559', applyOn: 'Service Fee', itcEligible: true },
    'Travel Insurance': { gstRate: 18, sac: '997139', applyOn: 'Premium / Service Fee', itcEligible: true },
    'Car Rental': { gstRate: 5, sac: '996411', applyOn: 'Rental Value', itcEligible: false },
    'Cruise Booking': { gstRate: 5, sac: '998552', applyOn: 'Cruise Package', itcEligible: false },
  },
};

export const DEFAULT_TCS_CONFIG = {
  enabled: true,
  overseasPackageRateStandard: 5,
  overseasPackageRateHigh: 20,
  thresholdAmount: 700000,
  sectionCode: '206C(1G)',
  note: 'Illustrative demo TCS calculation for outbound tour packages under Sec 206C(1G). Verify statutory thresholds before filing.',
};

export function calculateDocumentTotals({
  items = [],
  companyStateCode = '08',
  placeOfSupplyCode = '08',
  applyTcs = false,
  tcsRate = 0,
  tcsConfig = DEFAULT_TCS_CONFIG,
  tdsRate = 0,
}) {
  const isIntraState = String(companyStateCode) === String(placeOfSupplyCode);

  let subtotal = 0;
  let totalDiscount = 0;
  let taxableAmount = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  const computedItems = items.map((item) => {
    const qty = Number(item.qty ?? item.quantity ?? 1) || 0;
    const rate = Number(item.rate ?? 0) || 0;
    const discount = Number(item.discount ?? 0) || 0;
    const gstRate = Number(item.gstRate ?? 0) || 0;

    const lineGross = round2(qty * rate);
    const lineTaxable = round2(Math.max(0, lineGross - discount));
    const lineGst = round2((lineTaxable * gstRate) / 100);
    const lineCgst = isIntraState ? round2(lineGst / 2) : 0;
    const lineSgst = isIntraState ? round2(lineGst - lineCgst) : 0;
    const lineIgst = isIntraState ? 0 : lineGst;
    const lineTotal = round2(lineTaxable + lineGst);

    subtotal = round2(subtotal + lineGross);
    totalDiscount = round2(totalDiscount + discount);
    taxableAmount = round2(taxableAmount + lineTaxable);
    cgst = round2(cgst + lineCgst);
    sgst = round2(sgst + lineSgst);
    igst = round2(igst + lineIgst);

    return {
      ...item,
      qty,
      rate,
      discount,
      gstRate,
      taxableAmount: lineTaxable,
      cgst: lineCgst,
      sgst: lineSgst,
      igst: lineIgst,
      gstAmount: lineGst,
      lineTotal,
    };
  });

  const totalGst = round2(cgst + sgst + igst);
  const preTcsTotal = round2(taxableAmount + totalGst);

  let effectiveTcsRate = Number(tcsRate || 0);
  if (applyTcs && effectiveTcsRate === 0 && tcsConfig?.enabled) {
    effectiveTcsRate =
      taxableAmount > (tcsConfig.thresholdAmount || 700000)
        ? tcsConfig.overseasPackageRateHigh || 20
        : tcsConfig.overseasPackageRateStandard || 5;
  }

  const tcsAmount = applyTcs ? round2((preTcsTotal * effectiveTcsRate) / 100) : 0;
  const tdsAmount = tdsRate > 0 ? round2((taxableAmount * Number(tdsRate)) / 100) : 0;
  const rawGrandTotal = round2(preTcsTotal + tcsAmount);
  const roundedGrandTotal = Math.round(rawGrandTotal);
  const roundOff = round2(roundedGrandTotal - rawGrandTotal);

  return {
    items: computedItems,
    isIntraState,
    subtotal,
    totalDiscount,
    taxableAmount,
    cgst,
    sgst,
    igst,
    totalGst,
    tcsRate: applyTcs ? effectiveTcsRate : 0,
    tcsAmount,
    tdsRate: Number(tdsRate || 0),
    tdsAmount,
    roundOff,
    grandTotal: roundedGrandTotal,
    netPayableAfterTds: round2(roundedGrandTotal - tdsAmount),
  };
}
