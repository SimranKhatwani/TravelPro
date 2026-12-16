import { round2 } from './numbers.js';

export const SERVICE_TAX_CATALOG = Object.freeze({
  Flight: { gstRate: 18, sac: '998551', treatment: 'Service Charge & Markup', itcEligible: true },
  Hotel: { gstRate: 12, sac: '998553', treatment: 'Taxable Accommodation Value', itcEligible: true },
  'Holiday Package': { gstRate: 5, sac: '998554', treatment: 'Gross Tour Package (No ITC)', itcEligible: false },
  'Tour Package': { gstRate: 5, sac: '998555', treatment: 'Gross Tour Package (No ITC)', itcEligible: false },
  Bus: { gstRate: 5, sac: '998552', treatment: 'Passenger Transport', itcEligible: false },
  Train: { gstRate: 5, sac: '998552', treatment: 'Rail Service / Fee', itcEligible: false },
  Visa: { gstRate: 18, sac: '998559', treatment: 'Visa Assistance Service Fee', itcEligible: true },
  Insurance: { gstRate: 18, sac: '997139', treatment: 'Travel Insurance Service', itcEligible: true },
  Transfer: { gstRate: 5, sac: '996411', treatment: 'Cab / Transfer Rental', itcEligible: false },
  Other: { gstRate: 18, sac: '998559', treatment: 'Other Travel Services', itcEligible: true },
});

export const DEFAULT_TCS_RULES = Object.freeze({
  enabled: true,
  standardRate: 5,
  highRate: 20,
  thresholdAmount: 700000,
  sectionCode: '206C(1G)',
});

/**
 * Resolve GST rate & SAC code for a line item based on service_type / category.
 */
export function resolveServiceTaxRule(serviceType, customRules = {}) {
  const key = String(serviceType || 'Other').trim();
  const matched =
    customRules[key] ||
    SERVICE_TAX_CATALOG[key] ||
    Object.entries(SERVICE_TAX_CATALOG).find(
      ([k]) => k.toLowerCase() === key.toLowerCase()
    )?.[1] ||
    SERVICE_TAX_CATALOG.Other;

  return matched;
}

/**
 * Calculate line-level and document-level GST (CGST+SGST vs IGST), TCS, and TDS.
 */
export function calculateDocumentTaxes({
  items = [],
  companyState = 'Rajasthan',
  placeOfSupply = 'Rajasthan',
  companyStateCode = '',
  placeOfSupplyCode = '',
  applyTcs = false,
  tcsRate = 0,
  tcsRules = DEFAULT_TCS_RULES,
  tdsRate = 0,
  customTaxRules = {},
}) {
  const isIntraState =
    companyStateCode && placeOfSupplyCode
      ? String(companyStateCode).trim() === String(placeOfSupplyCode).trim()
      : String(companyState || '').trim().toLowerCase() ===
        String(placeOfSupply || '').trim().toLowerCase();

  let subtotal = 0;
  let totalDiscount = 0;
  let taxableAmount = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  const computedItems = items.map((item) => {
    const qty = Number(item.quantity ?? item.qty ?? 1) || 0;
    const unitPrice = Number(item.unit_price ?? item.selling_price ?? item.rate ?? 0) || 0;
    const discount = Number(item.discount ?? 0) || 0;
    const rule = resolveServiceTaxRule(item.service_type || item.category, customTaxRules);
    const gstRate =
      item.tax_rate !== undefined && item.tax_rate !== null
        ? Number(item.tax_rate)
        : item.gst_rate !== undefined && item.gst_rate !== null
          ? Number(item.gst_rate)
          : rule.gstRate;

    const lineGross = round2(qty * unitPrice);
    const lineTaxable = round2(Math.max(0, lineGross - discount));
    const lineTax = round2((lineTaxable * gstRate) / 100);
    const lineCgst = isIntraState ? round2(lineTax / 2) : 0;
    const lineSgst = isIntraState ? round2(lineTax - lineCgst) : 0;
    const lineIgst = isIntraState ? 0 : lineTax;
    const lineTotal = round2(lineTaxable + lineTax);

    subtotal = round2(subtotal + lineGross);
    totalDiscount = round2(totalDiscount + discount);
    taxableAmount = round2(taxableAmount + lineTaxable);
    cgst = round2(cgst + lineCgst);
    sgst = round2(sgst + lineSgst);
    igst = round2(igst + lineIgst);

    return {
      ...item,
      service_type: item.service_type || 'Other',
      sac_code: item.sac_code || rule.sac,
      itc_eligible: item.itc_eligible ?? rule.itcEligible,
      quantity: qty,
      unit_price: round2(unitPrice),
      discount: round2(discount),
      taxable_amount: lineTaxable,
      tax_rate: gstRate,
      cgst_amount: lineCgst,
      sgst_amount: lineSgst,
      igst_amount: lineIgst,
      tax_amount: lineTax,
      line_total: lineTotal,
    };
  });

  const totalGst = round2(cgst + sgst + igst);
  const preTcsTotal = round2(taxableAmount + totalGst);

  let effectiveTcsRate = Number(tcsRate || 0);
  if (applyTcs && effectiveTcsRate === 0 && tcsRules?.enabled) {
    effectiveTcsRate =
      taxableAmount > (tcsRules.thresholdAmount || 700000)
        ? tcsRules.highRate || 20
        : tcsRules.standardRate || 5;
  }

  const tcsAmount = applyTcs ? round2((preTcsTotal * effectiveTcsRate) / 100) : 0;
  const effectiveTdsRate = Number(tdsRate || 0);
  const tdsAmount = effectiveTdsRate > 0 ? round2((taxableAmount * effectiveTdsRate) / 100) : 0;
  const rawGrandTotal = round2(preTcsTotal + tcsAmount);
  const grandTotal = Math.round(rawGrandTotal);
  const roundOff = round2(grandTotal - rawGrandTotal);

  return {
    items: computedItems,
    is_intra_state: isIntraState,
    place_of_supply: placeOfSupply,
    subtotal,
    discount_amount: totalDiscount,
    taxable_amount: taxableAmount,
    cgst_amount: cgst,
    sgst_amount: sgst,
    igst_amount: igst,
    total_tax: totalGst,
    tcs_rate: applyTcs ? effectiveTcsRate : 0,
    tcs_amount: tcsAmount,
    tds_rate: effectiveTdsRate,
    tds_amount: tdsAmount,
    round_off: roundOff,
    grand_total: grandTotal,
    net_payable_after_tds: round2(grandTotal - tdsAmount),
  };
}
