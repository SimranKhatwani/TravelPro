import {
  DEFAULT_CHART_OF_ACCOUNTS,
  buildBankTransferJournal,
  buildCommissionJournal,
  buildCreditNoteJournal,
  buildCustomerReceiptJournal,
  buildDebitNoteJournal,
  buildExpenseJournal,
  buildPurchaseBillJournal,
  buildRefundJournal,
  buildSalesInvoiceJournal,
  buildVendorPaymentJournal,
  createBalancedEntry,
} from '../services/accountingEngine.js';
import { round2 } from '../utils/formatters.js';
import {
  DEFAULT_GST_CONFIG,
  DEFAULT_TCS_CONFIG,
  calculateDocumentTotals,
} from '../utils/taxEngine.js';

export function buildDemoData() {
  const company = {
    name: 'WanderNest Travels',
    legalName: 'WanderNest Travels Pvt. Ltd.',
    tagline: 'Curated Domestic & International Journeys',
    address: '402, Heritage Tower, MI Road, Panch Batti',
    city: 'Jaipur',
    state: 'Rajasthan',
    stateCode: '08',
    pincode: '302001',
    country: 'India',
    phone: '+91 141 400 9100',
    email: 'accounts@wandernestdemo.in',
    website: 'www.wandernestdemo.in',
    gstin: '08AAACW9999A1Z5',
    pan: 'AAACW9999A',
    cin: 'U63040RJ2020PTC099999',
    iataCode: '14-3-99991',
    currency: 'INR',
    financialYear: '2026-27',
    bankName: 'HDFC Bank',
    bankBranch: 'MI Road, Jaipur',
    bankAccountNo: '50200099998811',
    ifsc: 'HDFC0000054',
    terms:
      '1. Payment due within credit terms. 2. Cancellation charges apply as per airline/hotel policy. 3. Subject to Jaipur Jurisdiction. 4. Demo GSTIN/PAN used for illustrative ERP prototype.',
  };

  const branches = [
    { id: 'BR-JAI', name: 'Jaipur HQ (MI Road)', city: 'Jaipur', stateCode: '08', code: 'JAI', active: true },
    { id: 'BR-UDR', name: 'Udaipur Branch', city: 'Udaipur', stateCode: '08', code: 'UDR', active: true },
    { id: 'BR-DEL', name: 'New Delhi Desk', city: 'New Delhi', stateCode: '07', code: 'DEL', active: true },
  ];

  const numberSeries = {
    bookingPrefix: 'WNT-BKG-',
    quotationPrefix: 'WNT-QTN-',
    invoicePrefix: 'WNT/26-27/',
    billPrefix: 'PB/26-27/',
    receiptPrefix: 'RCP/26-27/',
    paymentPrefix: 'PAY/26-27/',
    expensePrefix: 'EXP/26-27/',
    creditNotePrefix: 'CN/26-27/',
    debitNotePrefix: 'DN/26-27/',
    refundPrefix: 'REF/26-27/',
    commissionPrefix: 'COM/26-27/',
  };

  const bankAccounts = [
    {
      id: '1001',
      name: 'Cash in Hand',
      accountType: 'Cash',
      bankName: 'Jaipur Petty Cash Vault',
      accountNumber: 'CASH-JAI-01',
      ifsc: '-',
      branchId: 'BR-JAI',
      openingBalance: 145000,
      status: 'Active',
    },
    {
      id: '1002',
      name: 'HDFC Bank - Current A/c',
      accountType: 'Bank',
      bankName: 'HDFC Bank Ltd.',
      accountNumber: '50200099998811',
      ifsc: 'HDFC0000054',
      branchId: 'BR-JAI',
      openingBalance: 1280000,
      status: 'Active',
    },
    {
      id: '1003',
      name: 'ICICI Bank - Operations A/c',
      accountType: 'Bank',
      bankName: 'ICICI Bank Ltd.',
      accountNumber: '001205009991',
      ifsc: 'ICIC0000012',
      branchId: 'BR-DEL',
      openingBalance: 640000,
      status: 'Active',
    },
  ];

  const customers = [
    { id: 'CUS-01', type: 'Business', name: 'Rajeshwar Singh', companyName: 'Rajputana Handicrafts Exports', mobile: '9829011001', email: 'rajeshwar@rajputanaexports.demo', address: 'C-Scheme, Jaipur', stateCode: '08', state: 'Rajasthan', gstin: '08AABCR9101K1Z2', pan: 'AABCR9101K', creditLimit: 600000, openingBalance: 0, paymentTerms: 'Net 15', status: 'Active' },
    { id: 'CUS-02', type: 'Business', name: 'Ananya Mehta', companyName: 'Mehta Textiles Pvt Ltd', mobile: '9829011002', email: 'ananya@mehtatextiles.demo', address: 'Sitapura Industrial Area, Jaipur', stateCode: '08', state: 'Rajasthan', gstin: '08AAACM9202L1Z4', pan: 'AAACM9202L', creditLimit: 800000, openingBalance: 0, paymentTerms: 'Net 30', status: 'Active' },
    { id: 'CUS-03', type: 'Individual', name: 'Vikramaditya Rathore', companyName: '', mobile: '9829011003', email: 'vikram.rathore@demo.in', address: 'Vaishali Nagar, Jaipur', stateCode: '08', state: 'Rajasthan', gstin: '', pan: 'ABGPR9303M', creditLimit: 250000, openingBalance: 0, paymentTerms: 'Immediate', status: 'Active' },
    { id: 'CUS-04', type: 'Business', name: 'Siddharth Kapoor', companyName: 'Kapoor FinServe Delhi', mobile: '9811011004', email: 'siddharth@kapoorfin.demo', address: 'Connaught Place, New Delhi', stateCode: '07', state: 'Delhi', gstin: '07AAACK9404N1Z8', pan: 'AAACK9404N', creditLimit: 1000000, openingBalance: 0, paymentTerms: 'Net 15', status: 'Active' },
    { id: 'CUS-05', type: 'Individual', name: 'Priya Sharma', companyName: '', mobile: '9829011005', email: 'priya.sharma@demo.in', address: 'Malviya Nagar, Jaipur', stateCode: '08', state: 'Rajasthan', gstin: '', pan: 'BCTPS9505P', creditLimit: 300000, openingBalance: 0, paymentTerms: 'Advance', status: 'Active' },
    { id: 'CUS-06', type: 'Business', name: 'Rohan Deshmukh', companyName: 'Sahyadri Agro Tech', mobile: '9820011006', email: 'rohan@sahyadriagro.demo', address: 'Andheri East, Mumbai', stateCode: '27', state: 'Maharashtra', gstin: '27AAACS9606Q1Z1', pan: 'AAACS9606Q', creditLimit: 750000, openingBalance: 0, paymentTerms: 'Net 30', status: 'Active' },
    { id: 'CUS-07', type: 'Individual', name: 'Neha Agarwal', companyName: '', mobile: '9829011007', email: 'neha.agarwal@demo.in', address: 'Bani Park, Jaipur', stateCode: '08', state: 'Rajasthan', gstin: '', pan: 'AEGPA9707R', creditLimit: 200000, openingBalance: 0, paymentTerms: 'Immediate', status: 'Active' },
    { id: 'CUS-08', type: 'Business', name: 'Arjun Malhotra', companyName: 'Malhotra Logistics LLP', mobile: '9810011008', email: 'arjun@malhotralogistics.demo', address: 'Cyber Hub, Gurugram', stateCode: '06', state: 'Haryana', gstin: '06AAAFM9808S1Z3', pan: 'AAAFM9808S', creditLimit: 500000, openingBalance: 0, paymentTerms: 'Net 15', status: 'Active' },
    { id: 'CUS-09', type: 'Individual', name: 'Dr. Kavita Joshi', companyName: '', mobile: '9414011009', email: 'dr.kavita@demo.in', address: 'Fatehpura, Udaipur', stateCode: '08', state: 'Rajasthan', gstin: '', pan: 'AFJPJ9909T', creditLimit: 400000, openingBalance: 0, paymentTerms: 'Advance', status: 'Active' },
    { id: 'CUS-10', type: 'Business', name: 'Karanveer Patel', companyName: 'Patel Ceramics Hub', mobile: '9825011010', email: 'karan@patelceramics.demo', address: 'SG Highway, Ahmedabad', stateCode: '24', state: 'Gujarat', gstin: '24AAACP9010U1Z6', pan: 'AAACP9010U', creditLimit: 650000, openingBalance: 0, paymentTerms: 'Net 30', status: 'Active' },
    { id: 'CUS-11', type: 'Individual', name: 'Meenakshi Iyer', companyName: '', mobile: '9845011011', email: 'meenakshi.iyer@demo.in', address: 'Indiranagar, Bengaluru', stateCode: '29', state: 'Karnataka', gstin: '', pan: 'AGKPI9111V', creditLimit: 350000, openingBalance: 0, paymentTerms: 'Immediate', status: 'Active' },
    { id: 'CUS-12', type: 'Business', name: 'Harshvardhan Goenka', companyName: 'Goenka Jewels Jaipur', mobile: '9829011012', email: 'harsh@goenkajewels.demo', address: 'Johari Bazaar, Jaipur', stateCode: '08', state: 'Rajasthan', gstin: '08AAACG9212W1Z9', pan: 'AAACG9212W', creditLimit: 1200000, openingBalance: 0, paymentTerms: 'Net 15', status: 'Active' },
    { id: 'CUS-13', type: 'Individual', name: 'Devika Chaturvedi', companyName: '', mobile: '9829011013', email: 'devika.c@demo.in', address: 'Civil Lines, Jaipur', stateCode: '08', state: 'Rajasthan', gstin: '', pan: 'AHMPC9313X', creditLimit: 150000, openingBalance: 0, paymentTerms: 'Immediate', status: 'Active' },
    { id: 'CUS-14', type: 'Business', name: 'Nikhil Verma', companyName: 'Verma Software Solutions', mobile: '9818011014', email: 'nikhil@vermasoft.demo', address: 'Sector 62, Noida', stateCode: '09', state: 'Uttar Pradesh', gstin: '09AAACV9414Y1Z7', pan: 'AAACV9414Y', creditLimit: 500000, openingBalance: 0, paymentTerms: 'Net 15', status: 'Active' },
    { id: 'CUS-15', type: 'Individual', name: 'Suresh Bansal', companyName: '', mobile: '9829011015', email: 'suresh.bansal@demo.in', address: 'Mansarovar, Jaipur', stateCode: '08', state: 'Rajasthan', gstin: '', pan: 'AJKPB9515Z', creditLimit: 180000, openingBalance: 0, paymentTerms: 'Immediate', status: 'Inactive' },
  ];

  const vendors = [
    { id: 'VEN-01', type: 'Airline', name: 'IndiGo Corporate Desk', contactPerson: 'Amit Tiwari', mobile: '9811122001', email: 'corpdesk@indigo-demo.in', address: 'Gurugram, Haryana', stateCode: '06', gstin: '06AAACI9001A1Z1', pan: 'AAACI9001A', bankName: 'HDFC Bank', accountNo: '501000881101', ifsc: 'HDFC0000101', paymentTerms: 'Immediate', tdsApplicable: false, tdsRate: 0, status: 'Active' },
    { id: 'VEN-02', type: 'Airline', name: 'Air India Consolidator Hub', contactPerson: 'Sneha Kulkarni', mobile: '9820122002', email: 'b2b@airindia-demo.in', address: 'Nariman Point, Mumbai', stateCode: '27', gstin: '27AAACA9002B1Z2', pan: 'AAACA9002B', bankName: 'SBI', accountNo: '301100881102', ifsc: 'SBIN0000300', paymentTerms: 'Net 7', tdsApplicable: false, tdsRate: 0, status: 'Active' },
    { id: 'VEN-03', type: 'Hotel', name: 'Taj & Rambagh Hospitality', contactPerson: 'Mahendra Singh', mobile: '9829122003', email: 'reservations@tajdemo.in', address: 'Bhawani Singh Rd, Jaipur', stateCode: '08', gstin: '08AAACT9003C1Z3', pan: 'AAACT9003C', bankName: 'ICICI Bank', accountNo: '001200881103', ifsc: 'ICIC0000012', paymentTerms: 'Net 15', tdsApplicable: true, tdsRate: 2, status: 'Active' },
    { id: 'VEN-04', type: 'Tour Operator', name: 'Siam & Bali DMC Holidays', contactPerson: 'Ritika Khanna', mobile: '9811122004', email: 'b2b@siambalidmc.demo', address: 'Nehru Place, New Delhi', stateCode: '07', gstin: '07AAACS9004D1Z4', pan: 'AAACS9004D', bankName: 'Axis Bank', accountNo: '912000881104', ifsc: 'UTIB0000007', paymentTerms: 'Advance', tdsApplicable: true, tdsRate: 5, status: 'Active' },
    { id: 'VEN-05', type: 'Tour Operator', name: 'Alpine Europe Tours B2B', contactPerson: 'Gaurav Sood', mobile: '9820122005', email: 'ops@alpineeurope.demo', address: 'BKC, Mumbai', stateCode: '27', gstin: '27AAACA9005E1Z5', pan: 'AAACA9005E', bankName: 'HDFC Bank', accountNo: '502000881105', ifsc: 'HDFC0000060', paymentTerms: 'Net 15', tdsApplicable: true, tdsRate: 5, status: 'Active' },
    { id: 'VEN-06', type: 'Transport Provider', name: 'Royal Rajasthan Fleet & Coaches', contactPerson: 'Bhanwar Lal', mobile: '9829122006', email: 'fleet@royalraj.demo', address: 'Ajmer Road, Jaipur', stateCode: '08', gstin: '08AAACR9006F1Z6', pan: 'AAACR9006F', bankName: 'Bank of Baroda', accountNo: '081100881106', ifsc: 'BARB0JAIPUR', paymentTerms: 'Net 15', tdsApplicable: true, tdsRate: 2, status: 'Active' },
    { id: 'VEN-07', type: 'Visa Provider', name: 'Global Visa & Attestation Desk', contactPerson: 'Farhan Khan', mobile: '9811122007', email: 'visa@globalvisademo.in', address: 'Barakhamba Rd, New Delhi', stateCode: '07', gstin: '07AAACG9007G1Z7', pan: 'AAACG9007G', bankName: 'Kotak Mahindra', accountNo: '441100881107', ifsc: 'KKBK0000172', paymentTerms: 'Immediate', tdsApplicable: true, tdsRate: 10, status: 'Active' },
    { id: 'VEN-08', type: 'Insurance Provider', name: 'SafeTrip Travel Insurance', contactPerson: 'Pooja Nair', mobile: '9820122008', email: 'partner@safetripdemo.in', address: 'Lower Parel, Mumbai', stateCode: '27', gstin: '27AAACS9008H1Z8', pan: 'AAACS9008H', bankName: 'HDFC Bank', accountNo: '502000881108', ifsc: 'HDFC0000240', paymentTerms: 'Net 30', tdsApplicable: false, tdsRate: 0, status: 'Active' },
    { id: 'VEN-09', type: 'Hotel', name: 'Kerala Backwaters Resorts', contactPerson: 'Joseph Thomas', mobile: '9847122009', email: 'b2b@keralabackwaters.demo', address: 'Kumarakom, Kerala', stateCode: '32', gstin: '32AAACK9009J1Z9', pan: 'AAACK9009J', bankName: 'Federal Bank', accountNo: '101100881109', ifsc: 'FDRL0001011', paymentTerms: 'Net 15', tdsApplicable: true, tdsRate: 2, status: 'Active' },
    { id: 'VEN-10', type: 'Other Supplier', name: 'Cordelia & Ocean Cruise Partner', contactPerson: 'Sameer Verma', mobile: '9820122010', email: 'trade@oceancruisedemo.in', address: 'Ballard Estate, Mumbai', stateCode: '27', gstin: '27AAACO9010K1Z0', pan: 'AAACO9010K', bankName: 'ICICI Bank', accountNo: '000400881110', ifsc: 'ICIC0000004', paymentTerms: 'Immediate', tdsApplicable: false, tdsRate: 0, status: 'Active' },
  ];

  const employeesAgents = [
    { id: 'EMP-01', name: 'Aarav Rathore', role: 'Business Owner', type: 'Employee', branchId: 'BR-JAI', mobile: '9829000001', email: 'aarav@wandernestdemo.in', commissionType: 'Percentage', commissionValue: 0, salary: 0, status: 'Active' },
    { id: 'EMP-02', name: 'Nandini Kulkarni', role: 'Accountant', type: 'Employee', branchId: 'BR-JAI', mobile: '9829000002', email: 'nandini@wandernestdemo.in', commissionType: 'Fixed', commissionValue: 0, salary: 58000, status: 'Active' },
    { id: 'EMP-03', name: 'Kabir Bhatia', role: 'Booking Manager', type: 'Employee', branchId: 'BR-JAI', mobile: '9829000003', email: 'kabir@wandernestdemo.in', commissionType: 'Percentage', commissionValue: 2, salary: 48000, status: 'Active' },
    { id: 'EMP-04', name: 'Riya Chauhan', role: 'Sales Executive', type: 'Employee', branchId: 'BR-UDR', mobile: '9829000004', email: 'riya@wandernestdemo.in', commissionType: 'Percentage', commissionValue: 3, salary: 36000, status: 'Active' },
    { id: 'EMP-05', name: 'Manish Solanki', role: 'Travel Agent', type: 'Agent', branchId: 'BR-JAI', mobile: '9829000005', email: 'manish.agent@demo.in', commissionType: 'Percentage', commissionValue: 5, salary: 0, status: 'Active' },
    { id: 'EMP-06', name: 'Deepak Khanna', role: 'Travel Agent', type: 'Agent', branchId: 'BR-DEL', mobile: '9811000006', email: 'deepak.agent@demo.in', commissionType: 'Fixed', commissionValue: 2500, salary: 0, status: 'Active' },
  ];

  // 20 Bookings across FY 2026-27 (Apr 2026 -> Dec 2026, plus upcoming departures in Dec 2026 - Jan 2027)
  const bookings = [
    {
      id: 'BKG-01', bookingNumber: 'WNT-BKG-2601', bookingDate: '2026-04-12', customerId: 'CUS-01', branchId: 'BR-JAI',
      category: 'Flight Booking', destination: 'Mumbai (BOM)', departureLocation: 'Jaipur (JAI)',
      travelStartDate: '2026-04-20', returnDate: '2026-04-24', adults: 3, children: 0,
      passengers: [{ name: 'Rajeshwar Singh', age: 45, passportNo: '' }, { name: 'Mohan Lal', age: 38, passportNo: '' }, { name: 'Kunal Jain', age: 31, passportNo: '' }],
      vendorId: 'VEN-01', vendorRef: '6E-PNR-A912', status: 'Completed',
      sellingPrice: 45000, vendorCost: 39500, serviceCharges: 3500, discount: 0, gstRate: 18, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Flight Booking', description: 'Jaipur-Mumbai Return Airfare (3 Pax)', sac: '998551', qty: 3, rate: 15000, vendorCost: 13166.67, gstRate: 18 }],
      assignedTo: 'EMP-03', notes: 'Corporate trade fair visit',
    },
    {
      id: 'BKG-02', bookingNumber: 'WNT-BKG-2602', bookingDate: '2026-05-08', customerId: 'CUS-04', branchId: 'BR-DEL',
      category: 'Holiday Package', destination: 'Bangkok & Phuket, Thailand', departureLocation: 'New Delhi (DEL)',
      travelStartDate: '2026-05-22', returnDate: '2026-05-28', adults: 4, children: 2,
      passengers: [{ name: 'Siddharth Kapoor', age: 41, passportNo: 'Z4412091' }, { name: 'Meera Kapoor', age: 38, passportNo: 'Z4412092' }],
      vendorId: 'VEN-04', vendorRef: 'SIAM-8821', status: 'Completed',
      sellingPrice: 360000, vendorCost: 298000, serviceCharges: 15000, discount: 5000, gstRate: 5, applyTcs: true, tcsRate: 5,
      services: [{ category: 'Holiday Package', description: '6N/7D Thailand Family Holiday Package (4A+2C)', sac: '998554', qty: 1, rate: 360000, vendorCost: 298000, gstRate: 5 }],
      assignedTo: 'EMP-03', notes: 'Includes 5% Sec 206C(1G) TCS',
    },
    {
      id: 'BKG-03', bookingNumber: 'WNT-BKG-2603', bookingDate: '2026-06-14', customerId: 'CUS-02', branchId: 'BR-JAI',
      category: 'Hotel Booking', destination: 'Jaipur', departureLocation: 'Jaipur',
      travelStartDate: '2026-06-25', returnDate: '2026-06-28', adults: 6, children: 0,
      passengers: [{ name: 'Ananya Mehta', age: 36, passportNo: '' }],
      vendorId: 'VEN-03', vendorRef: 'TAJ-CONF-5521', status: 'Completed',
      sellingPrice: 144000, vendorCost: 118000, serviceCharges: 6000, discount: 0, gstRate: 12, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Hotel Booking', description: '3 Nights Luxury Heritage Rooms (3 Rooms)', sac: '998553', qty: 3, rate: 48000, vendorCost: 39333.33, gstRate: 12 }],
      assignedTo: 'EMP-04', notes: 'Buyer delegation stay',
    },
    {
      id: 'BKG-04', bookingNumber: 'WNT-BKG-2604', bookingDate: '2026-07-10', customerId: 'CUS-06', branchId: 'BR-JAI',
      category: 'Tour Package', destination: 'Munnar & Kumarakom, Kerala', departureLocation: 'Mumbai (BOM)',
      travelStartDate: '2026-07-24', returnDate: '2026-07-30', adults: 2, children: 2,
      passengers: [{ name: 'Rohan Deshmukh', age: 39, passportNo: '' }, { name: 'Pooja Deshmukh', age: 35, passportNo: '' }],
      vendorId: 'VEN-09', vendorRef: 'KER-4402', status: 'Completed',
      sellingPrice: 125000, vendorCost: 101000, serviceCharges: 5000, discount: 2500, gstRate: 5, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Tour Package', description: '6N Kerala Backwaters & Houseboat Tour', sac: '998555', qty: 1, rate: 125000, vendorCost: 101000, gstRate: 5 }],
      assignedTo: 'EMP-04', notes: 'IGST applicable (MH customer)',
    },
    {
      id: 'BKG-05', bookingNumber: 'WNT-BKG-2605', bookingDate: '2026-08-05', customerId: 'CUS-12', branchId: 'BR-JAI',
      category: 'Holiday Package', destination: 'Switzerland & Paris', departureLocation: 'New Delhi (DEL)',
      travelStartDate: '2026-09-02', returnDate: '2026-09-12', adults: 2, children: 0,
      passengers: [{ name: 'Harshvardhan Goenka', age: 44, passportNo: 'P9011221' }, { name: 'Shalini Goenka', age: 40, passportNo: 'P9011222' }],
      vendorId: 'VEN-05', vendorRef: 'ALP-EU-9901', status: 'Completed',
      sellingPrice: 820000, vendorCost: 685000, serviceCharges: 25000, discount: 10000, gstRate: 5, applyTcs: true, tcsRate: 20,
      services: [{ category: 'Holiday Package', description: '10N Europe Honeymoon Anniversary Tour', sac: '998554', qty: 1, rate: 820000, vendorCost: 685000, gstRate: 5 }],
      assignedTo: 'EMP-03', notes: 'Above 7L outbound threshold - 20% illustrative TCS',
    },
    {
      id: 'BKG-06', bookingNumber: 'WNT-BKG-2606', bookingDate: '2026-08-19', customerId: 'CUS-03', branchId: 'BR-JAI',
      category: 'Visa Service', destination: 'United Kingdom', departureLocation: 'Jaipur',
      travelStartDate: '2026-09-18', returnDate: '2026-09-28', adults: 2, children: 0,
      passengers: [{ name: 'Vikramaditya Rathore', age: 34, passportNo: 'R3311002' }],
      vendorId: 'VEN-07', vendorRef: 'GVA-UK-772', status: 'Completed',
      sellingPrice: 38000, vendorCost: 29000, serviceCharges: 4500, discount: 0, gstRate: 18, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Visa Service', description: 'UK Tourist Visa Filing & Biometrics Support (2 Pax)', sac: '998559', qty: 2, rate: 19000, vendorCost: 14500, gstRate: 18 }],
      assignedTo: 'EMP-05', notes: 'Visa approved',
    },
    {
      id: 'BKG-07', bookingNumber: 'WNT-BKG-2607', bookingDate: '2026-09-04', customerId: 'CUS-08', branchId: 'BR-DEL',
      category: 'Car Rental', destination: 'Jaipur - Udaipur - Jodhpur', departureLocation: 'Jaipur',
      travelStartDate: '2026-09-20', returnDate: '2026-09-25', adults: 5, children: 0,
      passengers: [{ name: 'Arjun Malhotra', age: 42, passportNo: '' }],
      vendorId: 'VEN-06', vendorRef: 'RRF-INN-310', status: 'Completed',
      sellingPrice: 54000, vendorCost: 42000, serviceCharges: 3000, discount: 0, gstRate: 5, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Car Rental', description: '6 Days Innova Crysta + Tempo Traveller', sac: '996411', qty: 6, rate: 9000, vendorCost: 7000, gstRate: 5 }],
      assignedTo: 'EMP-06', notes: 'Corporate inspection trip',
    },
    {
      id: 'BKG-08', bookingNumber: 'WNT-BKG-2608', bookingDate: '2026-09-22', customerId: 'CUS-10', branchId: 'BR-JAI',
      category: 'Cruise Booking', destination: 'Mumbai - Lakshadweep - Goa', departureLocation: 'Mumbai',
      travelStartDate: '2026-10-14', returnDate: '2026-10-18', adults: 2, children: 1,
      passengers: [{ name: 'Karanveer Patel', age: 37, passportNo: '' }],
      vendorId: 'VEN-10', vendorRef: 'CRD-SEA-884', status: 'Completed',
      sellingPrice: 112000, vendorCost: 92000, serviceCharges: 4500, discount: 2000, gstRate: 5, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Cruise Booking', description: '4N Ocean View Cabin Cruise Package', sac: '998552', qty: 1, rate: 112000, vendorCost: 92000, gstRate: 5 }],
      assignedTo: 'EMP-04', notes: 'Overdue balance follow-up',
    },
    {
      id: 'BKG-09', bookingNumber: 'WNT-BKG-2609', bookingDate: '2026-10-03', customerId: 'CUS-05', branchId: 'BR-JAI',
      category: 'Flight Booking', destination: 'Dubai (DXB)', departureLocation: 'Jaipur (JAI)',
      travelStartDate: '2026-10-25', returnDate: '2026-10-31', adults: 2, children: 0,
      passengers: [{ name: 'Priya Sharma', age: 30, passportNo: 'M7788211' }],
      vendorId: 'VEN-02', vendorRef: 'AI-PNR-4019', status: 'Completed',
      sellingPrice: 72000, vendorCost: 63000, serviceCharges: 4000, discount: 0, gstRate: 18, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Flight Booking', description: 'Jaipur-Dubai Roundtrip Economy (2 Pax)', sac: '998551', qty: 2, rate: 36000, vendorCost: 31500, gstRate: 18 }],
      assignedTo: 'EMP-03', notes: 'Invoice overdue from customer',
    },
    {
      id: 'BKG-10', bookingNumber: 'WNT-BKG-2610', bookingDate: '2026-10-18', customerId: 'CUS-09', branchId: 'BR-UDR',
      category: 'Holiday Package', destination: 'Bali, Indonesia', departureLocation: 'Bengaluru (BLR)',
      travelStartDate: '2026-11-10', returnDate: '2026-11-16', adults: 2, children: 0,
      passengers: [{ name: 'Dr. Kavita Joshi', age: 48, passportNo: 'N5512901' }],
      vendorId: 'VEN-04', vendorRef: 'SIAM-BAL-612', status: 'Cancelled',
      sellingPrice: 185000, vendorCost: 152000, serviceCharges: 8000, discount: 0, gstRate: 5, applyTcs: true, tcsRate: 5,
      services: [{ category: 'Holiday Package', description: '6N Bali Luxury Villa Tour (Cancelled)', sac: '998554', qty: 1, rate: 185000, vendorCost: 152000, gstRate: 5 }],
      assignedTo: 'EMP-04', notes: 'Cancelled due to medical emergency; refund processed',
    },
    {
      id: 'BKG-11', bookingNumber: 'WNT-BKG-2611', bookingDate: '2026-11-02', customerId: 'CUS-14', branchId: 'BR-DEL',
      category: 'Hotel Booking', destination: 'Udaipur', departureLocation: 'Noida',
      travelStartDate: '2026-11-20', returnDate: '2026-11-23', adults: 8, children: 0,
      passengers: [{ name: 'Nikhil Verma', age: 35, passportNo: '' }],
      vendorId: 'VEN-03', vendorRef: 'TAJ-UDR-710', status: 'Partially Paid',
      sellingPrice: 196000, vendorCost: 162000, serviceCharges: 8000, discount: 4000, gstRate: 12, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Hotel Booking', description: 'Executive Offsite 4 Luxury Rooms x 3 Nights', sac: '998553', qty: 4, rate: 49000, vendorCost: 40500, gstRate: 12 }],
      assignedTo: 'EMP-06', notes: '50% advance received, balance pending',
    },
    {
      id: 'BKG-12', bookingNumber: 'WNT-BKG-2612', bookingDate: '2026-11-11', customerId: 'CUS-07', branchId: 'BR-JAI',
      category: 'Travel Insurance', destination: 'Schengen Zone', departureLocation: 'Jaipur',
      travelStartDate: '2026-12-12', returnDate: '2026-12-26', adults: 2, children: 0,
      passengers: [{ name: 'Neha Agarwal', age: 32, passportNo: 'L2211991' }],
      vendorId: 'VEN-08', vendorRef: 'SAFE-SCH-901', status: 'Fully Paid',
      sellingPrice: 14500, vendorCost: 10500, serviceCharges: 1500, discount: 0, gstRate: 18, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Travel Insurance', description: 'Comprehensive EUR 50,000 Schengen Medical Policy', sac: '997139', qty: 2, rate: 7250, vendorCost: 5250, gstRate: 18 }],
      assignedTo: 'EMP-05', notes: 'Policy issued',
    },
    {
      id: 'BKG-13', bookingNumber: 'WNT-BKG-2613', bookingDate: '2026-11-18', customerId: 'CUS-01', branchId: 'BR-JAI',
      category: 'Flight Booking', destination: 'Frankfurt (FRA)', departureLocation: 'New Delhi (DEL)',
      travelStartDate: '2026-12-14', returnDate: '2026-12-21', adults: 2, children: 0,
      passengers: [{ name: 'Rajeshwar Singh', age: 45, passportNo: 'K1109234' }],
      vendorId: 'VEN-02', vendorRef: 'AI-FRA-2291', status: 'Partially Paid',
      sellingPrice: 168000, vendorCost: 144000, serviceCharges: 7500, discount: 0, gstRate: 18, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Flight Booking', description: 'DEL-FRA Return Business/Prem Eco (2 Pax)', sac: '998551', qty: 2, rate: 84000, vendorCost: 72000, gstRate: 18 }],
      assignedTo: 'EMP-03', notes: 'Upcoming Ambiente trade fair',
    },
    {
      id: 'BKG-14', bookingNumber: 'WNT-BKG-2614', bookingDate: '2026-11-24', customerId: 'CUS-11', branchId: 'BR-UDR',
      category: 'Tour Package', destination: 'Jaipur - Jodhpur - Jaisalmer', departureLocation: 'Bengaluru (BLR)',
      travelStartDate: '2026-12-19', returnDate: '2026-12-26', adults: 4, children: 0,
      passengers: [{ name: 'Meenakshi Iyer', age: 51, passportNo: '' }],
      vendorId: 'VEN-06', vendorRef: 'RRF-DES-449', status: 'Confirmed',
      sellingPrice: 215000, vendorCost: 174000, serviceCharges: 9500, discount: 5000, gstRate: 5, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Tour Package', description: '7N Royal Rajasthan Desert Circuit Package', sac: '998555', qty: 1, rate: 215000, vendorCost: 174000, gstRate: 5 }],
      assignedTo: 'EMP-04', notes: 'Upcoming Christmas holiday batch',
    },
    {
      id: 'BKG-15', bookingNumber: 'WNT-BKG-2615', bookingDate: '2026-11-28', customerId: 'CUS-02', branchId: 'BR-JAI',
      category: 'Bus Booking', destination: 'Udaipur', departureLocation: 'Jaipur',
      travelStartDate: '2026-12-10', returnDate: '2026-12-12', adults: 18, children: 0,
      passengers: [{ name: 'Ananya Mehta (Group Lead)', age: 36, passportNo: '' }],
      vendorId: 'VEN-06', vendorRef: 'RRF-VOLVO-118', status: 'Fully Paid',
      sellingPrice: 48000, vendorCost: 38000, serviceCharges: 2500, discount: 0, gstRate: 5, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Bus Booking', description: 'Volvo AC Sleeper Charter Jaipur-Udaipur Roundtrip', sac: '998552', qty: 1, rate: 48000, vendorCost: 38000, gstRate: 5 }],
      assignedTo: 'EMP-05', notes: 'Textile team annual trip',
    },
    {
      id: 'BKG-16', bookingNumber: 'WNT-BKG-2616', bookingDate: '2026-12-01', customerId: 'CUS-13', branchId: 'BR-JAI',
      category: 'Train Booking', destination: 'Agra & Delhi', departureLocation: 'Jaipur',
      travelStartDate: '2026-12-15', returnDate: '2026-12-17', adults: 3, children: 1,
      passengers: [{ name: 'Devika Chaturvedi', age: 29, passportNo: '' }],
      vendorId: 'VEN-01', vendorRef: 'IRCTC-VANDE-881', status: 'Fully Paid',
      sellingPrice: 16400, vendorCost: 13200, serviceCharges: 1200, discount: 0, gstRate: 5, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Train Booking', description: 'Vande Bharat Executive Class Tickets + Transfers', sac: '998552', qty: 4, rate: 4100, vendorCost: 3300, gstRate: 5 }],
      assignedTo: 'EMP-03', notes: 'Tickets delivered',
    },
    {
      id: 'BKG-17', bookingNumber: 'WNT-BKG-2617', bookingDate: '2026-12-02', customerId: 'CUS-04', branchId: 'BR-DEL',
      category: 'Holiday Package', destination: 'Dubai & Abu Dhabi, UAE', departureLocation: 'New Delhi (DEL)',
      travelStartDate: '2026-12-26', returnDate: '2027-01-01', adults: 2, children: 2,
      passengers: [{ name: 'Siddharth Kapoor', age: 41, passportNo: 'Z4412091' }],
      vendorId: 'VEN-04', vendorRef: 'SIAM-DXB-904', status: 'Confirmed',
      sellingPrice: 310000, vendorCost: 256000, serviceCharges: 12000, discount: 0, gstRate: 5, applyTcs: true, tcsRate: 5,
      services: [{ category: 'Holiday Package', description: '6N New Year Dubai Family Package + Desert Safari', sac: '998554', qty: 1, rate: 310000, vendorCost: 256000, gstRate: 5 }],
      assignedTo: 'EMP-03', notes: 'New Year departure',
    },
    {
      id: 'BKG-18', bookingNumber: 'WNT-BKG-2618', bookingDate: '2026-12-03', customerId: 'CUS-12', branchId: 'BR-JAI',
      category: 'Flight Booking', destination: 'Singapore (SIN)', departureLocation: 'Jaipur (JAI)',
      travelStartDate: '2026-12-28', returnDate: '2027-01-03', adults: 2, children: 0,
      passengers: [{ name: 'Harshvardhan Goenka', age: 44, passportNo: 'P9011221' }],
      vendorId: 'VEN-02', vendorRef: 'AI-SIN-7112', status: 'Quotation Sent',
      sellingPrice: 128000, vendorCost: 112000, serviceCharges: 5000, discount: 0, gstRate: 18, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Flight Booking', description: 'Singapore Return Airfare (2 Pax)', sac: '998551', qty: 2, rate: 64000, vendorCost: 56000, gstRate: 18 }],
      assignedTo: 'EMP-05', notes: 'Awaiting final confirmation',
    },
    {
      id: 'BKG-19', bookingNumber: 'WNT-BKG-2619', bookingDate: '2026-12-03', customerId: 'CUS-06', branchId: 'BR-JAI',
      category: 'Hotel Booking', destination: 'Goa', departureLocation: 'Mumbai',
      travelStartDate: '2027-01-08', returnDate: '2027-01-12', adults: 4, children: 0,
      passengers: [{ name: 'Rohan Deshmukh', age: 39, passportNo: '' }],
      vendorId: 'VEN-03', vendorRef: 'TAJ-GOA-334', status: 'Enquiry',
      sellingPrice: 160000, vendorCost: 132000, serviceCharges: 6000, discount: 0, gstRate: 12, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Hotel Booking', description: '4N South Goa Beach Resort (2 Suites)', sac: '998553', qty: 2, rate: 80000, vendorCost: 66000, gstRate: 12 }],
      assignedTo: 'EMP-04', notes: 'Corporate leadership retreat enquiry',
    },
    {
      id: 'BKG-20', bookingNumber: 'WNT-BKG-2620', bookingDate: '2026-11-15', customerId: 'CUS-03', branchId: 'BR-JAI',
      category: 'Car Rental', destination: 'Jodhpur & Jaisalmer', departureLocation: 'Jaipur',
      travelStartDate: '2026-11-25', returnDate: '2026-11-28', adults: 4, children: 0,
      passengers: [{ name: 'Vikramaditya Rathore', age: 34, passportNo: '' }],
      vendorId: 'VEN-06', vendorRef: 'RRF-FORT-209', status: 'Cancelled',
      sellingPrice: 32000, vendorCost: 24000, serviceCharges: 2000, discount: 0, gstRate: 5, applyTcs: false, tcsRate: 0,
      services: [{ category: 'Car Rental', description: '4 Days Fortuner Chauffeur Drive', sac: '996411', qty: 4, rate: 8000, vendorCost: 6000, gstRate: 5 }],
      assignedTo: 'EMP-05', notes: 'Trip postponed and cancelled',
    },
  ];

  // 10 Quotations
  const quotations = [
    { id: 'QTN-01', quotationNumber: 'WNT-QTN-2601', date: '2026-05-02', validUntil: '2026-05-12', customerId: 'CUS-04', branchId: 'BR-DEL', category: 'Holiday Package', destination: 'Bangkok & Phuket', travelStartDate: '2026-05-22', returnDate: '2026-05-28', adults: 4, children: 2, vendorCost: 298000, sellingPrice: 360000, discount: 5000, gstRate: 5, applyTcs: true, tcsRate: 5, status: 'Converted', convertedBookingId: 'BKG-02', notes: 'Converted to WNT-BKG-2602' },
    { id: 'QTN-02', quotationNumber: 'WNT-QTN-2602', date: '2026-07-28', validUntil: '2026-08-08', customerId: 'CUS-12', branchId: 'BR-JAI', category: 'Holiday Package', destination: 'Switzerland & Paris', travelStartDate: '2026-09-02', returnDate: '2026-09-12', adults: 2, children: 0, vendorCost: 685000, sellingPrice: 820000, discount: 10000, gstRate: 5, applyTcs: true, tcsRate: 20, status: 'Converted', convertedBookingId: 'BKG-05', notes: 'Converted to WNT-BKG-2605' },
    { id: 'QTN-03', quotationNumber: 'WNT-QTN-2603', date: '2026-11-18', validUntil: '2026-11-28', customerId: 'CUS-11', branchId: 'BR-UDR', category: 'Tour Package', destination: 'Rajasthan Desert Circuit', travelStartDate: '2026-12-19', returnDate: '2026-12-26', adults: 4, children: 0, vendorCost: 174000, sellingPrice: 215000, discount: 5000, gstRate: 5, applyTcs: false, tcsRate: 0, status: 'Converted', convertedBookingId: 'BKG-14', notes: 'Converted to WNT-BKG-2614' },
    { id: 'QTN-04', quotationNumber: 'WNT-QTN-2604', date: '2026-11-26', validUntil: '2026-12-06', customerId: 'CUS-04', branchId: 'BR-DEL', category: 'Holiday Package', destination: 'Dubai & Abu Dhabi', travelStartDate: '2026-12-26', returnDate: '2027-01-01', adults: 2, children: 2, vendorCost: 256000, sellingPrice: 310000, discount: 0, gstRate: 5, applyTcs: true, tcsRate: 5, status: 'Converted', convertedBookingId: 'BKG-17', notes: 'Converted to WNT-BKG-2617' },
    { id: 'QTN-05', quotationNumber: 'WNT-QTN-2605', date: '2026-12-01', validUntil: '2026-12-15', customerId: 'CUS-12', branchId: 'BR-JAI', category: 'Flight Booking', destination: 'Singapore', travelStartDate: '2026-12-28', returnDate: '2027-01-03', adults: 2, children: 0, vendorCost: 112000, sellingPrice: 128000, discount: 0, gstRate: 18, applyTcs: false, tcsRate: 0, status: 'Sent', convertedBookingId: null, notes: 'Business class upgrade option included' },
    { id: 'QTN-06', quotationNumber: 'WNT-QTN-2606', date: '2026-12-02', validUntil: '2026-12-16', customerId: 'CUS-06', branchId: 'BR-JAI', category: 'Hotel Booking', destination: 'South Goa', travelStartDate: '2027-01-08', returnDate: '2027-01-12', adults: 4, children: 0, vendorCost: 132000, sellingPrice: 160000, discount: 0, gstRate: 12, applyTcs: false, tcsRate: 0, status: 'Sent', convertedBookingId: null, notes: 'Awaiting corporate approval' },
    { id: 'QTN-07', quotationNumber: 'WNT-QTN-2607', date: '2026-11-29', validUntil: '2026-12-14', customerId: 'CUS-08', branchId: 'BR-DEL', category: 'Holiday Package', destination: 'Vietnam (Hanoi & Halong Bay)', travelStartDate: '2027-01-18', returnDate: '2027-01-24', adults: 6, children: 0, vendorCost: 390000, sellingPrice: 465000, discount: 10000, gstRate: 5, applyTcs: true, tcsRate: 5, status: 'Accepted', convertedBookingId: null, notes: 'Ready to convert to booking' },
    { id: 'QTN-08', quotationNumber: 'WNT-QTN-2608', date: '2026-11-10', validUntil: '2026-11-20', customerId: 'CUS-10', branchId: 'BR-JAI', category: 'Cruise Booking', destination: 'Singapore - Penang Cruise', travelStartDate: '2027-02-04', returnDate: '2027-02-09', adults: 2, children: 2, vendorCost: 220000, sellingPrice: 265000, discount: 5000, gstRate: 5, applyTcs: true, tcsRate: 5, status: 'Rejected', convertedBookingId: null, notes: 'Client opted for domestic cruise instead' },
    { id: 'QTN-09', quotationNumber: 'WNT-QTN-2609', date: '2026-12-03', validUntil: '2026-12-18', customerId: 'CUS-01', branchId: 'BR-JAI', category: 'Flight Booking', destination: 'London Heathrow', travelStartDate: '2027-01-20', returnDate: '2027-01-27', adults: 2, children: 0, vendorCost: 156000, sellingPrice: 179000, discount: 0, gstRate: 18, applyTcs: false, tcsRate: 0, status: 'Draft', convertedBookingId: null, notes: 'Checking Virgin Atlantic fares' },
    { id: 'QTN-10', quotationNumber: 'WNT-QTN-2610', date: '2026-12-04', validUntil: '2026-12-20', customerId: 'CUS-14', branchId: 'BR-DEL', category: 'Tour Package', destination: 'Kashmir Gulmarg & Pahalgam', travelStartDate: '2027-01-12', returnDate: '2027-01-17', adults: 4, children: 2, vendorCost: 148000, sellingPrice: 184000, discount: 4000, gstRate: 5, applyTcs: false, tcsRate: 0, status: 'Sent', convertedBookingId: null, notes: 'Winter snow itinerary' },
  ];

  // Build 15 Sales Invoices with exact tax math
  const rawInvoices = [
    { id: 'INV-01', invoiceNumber: 'WNT/26-27/001', invoiceDate: '2026-04-13', dueDate: '2026-04-28', customerId: 'CUS-01', bookingId: 'BKG-01', branchId: 'BR-JAI', status: 'Paid', applyTcs: false, tcsRate: 0, items: [{ description: 'Jaipur-Mumbai Return Airfare (3 Pax)', sac: '998551', qty: 3, rate: 13833.33, discount: 0, gstRate: 5 }, { description: 'Ticketing Service Fee & Seat Assist', sac: '998551', qty: 1, rate: 3500, discount: 0, gstRate: 18 }] },
    { id: 'INV-02', invoiceNumber: 'WNT/26-27/002', invoiceDate: '2026-05-09', dueDate: '2026-05-24', customerId: 'CUS-04', bookingId: 'BKG-02', branchId: 'BR-DEL', status: 'Paid', applyTcs: true, tcsRate: 5, items: [{ description: '6N/7D Thailand Family Holiday Package', sac: '998554', qty: 1, rate: 360000, discount: 5000, gstRate: 5 }] },
    { id: 'INV-03', invoiceNumber: 'WNT/26-27/003', invoiceDate: '2026-06-15', dueDate: '2026-07-15', customerId: 'CUS-02', bookingId: 'BKG-03', branchId: 'BR-JAI', status: 'Paid', applyTcs: false, tcsRate: 0, items: [{ description: '3 Nights Heritage Hotel Stay (3 Rooms)', sac: '998553', qty: 3, rate: 46000, discount: 0, gstRate: 12 }, { description: 'Hotel Concierge Service Fee', sac: '998553', qty: 1, rate: 6000, discount: 0, gstRate: 18 }] },
    { id: 'INV-04', invoiceNumber: 'WNT/26-27/004', invoiceDate: '2026-07-11', dueDate: '2026-08-10', customerId: 'CUS-06', bookingId: 'BKG-04', branchId: 'BR-JAI', status: 'Paid', applyTcs: false, tcsRate: 0, items: [{ description: '6N Kerala Backwaters & Houseboat Tour', sac: '998555', qty: 1, rate: 125000, discount: 2500, gstRate: 5 }] },
    { id: 'INV-05', invoiceNumber: 'WNT/26-27/005', invoiceDate: '2026-08-06', dueDate: '2026-08-21', customerId: 'CUS-12', bookingId: 'BKG-05', branchId: 'BR-JAI', status: 'Paid', applyTcs: true, tcsRate: 20, items: [{ description: '10N Switzerland & Paris Tour Package', sac: '998554', qty: 1, rate: 820000, discount: 10000, gstRate: 5 }] },
    { id: 'INV-06', invoiceNumber: 'WNT/26-27/006', invoiceDate: '2026-08-20', dueDate: '2026-08-25', customerId: 'CUS-03', bookingId: 'BKG-06', branchId: 'BR-JAI', status: 'Paid', applyTcs: false, tcsRate: 0, items: [{ description: 'UK Visa Fee Pass-through & Filing', sac: '998559', qty: 2, rate: 16750, discount: 0, gstRate: 0 }, { description: 'Visa Assistance Service Fee', sac: '998559', qty: 1, rate: 4500, discount: 0, gstRate: 18 }] },
    { id: 'INV-07', invoiceNumber: 'WNT/26-27/007', invoiceDate: '2026-09-05', dueDate: '2026-09-20', customerId: 'CUS-08', bookingId: 'BKG-07', branchId: 'BR-DEL', status: 'Paid', applyTcs: false, tcsRate: 0, items: [{ description: '6 Days Innova Crysta + Tempo Rental', sac: '996411', qty: 6, rate: 9000, discount: 0, gstRate: 5 }] },
    { id: 'INV-08', invoiceNumber: 'WNT/26-27/008', invoiceDate: '2026-09-23', dueDate: '2026-10-23', customerId: 'CUS-10', bookingId: 'BKG-08', branchId: 'BR-JAI', status: 'Overdue', applyTcs: false, tcsRate: 0, items: [{ description: '4N Lakshadweep & Goa Cruise Package', sac: '998552', qty: 1, rate: 112000, discount: 2000, gstRate: 5 }] },
    { id: 'INV-09', invoiceNumber: 'WNT/26-27/009', invoiceDate: '2026-10-04', dueDate: '2026-10-19', customerId: 'CUS-05', bookingId: 'BKG-09', branchId: 'BR-JAI', status: 'Overdue', applyTcs: false, tcsRate: 0, items: [{ description: 'Jaipur-Dubai Roundtrip Airfare (2 Pax)', sac: '998551', qty: 2, rate: 34000, discount: 0, gstRate: 5 }, { description: 'International Ticketing Service Fee', sac: '998551', qty: 1, rate: 4000, discount: 0, gstRate: 18 }] },
    { id: 'INV-10', invoiceNumber: 'WNT/26-27/010', invoiceDate: '2026-10-19', dueDate: '2026-11-03', customerId: 'CUS-09', bookingId: 'BKG-10', branchId: 'BR-UDR', status: 'Cancelled', applyTcs: true, tcsRate: 5, items: [{ description: '6N Bali Luxury Villa Tour', sac: '998554', qty: 1, rate: 185000, discount: 0, gstRate: 5 }] },
    { id: 'INV-11', invoiceNumber: 'WNT/26-27/011', invoiceDate: '2026-11-03', dueDate: '2026-11-18', customerId: 'CUS-14', bookingId: 'BKG-11', branchId: 'BR-DEL', status: 'Partially Paid', applyTcs: false, tcsRate: 0, items: [{ description: 'Udaipur Luxury Offsite (4 Rooms x 3N)', sac: '998553', qty: 4, rate: 49000, discount: 4000, gstRate: 12 }] },
    { id: 'INV-12', invoiceNumber: 'WNT/26-27/012', invoiceDate: '2026-11-12', dueDate: '2026-11-27', customerId: 'CUS-07', bookingId: 'BKG-12', branchId: 'BR-JAI', status: 'Paid', applyTcs: false, tcsRate: 0, items: [{ description: 'Schengen Travel Insurance Policy (2 Pax)', sac: '997139', qty: 2, rate: 6500, discount: 0, gstRate: 18 }, { description: 'Policy Processing Service Fee', sac: '997139', qty: 1, rate: 1500, discount: 0, gstRate: 18 }] },
    { id: 'INV-13', invoiceNumber: 'WNT/26-27/013', invoiceDate: '2026-11-19', dueDate: '2026-12-04', customerId: 'CUS-01', bookingId: 'BKG-13', branchId: 'BR-JAI', status: 'Partially Paid', applyTcs: false, tcsRate: 0, items: [{ description: 'DEL-FRA Return Airfare (2 Pax)', sac: '998551', qty: 2, rate: 80250, discount: 0, gstRate: 12 }, { description: 'Corporate Ticketing Service Fee', sac: '998551', qty: 1, rate: 7500, discount: 0, gstRate: 18 }] },
    { id: 'INV-14', invoiceNumber: 'WNT/26-27/014', invoiceDate: '2026-11-25', dueDate: '2026-12-10', customerId: 'CUS-11', bookingId: 'BKG-14', branchId: 'BR-UDR', status: 'Unpaid', applyTcs: false, tcsRate: 0, items: [{ description: '7N Royal Rajasthan Desert Circuit', sac: '998555', qty: 1, rate: 215000, discount: 5000, gstRate: 5 }] },
    { id: 'INV-15', invoiceNumber: 'WNT/26-27/015', invoiceDate: '2026-12-02', dueDate: '2026-12-17', customerId: 'CUS-04', bookingId: 'BKG-17', branchId: 'BR-DEL', status: 'Draft', applyTcs: true, tcsRate: 5, items: [{ description: '6N New Year Dubai Family Package', sac: '998554', qty: 1, rate: 310000, discount: 0, gstRate: 5 }] },
  ];

  const salesInvoices = rawInvoices.map((inv) => {
    const cust = customers.find((c) => c.id === inv.customerId);
    const placeOfSupplyCode = cust?.stateCode || '08';
    const calc = calculateDocumentTotals({
      items: inv.items,
      companyStateCode: company.stateCode,
      placeOfSupplyCode,
      applyTcs: inv.applyTcs,
      tcsRate: inv.tcsRate,
      tcsConfig: DEFAULT_TCS_CONFIG,
    });
    return {
      ...inv,
      placeOfSupplyCode,
      placeOfSupply: cust?.state || 'Rajasthan',
      ...calc,
      cancelReason: inv.status === 'Cancelled' ? 'Booking cancelled due to customer medical emergency' : '',
    };
  });

  // 12 Purchase Bills
  const rawBills = [
    { id: 'PB-01', billNumber: 'PB/26-27/001', vendorInvoiceNumber: '6E/26/8812', billDate: '2026-04-13', dueDate: '2026-04-20', vendorId: 'VEN-01', bookingId: 'BKG-01', branchId: 'BR-JAI', status: 'Paid', tdsRate: 0, items: [{ description: 'IndiGo Jaipur-Mumbai Airfare Cost (3 Pax)', sac: '998551', qty: 3, rate: 13166.67, discount: 0, gstRate: 5 }] },
    { id: 'PB-02', billNumber: 'PB/26-27/002', vendorInvoiceNumber: 'SIAM/26/402', billDate: '2026-05-09', dueDate: '2026-05-19', vendorId: 'VEN-04', bookingId: 'BKG-02', branchId: 'BR-DEL', status: 'Paid', tdsRate: 5, items: [{ description: 'Thailand B2B Ground & Hotel Package Cost', sac: '998554', qty: 1, rate: 298000, discount: 0, gstRate: 5 }] },
    { id: 'PB-03', billNumber: 'PB/26-27/003', vendorInvoiceNumber: 'TAJ/JAI/910', billDate: '2026-06-16', dueDate: '2026-07-01', vendorId: 'VEN-03', bookingId: 'BKG-03', branchId: 'BR-JAI', status: 'Paid', tdsRate: 2, items: [{ description: 'Heritage Rooms B2B Tariff (3 Rooms x 3N)', sac: '998553', qty: 3, rate: 39333.33, discount: 0, gstRate: 12 }] },
    { id: 'PB-04', billNumber: 'PB/26-27/004', vendorInvoiceNumber: 'KER/26/221', billDate: '2026-07-12', dueDate: '2026-07-27', vendorId: 'VEN-09', bookingId: 'BKG-04', branchId: 'BR-JAI', status: 'Paid', tdsRate: 2, items: [{ description: 'Kerala Houseboat & Resort Package Cost', sac: '998555', qty: 1, rate: 101000, discount: 0, gstRate: 5 }] },
    { id: 'PB-05', billNumber: 'PB/26-27/005', vendorInvoiceNumber: 'ALP/EU/782', billDate: '2026-08-07', dueDate: '2026-08-22', vendorId: 'VEN-05', bookingId: 'BKG-05', branchId: 'BR-JAI', status: 'Paid', tdsRate: 5, items: [{ description: 'Europe Land & Rail Pass B2B Package', sac: '998554', qty: 1, rate: 685000, discount: 0, gstRate: 5 }] },
    { id: 'PB-06', billNumber: 'PB/26-27/006', vendorInvoiceNumber: 'GVA/26/114', billDate: '2026-08-20', dueDate: '2026-08-25', vendorId: 'VEN-07', bookingId: 'BKG-06', branchId: 'BR-JAI', status: 'Paid', tdsRate: 10, items: [{ description: 'UK Visa Processing & Embassy Slot Fee', sac: '998559', qty: 2, rate: 14500, discount: 0, gstRate: 18 }] },
    { id: 'PB-07', billNumber: 'PB/26-27/007', vendorInvoiceNumber: 'RRF/26/308', billDate: '2026-09-06', dueDate: '2026-09-21', vendorId: 'VEN-06', bookingId: 'BKG-07', branchId: 'BR-DEL', status: 'Paid', tdsRate: 2, items: [{ description: 'Fleet Hire 6 Days Innova + Tempo', sac: '996411', qty: 6, rate: 7000, discount: 0, gstRate: 5 }] },
    { id: 'PB-08', billNumber: 'PB/26-27/008', vendorInvoiceNumber: 'CRD/26/559', billDate: '2026-09-24', dueDate: '2026-10-09', vendorId: 'VEN-10', bookingId: 'BKG-08', branchId: 'BR-JAI', status: 'Partially Paid', tdsRate: 0, items: [{ description: 'Cruise Cabin Wholesale Cost', sac: '998552', qty: 1, rate: 92000, discount: 0, gstRate: 5 }] },
    { id: 'PB-09', billNumber: 'PB/26-27/009', vendorInvoiceNumber: 'AI/DXB/412', billDate: '2026-10-05', dueDate: '2026-10-12', vendorId: 'VEN-02', bookingId: 'BKG-09', branchId: 'BR-JAI', status: 'Overdue', tdsRate: 0, items: [{ description: 'Air India JAI-DXB Wholesale Fare', sac: '998551', qty: 2, rate: 31500, discount: 0, gstRate: 5 }] },
    { id: 'PB-10', billNumber: 'PB/26-27/010', vendorInvoiceNumber: 'TAJ/UDR/619', billDate: '2026-11-04', dueDate: '2026-11-19', vendorId: 'VEN-03', bookingId: 'BKG-11', branchId: 'BR-DEL', status: 'Partially Paid', tdsRate: 2, items: [{ description: 'Udaipur Palace Rooms B2B Cost', sac: '998553', qty: 4, rate: 40500, discount: 0, gstRate: 12 }] },
    { id: 'PB-11', billNumber: 'PB/26-27/011', vendorInvoiceNumber: 'AI/FRA/991', billDate: '2026-11-20', dueDate: '2026-12-10', vendorId: 'VEN-02', bookingId: 'BKG-13', branchId: 'BR-JAI', status: 'Unpaid', tdsRate: 0, items: [{ description: 'Air India DEL-FRA Wholesale Fare', sac: '998551', qty: 2, rate: 72000, discount: 0, gstRate: 12 }] },
    { id: 'PB-12', billNumber: 'PB/26-27/012', vendorInvoiceNumber: 'RRF/26/771', billDate: '2026-11-26', dueDate: '2026-12-11', vendorId: 'VEN-06', bookingId: 'BKG-14', branchId: 'BR-UDR', status: 'Draft', tdsRate: 2, items: [{ description: 'Desert Circuit Coach & Camp Supplier Bill', sac: '998555', qty: 1, rate: 174000, discount: 0, gstRate: 5 }] },
  ];

  const purchaseBills = rawBills.map((bill) => {
    const ven = vendors.find((v) => v.id === bill.vendorId);
    const placeOfSupplyCode = ven?.stateCode || '08';
    const calc = calculateDocumentTotals({
      items: bill.items,
      companyStateCode: company.stateCode,
      placeOfSupplyCode,
      applyTcs: false,
      tdsRate: bill.tdsRate,
    });
    return {
      ...bill,
      placeOfSupplyCode,
      ...calc,
    };
  });

  const getInvTotal = (id) => salesInvoices.find((i) => i.id === id)?.grandTotal || 0;
  const getBillPayable = (id) => purchaseBills.find((b) => b.id === id)?.netPayableAfterTds || 0;

  // 15 Customer Receipts (matching paid & partially paid invoices + advance receipts for BKG-15, BKG-16, BKG-17)
  const customerReceipts = [
    { id: 'RCP-01', receiptNumber: 'RCP/26-27/001', date: '2026-04-15', customerId: 'CUS-01', invoiceId: 'INV-01', bookingId: 'BKG-01', branchId: 'BR-JAI', amount: getInvTotal('INV-01'), paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'NEFT-HDFC-4410', isAdvance: false, notes: 'Full settlement against INV-001' },
    { id: 'RCP-02', receiptNumber: 'RCP/26-27/002', date: '2026-05-10', customerId: 'CUS-04', invoiceId: 'INV-02', bookingId: 'BKG-02', branchId: 'BR-DEL', amount: 200000, paymentMode: 'Bank Transfer', accountId: '1003', referenceNumber: 'RTGS-ICICI-8821', isAdvance: false, notes: '1st installment Thailand package' },
    { id: 'RCP-03', receiptNumber: 'RCP/26-27/003', date: '2026-05-20', customerId: 'CUS-04', invoiceId: 'INV-02', bookingId: 'BKG-02', branchId: 'BR-DEL', amount: round2(getInvTotal('INV-02') - 200000), paymentMode: 'UPI', accountId: '1003', referenceNumber: 'UPI-99881122', isAdvance: false, notes: 'Final balance Thailand package' },
    { id: 'RCP-04', receiptNumber: 'RCP/26-27/004', date: '2026-06-22', customerId: 'CUS-02', invoiceId: 'INV-03', bookingId: 'BKG-03', branchId: 'BR-JAI', amount: getInvTotal('INV-03'), paymentMode: 'Cheque', accountId: '1002', referenceNumber: 'CHQ-554109', isAdvance: false, notes: 'Corporate cheque cleared' },
    { id: 'RCP-05', receiptNumber: 'RCP/26-27/005', date: '2026-07-18', customerId: 'CUS-06', invoiceId: 'INV-04', bookingId: 'BKG-04', branchId: 'BR-JAI', amount: getInvTotal('INV-04'), paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'IMPS-MH-7710', isAdvance: false, notes: 'Full receipt Kerala tour' },
    { id: 'RCP-06', receiptNumber: 'RCP/26-27/006', date: '2026-08-08', customerId: 'CUS-12', invoiceId: 'INV-05', bookingId: 'BKG-05', branchId: 'BR-JAI', amount: 500000, paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'RTGS-GJ-1190', isAdvance: false, notes: 'Advance towards Europe tour' },
    { id: 'RCP-07', receiptNumber: 'RCP/26-27/007', date: '2026-08-21', customerId: 'CUS-12', invoiceId: 'INV-05', bookingId: 'BKG-05', branchId: 'BR-JAI', amount: round2(getInvTotal('INV-05') - 500000), paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'RTGS-GJ-2280', isAdvance: false, notes: 'Balance settlement incl. TCS' },
    { id: 'RCP-08', receiptNumber: 'RCP/26-27/008', date: '2026-08-22', customerId: 'CUS-03', invoiceId: 'INV-06', bookingId: 'BKG-06', branchId: 'BR-JAI', amount: getInvTotal('INV-06'), paymentMode: 'UPI', accountId: '1002', referenceNumber: 'UPI-77123091', isAdvance: false, notes: 'UK Visa fee receipt' },
    { id: 'RCP-09', receiptNumber: 'RCP/26-27/009', date: '2026-09-10', customerId: 'CUS-08', invoiceId: 'INV-07', bookingId: 'BKG-07', branchId: 'BR-DEL', amount: getInvTotal('INV-07'), paymentMode: 'Payment Gateway', accountId: '1003', referenceNumber: 'RAZOR-99102', isAdvance: false, notes: 'Online gateway settlement' },
    { id: 'RCP-10', receiptNumber: 'RCP/26-27/010', date: '2026-10-01', customerId: 'CUS-10', invoiceId: 'INV-08', bookingId: 'BKG-08', branchId: 'BR-JAI', amount: 50000, paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'NEFT-AHM-301', isAdvance: false, notes: 'Partial cruise payment' },
    { id: 'RCP-11', receiptNumber: 'RCP/26-27/011', date: '2026-11-05', customerId: 'CUS-14', invoiceId: 'INV-11', bookingId: 'BKG-11', branchId: 'BR-DEL', amount: 110000, paymentMode: 'Card', accountId: '1003', referenceNumber: 'CORP-VISA-881', isAdvance: false, notes: '50% corporate offsite payment' },
    { id: 'RCP-12', receiptNumber: 'RCP/26-27/012', date: '2026-11-14', customerId: 'CUS-07', invoiceId: 'INV-12', bookingId: 'BKG-12', branchId: 'BR-JAI', amount: getInvTotal('INV-12'), paymentMode: 'UPI', accountId: '1002', referenceNumber: 'UPI-330192', isAdvance: false, notes: 'Insurance payment' },
    { id: 'RCP-13', receiptNumber: 'RCP/26-27/013', date: '2026-11-21', customerId: 'CUS-01', invoiceId: 'INV-13', bookingId: 'BKG-13', branchId: 'BR-JAI', amount: 100000, paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'NEFT-RAJ-5501', isAdvance: false, notes: 'Part payment Frankfurt tickets' },
    { id: 'RCP-14', receiptNumber: 'RCP/26-27/014', date: '2026-11-29', customerId: 'CUS-02', invoiceId: null, bookingId: 'BKG-15', branchId: 'BR-JAI', amount: 50400, paymentMode: 'Cash', accountId: '1001', referenceNumber: 'CASH-RCP-14', isAdvance: true, notes: 'Advance received for Volvo charter' },
    { id: 'RCP-15', receiptNumber: 'RCP/26-27/015', date: '2026-12-02', customerId: 'CUS-04', invoiceId: null, bookingId: 'BKG-17', branchId: 'BR-DEL', amount: 120000, paymentMode: 'Bank Transfer', accountId: '1003', referenceNumber: 'NEFT-DEL-902', isAdvance: true, notes: 'Booking token advance for Dubai NYE' },
  ];

  // 12 Vendor Payments
  const vendorPayments = [
    { id: 'PAY-01', paymentNumber: 'PAY/26-27/001', date: '2026-04-14', vendorId: 'VEN-01', billId: 'PB-01', bookingId: 'BKG-01', branchId: 'BR-JAI', amount: getBillPayable('PB-01'), paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'UTR-IND-101', isAdvance: false, notes: 'IndiGo airfare cleared' },
    { id: 'PAY-02', paymentNumber: 'PAY/26-27/002', date: '2026-05-12', vendorId: 'VEN-04', billId: 'PB-02', bookingId: 'BKG-02', branchId: 'BR-DEL', amount: getBillPayable('PB-02'), paymentMode: 'Bank Transfer', accountId: '1003', referenceNumber: 'UTR-SIAM-202', isAdvance: false, notes: 'Paid net of 5% TDS' },
    { id: 'PAY-03', paymentNumber: 'PAY/26-27/003', date: '2026-06-25', vendorId: 'VEN-03', billId: 'PB-03', bookingId: 'BKG-03', branchId: 'BR-JAI', amount: getBillPayable('PB-03'), paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'UTR-TAJ-303', isAdvance: false, notes: 'Taj invoice settled' },
    { id: 'PAY-04', paymentNumber: 'PAY/26-27/004', date: '2026-07-20', vendorId: 'VEN-09', billId: 'PB-04', bookingId: 'BKG-04', branchId: 'BR-JAI', amount: getBillPayable('PB-04'), paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'UTR-KER-404', isAdvance: false, notes: 'Kerala DMC cleared' },
    { id: 'PAY-05', paymentNumber: 'PAY/26-27/005', date: '2026-08-12', vendorId: 'VEN-05', billId: 'PB-05', bookingId: 'BKG-05', branchId: 'BR-JAI', amount: 400000, paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'UTR-ALP-505', isAdvance: false, notes: 'Europe DMC part 1' },
    { id: 'PAY-06', paymentNumber: 'PAY/26-27/006', date: '2026-08-24', vendorId: 'VEN-05', billId: 'PB-05', bookingId: 'BKG-05', branchId: 'BR-JAI', amount: round2(getBillPayable('PB-05') - 400000), paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'UTR-ALP-506', isAdvance: false, notes: 'Europe DMC final settlement' },
    { id: 'PAY-07', paymentNumber: 'PAY/26-27/007', date: '2026-08-21', vendorId: 'VEN-07', billId: 'PB-06', bookingId: 'BKG-06', branchId: 'BR-JAI', amount: getBillPayable('PB-06'), paymentMode: 'UPI', accountId: '1002', referenceNumber: 'UPI-VISA-607', isAdvance: false, notes: 'Visa desk paid' },
    { id: 'PAY-08', paymentNumber: 'PAY/26-27/008', date: '2026-09-18', vendorId: 'VEN-06', billId: 'PB-07', bookingId: 'BKG-07', branchId: 'BR-DEL', amount: getBillPayable('PB-07'), paymentMode: 'Cheque', accountId: '1003', referenceNumber: 'CHQ-110922', isAdvance: false, notes: 'Transport fleet settled' },
    { id: 'PAY-09', paymentNumber: 'PAY/26-27/009', date: '2026-10-02', vendorId: 'VEN-10', billId: 'PB-08', bookingId: 'BKG-08', branchId: 'BR-JAI', amount: 55000, paymentMode: 'Bank Transfer', accountId: '1002', referenceNumber: 'UTR-CRD-809', isAdvance: false, notes: 'Partial cruise deposit' },
    { id: 'PAY-10', paymentNumber: 'PAY/26-27/010', date: '2026-11-10', vendorId: 'VEN-03', billId: 'PB-10', bookingId: 'BKG-11', branchId: 'BR-DEL', amount: 90000, paymentMode: 'Bank Transfer', accountId: '1003', referenceNumber: 'UTR-TAJ-910', isAdvance: false, notes: 'Udaipur hotel advance' },
    { id: 'PAY-11', paymentNumber: 'PAY/26-27/011', date: '2026-11-12', vendorId: 'VEN-08', billId: null, bookingId: 'BKG-12', branchId: 'BR-JAI', amount: 12390, paymentMode: 'UPI', accountId: '1002', referenceNumber: 'UPI-SAFE-011', isAdvance: true, notes: 'Direct insurance wallet top-up' },
    { id: 'PAY-12', paymentNumber: 'PAY/26-27/012', date: '2026-12-01', vendorId: 'VEN-04', billId: null, bookingId: 'BKG-17', branchId: 'BR-DEL', amount: 85000, paymentMode: 'Bank Transfer', accountId: '1003', referenceNumber: 'UTR-DXB-012', isAdvance: true, notes: 'Dubai hotel block advance' },
  ];

  // 15 Expenses
  const expenses = [
    { id: 'EXP-01', expenseNumber: 'EXP/26-27/001', date: '2026-04-05', category: 'Rent', description: 'Jaipur MI Road Office Rent (Apr-Jun Q1)', amount: 75000, gstRate: 18, gstAmount: 13500, paymentMode: 'Bank Transfer', paymentAccountId: '1002', branchId: 'BR-JAI', vendorName: 'Heritage Estates Jaipur', attachmentName: 'rent_receipt_q1.pdf' },
    { id: 'EXP-02', expenseNumber: 'EXP/26-27/002', date: '2026-04-30', category: 'Salary', description: 'Staff Monthly Payroll - April 2026', amount: 142000, gstRate: 0, gstAmount: 0, paymentMode: 'Bank Transfer', paymentAccountId: '1002', branchId: 'BR-JAI', vendorName: 'Internal Payroll', attachmentName: 'payroll_apr26.pdf' },
    { id: 'EXP-03', expenseNumber: 'EXP/26-27/003', date: '2026-05-15', category: 'Software', description: 'GDS & CRM Annual Subscription', amount: 24000, gstRate: 18, gstAmount: 4320, paymentMode: 'Card', paymentAccountId: '1002', branchId: 'BR-JAI', vendorName: 'Amadeus Travel Tech', attachmentName: 'gds_invoice.pdf' },
    { id: 'EXP-04', expenseNumber: 'EXP/26-27/004', date: '2026-05-31', category: 'Salary', description: 'Staff Monthly Payroll - May 2026', amount: 142000, gstRate: 0, gstAmount: 0, paymentMode: 'Bank Transfer', paymentAccountId: '1002', branchId: 'BR-JAI', vendorName: 'Internal Payroll', attachmentName: '' },
    { id: 'EXP-05', expenseNumber: 'EXP/26-27/005', date: '2026-06-18', category: 'Marketing', description: 'Rajasthan Monsoon Campaign Meta Ads', amount: 18500, gstRate: 18, gstAmount: 3330, paymentMode: 'Card', paymentAccountId: '1003', branchId: 'BR-JAI', vendorName: 'Meta Platforms Demo', attachmentName: 'meta_ads_jun.pdf' },
    { id: 'EXP-06', expenseNumber: 'EXP/26-27/006', date: '2026-07-06', category: 'Rent', description: 'Jaipur HQ Office Rent (Jul-Sep Q2)', amount: 75000, gstRate: 18, gstAmount: 13500, paymentMode: 'Bank Transfer', paymentAccountId: '1002', branchId: 'BR-JAI', vendorName: 'Heritage Estates Jaipur', attachmentName: 'rent_receipt_q2.pdf' },
    { id: 'EXP-07', expenseNumber: 'EXP/26-27/007', date: '2026-07-22', category: 'Electricity', description: 'JVVNL Office Electricity Bill', amount: 8400, gstRate: 0, gstAmount: 0, paymentMode: 'UPI', paymentAccountId: '1002', branchId: 'BR-JAI', vendorName: 'JVVNL Jaipur', attachmentName: '' },
    { id: 'EXP-08', expenseNumber: 'EXP/26-27/008', date: '2026-08-14', category: 'Internet', description: 'Airtel Leased Line Fiber (Half Year)', amount: 12000, gstRate: 18, gstAmount: 2160, paymentMode: 'UPI', paymentAccountId: '1003', branchId: 'BR-DEL', vendorName: 'Bharti Airtel Ltd', attachmentName: '' },
    { id: 'EXP-09', expenseNumber: 'EXP/26-27/009', date: '2026-08-31', category: 'Salary', description: 'Staff Monthly Payroll - August 2026', amount: 142000, gstRate: 0, gstAmount: 0, paymentMode: 'Bank Transfer', paymentAccountId: '1002', branchId: 'BR-JAI', vendorName: 'Internal Payroll', attachmentName: '' },
    { id: 'EXP-10', expenseNumber: 'EXP/26-27/010', date: '2026-09-19', category: 'Advertisement', description: 'Jaipur Times Festive Travel Supplement', amount: 22000, gstRate: 5, gstAmount: 1100, paymentMode: 'Cheque', paymentAccountId: '1002', branchId: 'BR-JAI', vendorName: 'Pink City Media', attachmentName: 'ad_festive.pdf' },
    { id: 'EXP-11', expenseNumber: 'EXP/26-27/011', date: '2026-10-06', category: 'Rent', description: 'Jaipur HQ Office Rent (Oct-Dec Q3)', amount: 75000, gstRate: 18, gstAmount: 13500, paymentMode: 'Bank Transfer', paymentAccountId: '1002', branchId: 'BR-JAI', vendorName: 'Heritage Estates Jaipur', attachmentName: '' },
    { id: 'EXP-12', expenseNumber: 'EXP/26-27/012', date: '2026-10-28', category: 'Transportation', description: 'Airport Meet & Greet Staff Conveyance', amount: 6500, gstRate: 0, gstAmount: 0, paymentMode: 'Cash', paymentAccountId: '1001', branchId: 'BR-JAI', vendorName: 'Local Cab Petty Cash', attachmentName: '' },
    { id: 'EXP-13', expenseNumber: 'EXP/26-27/013', date: '2026-11-12', category: 'Office Supplies', description: 'Travel Wallets, Luggage Tags & Stationery', amount: 9200, gstRate: 12, gstAmount: 1104, paymentMode: 'Cash', paymentAccountId: '1001', branchId: 'BR-JAI', vendorName: 'Bapu Bazaar Printers', attachmentName: '' },
    { id: 'EXP-14', expenseNumber: 'EXP/26-27/014', date: '2026-11-26', category: 'Bank Charges', description: 'Payment Gateway MDR & NEFT Charges', amount: 3800, gstRate: 18, gstAmount: 684, paymentMode: 'Bank Transfer', paymentAccountId: '1003', branchId: 'BR-DEL', vendorName: 'Razorpay / ICICI', attachmentName: '' },
    { id: 'EXP-15', expenseNumber: 'EXP/26-27/015', date: '2026-12-01', category: 'Miscellaneous', description: 'IATA Annual Renewal & Hospitality', amount: 15000, gstRate: 18, gstAmount: 2700, paymentMode: 'Bank Transfer', paymentAccountId: '1002', branchId: 'BR-JAI', vendorName: 'IATA India Demo', attachmentName: 'iata_renewal.pdf' },
  ];

  // 10 Commission Records
  const commissions = [
    { id: 'COM-01', commissionNumber: 'COM/26-27/001', date: '2026-04-28', commissionType: 'Vendor Commission', direction: 'Receivable', partyType: 'Vendor', partyId: 'VEN-01', partyName: 'IndiGo Corporate Desk', bookingId: 'BKG-01', calcBasis: 'Percentage', rate: 3, baseAmount: 45000, amount: 1350, status: 'Received', accountId: '1002', branchId: 'BR-JAI', notes: 'Airline PLB incentive received' },
    { id: 'COM-02', commissionNumber: 'COM/26-27/002', date: '2026-05-30', commissionType: 'Booking Commission', direction: 'Receivable', partyType: 'Vendor', partyId: 'VEN-04', partyName: 'Siam & Bali DMC Holidays', bookingId: 'BKG-02', calcBasis: 'Percentage', rate: 4, baseAmount: 298000, amount: 11920, status: 'Received', accountId: '1003', branchId: 'BR-DEL', notes: 'DMC volume rebate' },
    { id: 'COM-03', commissionNumber: 'COM/26-27/003', date: '2026-06-29', commissionType: 'Employee Commission', direction: 'Payable', partyType: 'Employee', partyId: 'EMP-04', partyName: 'Riya Chauhan', bookingId: 'BKG-03', calcBasis: 'Percentage', rate: 3, baseAmount: 144000, amount: 4320, status: 'Paid', accountId: '1002', branchId: 'BR-UDR', notes: 'Sales executive incentive' },
    { id: 'COM-04', commissionNumber: 'COM/26-27/004', date: '2026-07-31', commissionType: 'Vendor Commission', direction: 'Receivable', partyType: 'Vendor', partyId: 'VEN-09', partyName: 'Kerala Backwaters Resorts', bookingId: 'BKG-04', calcBasis: 'Percentage', rate: 5, baseAmount: 101000, amount: 5050, status: 'Received', accountId: '1002', branchId: 'BR-JAI', notes: 'Resort override commission' },
    { id: 'COM-05', commissionNumber: 'COM/26-27/005', date: '2026-09-14', commissionType: 'Employee Commission', direction: 'Payable', partyType: 'Employee', partyId: 'EMP-03', partyName: 'Kabir Bhatia', bookingId: 'BKG-05', calcBasis: 'Percentage', rate: 2, baseAmount: 820000, amount: 16400, status: 'Paid', accountId: '1002', branchId: 'BR-JAI', notes: 'Europe tour closing bonus' },
    { id: 'COM-06', commissionNumber: 'COM/26-27/006', date: '2026-09-29', commissionType: 'Agent Commission', direction: 'Payable', partyType: 'Agent', partyId: 'EMP-05', partyName: 'Manish Solanki', bookingId: 'BKG-06', calcBasis: 'Fixed', rate: 2500, baseAmount: 38000, amount: 2500, status: 'Paid', accountId: '1002', branchId: 'BR-JAI', notes: 'B2B sub-agent payout' },
    { id: 'COM-07', commissionNumber: 'COM/26-27/007', date: '2026-10-19', commissionType: 'Vendor Commission', direction: 'Receivable', partyType: 'Vendor', partyId: 'VEN-10', partyName: 'Cordelia & Ocean Cruise Partner', bookingId: 'BKG-08', calcBasis: 'Percentage', rate: 6, baseAmount: 92000, amount: 5520, status: 'Receivable', accountId: '1002', branchId: 'BR-JAI', notes: 'Cruise GSA commission pending' },
    { id: 'COM-08', commissionNumber: 'COM/26-27/008', date: '2026-11-24', commissionType: 'Agent Commission', direction: 'Payable', partyType: 'Agent', partyId: 'EMP-06', partyName: 'Deepak Khanna', bookingId: 'BKG-11', calcBasis: 'Fixed', rate: 5000, baseAmount: 196000, amount: 5000, status: 'Payable', accountId: '1003', branchId: 'BR-DEL', notes: 'Due after full receipt' },
    { id: 'COM-09', commissionNumber: 'COM/26-27/009', date: '2026-11-28', commissionType: 'Vendor Commission', direction: 'Receivable', partyType: 'Vendor', partyId: 'VEN-08', partyName: 'SafeTrip Travel Insurance', bookingId: 'BKG-12', calcBasis: 'Percentage', rate: 15, baseAmount: 14500, amount: 2175, status: 'Received', accountId: '1002', branchId: 'BR-JAI', notes: 'Insurance brokerage credited' },
    { id: 'COM-10', commissionNumber: 'COM/26-27/010', date: '2026-12-03', commissionType: 'Booking Commission', direction: 'Receivable', partyType: 'Vendor', partyId: 'VEN-02', partyName: 'Air India Consolidator Hub', bookingId: 'BKG-13', calcBasis: 'Percentage', rate: 2.5, baseAmount: 144000, amount: 3600, status: 'Receivable', accountId: '1002', branchId: 'BR-JAI', notes: 'International sector Q3 incentive' },
  ];

  // Credit Notes & Debit Notes
  const creditNotes = [
    {
      id: 'CN-01', noteNumber: 'CN/26-27/001', date: '2026-10-28', customerId: 'CUS-09', invoiceId: 'INV-10', bookingId: 'BKG-10', branchId: 'BR-UDR',
      reason: 'Bali Tour cancelled due to medical emergency', taxableAmount: 185000, gstRate: 5, cgst: 4625, sgst: 4625, igst: 0, totalGst: 9250, grandTotal: 194250, status: 'Issued',
    },
    {
      id: 'CN-02', noteNumber: 'CN/26-27/002', date: '2026-11-22', customerId: 'CUS-03', invoiceId: 'INV-06', bookingId: 'BKG-06', branchId: 'BR-JAI',
      reason: 'Goodwill discount adjustment on courier charges', taxableAmount: 1000, gstRate: 18, cgst: 90, sgst: 90, igst: 0, totalGst: 180, grandTotal: 1180, status: 'Issued',
    },
  ];

  const debitNotes = [
    {
      id: 'DN-01', noteNumber: 'DN/26-27/001', date: '2026-09-28', vendorId: 'VEN-06', billId: 'PB-07', bookingId: 'BKG-07', branchId: 'BR-DEL',
      reason: 'Toll & parking overbilling adjustment', taxableAmount: 2000, gstRate: 5, cgst: 0, sgst: 0, igst: 100, totalGst: 100, grandTotal: 2100, status: 'Issued',
    },
    {
      id: 'DN-02', noteNumber: 'DN/26-27/002', date: '2026-11-18', vendorId: 'VEN-03', billId: 'PB-10', bookingId: 'BKG-11', branchId: 'BR-DEL',
      reason: '1 room early check-out credit', taxableAmount: 8000, gstRate: 12, cgst: 480, sgst: 480, igst: 0, totalGst: 960, grandTotal: 8960, status: 'Issued',
    },
  ];

  // 5 Refund Records
  const refunds = [
    { id: 'REF-01', refundNumber: 'REF/26-27/001', date: '2026-10-30', refundType: 'Customer Refund', refundScope: 'Partial Refund', partyId: 'CUS-09', partyName: 'Dr. Kavita Joshi', bookingId: 'BKG-10', referenceDoc: 'INV-10 / CN-01', grossAmount: 50000, cancellationCharges: 7500, netRefundAmount: 42500, paymentMode: 'Bank Transfer', accountId: '1002', status: 'Processed', branchId: 'BR-UDR', notes: 'Advance refunded after cancellation charges' },
    { id: 'REF-02', refundNumber: 'REF/26-27/002', date: '2026-11-01', refundType: 'Vendor Refund', refundScope: 'Partial Refund', partyId: 'VEN-04', partyName: 'Siam & Bali DMC Holidays', bookingId: 'BKG-10', referenceDoc: 'SIAM-BAL-612', grossAmount: 45000, cancellationCharges: 5000, netRefundAmount: 40000, paymentMode: 'Bank Transfer', accountId: '1002', status: 'Processed', branchId: 'BR-UDR', notes: 'Supplier refund received from Bali DMC' },
    { id: 'REF-03', refundNumber: 'REF/26-27/003', date: '2026-11-20', refundType: 'Customer Refund', refundScope: 'Full Refund', partyId: 'CUS-03', partyName: 'Vikramaditya Rathore', bookingId: 'BKG-20', referenceDoc: 'WNT-BKG-2620', grossAmount: 10000, cancellationCharges: 0, netRefundAmount: 10000, paymentMode: 'UPI', accountId: '1002', status: 'Processed', branchId: 'BR-JAI', notes: 'Token refunded for cancelled SUV trip' },
    { id: 'REF-04', refundNumber: 'REF/26-27/004', date: '2026-11-24', refundType: 'Vendor Refund', refundScope: 'Full Refund', partyId: 'VEN-06', partyName: 'Royal Rajasthan Fleet & Coaches', bookingId: 'BKG-20', referenceDoc: 'RRF-FORT-209', grossAmount: 8000, cancellationCharges: 0, netRefundAmount: 8000, paymentMode: 'Bank Transfer', accountId: '1002', status: 'Processed', branchId: 'BR-JAI', notes: 'Fleet deposit reversed by vendor' },
    { id: 'REF-05', refundNumber: 'REF/26-27/005', date: '2026-12-02', refundType: 'Customer Refund', refundScope: 'Partial Refund', partyId: 'CUS-10', partyName: 'Karanveer Patel', bookingId: 'BKG-08', referenceDoc: 'WNT/26-27/008', grossAmount: 5000, cancellationCharges: 1000, netRefundAmount: 4000, paymentMode: 'Bank Transfer', accountId: '1002', status: 'Pending', branchId: 'BR-JAI', notes: 'Shore excursion cancellation refund pending approval' },
  ];

  // Bank Contra / Reconciliation Demo Transactions
  const bankTransactions = [
    { id: 'BT-01', date: '2026-05-05', type: 'Contra Transfer', fromAccountId: '1002', toAccountId: '1001', amount: 25000, referenceNumber: 'CASH-WDL-01', description: 'Cash withdrawal from HDFC for Jaipur office petty cash', branchId: 'BR-JAI', reconciled: true },
    { id: 'BT-02', date: '2026-08-18', type: 'Contra Transfer', fromAccountId: '1002', toAccountId: '1003', amount: 150000, referenceNumber: 'TRF-HDFC-ICICI', description: 'Inter-bank transfer to ICICI Delhi operations account', branchId: 'BR-DEL', reconciled: true },
    { id: 'BT-03', date: '2026-11-29', type: 'Contra Transfer', fromAccountId: '1001', toAccountId: '1002', amount: 40000, referenceNumber: 'CASH-DEP-03', description: 'Cash deposit into HDFC Bank MI Road branch', branchId: 'BR-JAI', reconciled: false },
  ];

  // Travel Documents
  const travelDocuments = [
    { id: 'DOC-01', title: 'Thailand E-Tickets & Boarding', docType: 'Flight Ticket', bookingId: 'BKG-02', customerId: 'CUS-04', referenceNo: 'TG-316-ETKT', issueDate: '2026-05-15', expiryDate: '2026-05-28', fileName: 'thailand_eticket.pdf', fileSize: '420 KB', status: 'Verified', notes: 'Thai Airways confirmed PNR' },
    { id: 'DOC-02', title: 'Europe Schengen Visas (Goenka)', docType: 'Visa', bookingId: 'BKG-05', customerId: 'CUS-12', referenceNo: 'SCH-IND-8812', issueDate: '2026-08-16', expiryDate: '2026-10-15', fileName: 'goenka_schengen_visa.pdf', fileSize: '680 KB', status: 'Verified', notes: 'Multiple entry Schengen C visa' },
    { id: 'DOC-03', title: 'Harshvardhan Goenka Passport', docType: 'Passport', bookingId: 'BKG-05', customerId: 'CUS-12', referenceNo: 'P9011221', issueDate: '2021-04-10', expiryDate: '2031-04-09', fileName: 'passport_hgoenka.pdf', fileSize: '510 KB', status: 'Verified', notes: 'Valid > 6 months' },
    { id: 'DOC-04', title: 'Taj Rambagh Palace Voucher', docType: 'Hotel Voucher', bookingId: 'BKG-03', customerId: 'CUS-02', referenceNo: 'TAJ-CONF-5521', issueDate: '2026-06-18', expiryDate: '2026-06-28', fileName: 'taj_voucher.pdf', fileSize: '310 KB', status: 'Verified', notes: 'Breakfast & airport pickup included' },
    { id: 'DOC-05', title: 'SafeTrip Schengen Policy #901', docType: 'Insurance', bookingId: 'BKG-12', customerId: 'CUS-07', referenceNo: 'SAFE-SCH-901', issueDate: '2026-11-14', expiryDate: '2026-12-26', fileName: 'schengen_policy_neha.pdf', fileSize: '295 KB', status: 'Verified', notes: 'EUR 50,000 coverage' },
    { id: 'DOC-06', title: 'Air India DEL-FRA Tickets', docType: 'Flight Ticket', bookingId: 'BKG-13', customerId: 'CUS-01', referenceNo: 'AI-FRA-2291', issueDate: '2026-11-22', expiryDate: '2026-12-21', fileName: 'ai_frankfurt_tkt.pdf', fileSize: '390 KB', status: 'Verified', notes: 'Ready for upcoming departure' },
    { id: 'DOC-07', title: 'Rajasthan Desert Tour Voucher', docType: 'Hotel Voucher', bookingId: 'BKG-14', customerId: 'CUS-11', referenceNo: 'RRF-DES-449', issueDate: '2026-11-28', expiryDate: '2026-12-26', fileName: 'desert_circuit_voucher.pdf', fileSize: '445 KB', status: 'Pending Review', notes: 'Awaiting Sam Sand Dunes camp confirmation' },
  ];

  // Auto-generate balanced double-entry Journal Entries from all posted transactions!
  const journalEntries = [];

  salesInvoices
    .filter((inv) => inv.status !== 'Draft' && inv.status !== 'Cancelled')
    .forEach((inv) => {
      const cust = customers.find((c) => c.id === inv.customerId);
      journalEntries.push(buildSalesInvoiceJournal(inv, cust?.companyName || cust?.name || 'Customer'));
    });

  purchaseBills
    .filter((bill) => bill.status !== 'Draft' && bill.status !== 'Cancelled')
    .forEach((bill) => {
      const ven = vendors.find((v) => v.id === bill.vendorId);
      journalEntries.push(buildPurchaseBillJournal(bill, ven?.name || 'Vendor'));
    });

  customerReceipts.forEach((rcp) => {
    const cust = customers.find((c) => c.id === rcp.customerId);
    const acc = bankAccounts.find((b) => b.id === rcp.accountId);
    journalEntries.push(buildCustomerReceiptJournal(rcp, cust?.companyName || cust?.name || 'Customer', acc?.name));
  });

  vendorPayments.forEach((pay) => {
    const ven = vendors.find((v) => v.id === pay.vendorId);
    const acc = bankAccounts.find((b) => b.id === pay.accountId);
    journalEntries.push(buildVendorPaymentJournal(pay, ven?.name || 'Vendor', acc?.name));
  });

  expenses.forEach((exp) => {
    const acc = bankAccounts.find((b) => b.id === exp.paymentAccountId);
    journalEntries.push(buildExpenseJournal(exp, acc?.name));
  });

  creditNotes.forEach((cn) => {
    const cust = customers.find((c) => c.id === cn.customerId);
    journalEntries.push(buildCreditNoteJournal(cn, cust?.companyName || cust?.name || 'Customer'));
  });

  debitNotes.forEach((dn) => {
    const ven = vendors.find((v) => v.id === dn.vendorId);
    journalEntries.push(buildDebitNoteJournal(dn, ven?.name || 'Vendor'));
  });

  refunds
    .filter((r) => r.status === 'Processed')
    .forEach((ref) => {
      const acc = bankAccounts.find((b) => b.id === ref.accountId);
      journalEntries.push(buildRefundJournal(ref, ref.partyName, acc?.name));
    });

  commissions.forEach((com) => {
    const acc = bankAccounts.find((b) => b.id === com.accountId);
    journalEntries.push(buildCommissionJournal(com, acc?.name));
  });

  bankTransactions.forEach((bt) => {
    const fromAcc = bankAccounts.find((b) => b.id === bt.fromAccountId);
    const toAcc = bankAccounts.find((b) => b.id === bt.toAccountId);
    journalEntries.push(buildBankTransferJournal(bt, fromAcc?.name, toAcc?.name));
  });

  // Add 1 manual depreciation/provision journal entry for completeness
  journalEntries.push(
    createBalancedEntry({
      id: 'JE-MAN-001',
      voucherNo: 'JV-26-001',
      date: '2026-11-30',
      voucherType: 'Journal',
      narration: 'Monthly office stationery & accrued utility adjustment',
      referenceType: 'Manual',
      referenceId: 'MAN-001',
      referenceNumber: 'JV-26-001',
      branchId: 'BR-JAI',
      lines: [
        { accountId: '5002', accountName: 'Office & Admin Expenses', debit: 4500, credit: 0 },
        { accountId: '1001', accountName: 'Cash in Hand', debit: 0, credit: 4500 },
      ],
    })
  );

  journalEntries.sort((a, b) => (a.date < b.date ? 1 : -1));

  // Users & Roles
  const roleDefinitions = [
    { role: 'Business Owner', permissions: { read: true, create: true, edit: true, delete: true, accounting: true, tax: true, admin: true } },
    { role: 'Accountant', permissions: { read: true, create: true, edit: true, delete: false, accounting: true, tax: true, admin: false } },
    { role: 'Booking Manager', permissions: { read: true, create: true, edit: true, delete: false, accounting: false, tax: false, admin: false } },
    { role: 'Sales Executive', permissions: { read: true, create: true, edit: true, delete: false, accounting: false, tax: false, admin: false } },
    { role: 'Employee', permissions: { read: true, create: false, edit: false, delete: false, accounting: false, tax: false, admin: false } },
    { role: 'Travel Agent', permissions: { read: true, create: true, edit: false, delete: false, accounting: false, tax: false, admin: false } },
  ];

  const users = [
    { id: 'USR-01', name: 'Aarav Rathore', email: 'aarav@wandernestdemo.in', role: 'Business Owner', branchAccess: ['BR-JAI', 'BR-UDR', 'BR-DEL'], status: 'Active', lastLogin: '2026-12-04 09:15' },
    { id: 'USR-02', name: 'Nandini Kulkarni', email: 'nandini@wandernestdemo.in', role: 'Accountant', branchAccess: ['BR-JAI', 'BR-UDR', 'BR-DEL'], status: 'Active', lastLogin: '2026-12-04 08:45' },
    { id: 'USR-03', name: 'Kabir Bhatia', email: 'kabir@wandernestdemo.in', role: 'Booking Manager', branchAccess: ['BR-JAI', 'BR-DEL'], status: 'Active', lastLogin: '2026-12-03 18:20' },
    { id: 'USR-04', name: 'Riya Chauhan', email: 'riya@wandernestdemo.in', role: 'Sales Executive', branchAccess: ['BR-UDR'], status: 'Active', lastLogin: '2026-12-03 17:10' },
    { id: 'USR-05', name: 'Manish Solanki', email: 'manish.agent@demo.in', role: 'Travel Agent', branchAccess: ['BR-JAI'], status: 'Active', lastLogin: '2026-12-02 15:05' },
  ];

  const notifications = [
    { id: 'NOT-01', title: 'Overdue Invoice WNT/26-27/008', message: 'Patel Ceramics Hub owes balance on Lakshadweep Cruise invoice (Due 23 Oct 2026).', type: 'warning', date: '2026-12-04', read: false, link: '/invoices' },
    { id: 'NOT-02', title: 'Overdue Invoice WNT/26-27/009', message: 'Priya Sharma invoice for Dubai Airfare is overdue since 19 Oct 2026.', type: 'warning', date: '2026-12-03', read: false, link: '/invoices' },
    { id: 'NOT-03', title: 'Upcoming Departure: Volvo Charter', message: 'Mehta Textiles group departure to Udaipur scheduled on 10 Dec 2026.', type: 'info', date: '2026-12-03', read: false, link: '/bookings' },
    { id: 'NOT-04', title: 'Vendor Bill Overdue: Air India', message: 'Purchase Bill PB/26-27/009 (₹66,150) is overdue for settlement.', type: 'alert', date: '2026-12-02', read: true, link: '/bills' },
    { id: 'NOT-05', title: 'GSTR-3B Monthly Review Ready', message: 'November 2026 Output GST and Input ITC figures compiled for review.', type: 'success', date: '2026-12-01', read: true, link: '/gst' },
  ];

  const auditLogs = [
    { id: 'AUD-01', timestamp: '2026-12-04 09:16:12', user: 'Aarav Rathore', module: 'Dashboard', action: 'Viewed Financial Overview (FY 2026-27)', details: 'Branch: All Branches' },
    { id: 'AUD-02', timestamp: '2026-12-03 18:10:04', user: 'Kabir Bhatia', module: 'Bookings', action: 'Created Booking WNT-BKG-2618', details: 'Customer: Goenka Jewels Jaipur (Singapore Airfare)' },
    { id: 'AUD-03', timestamp: '2026-12-02 16:40:22', user: 'Nandini Kulkarni', module: 'Customer Receipts', action: 'Posted Receipt RCP/26-27/015', details: '₹1,20,000.00 advance from Kapoor FinServe Delhi' },
    { id: 'AUD-04', timestamp: '2026-12-02 14:15:09', user: 'Nandini Kulkarni', module: 'Sales Invoices', action: 'Saved Draft Invoice WNT/26-27/015', details: 'Linked to WNT-BKG-2617' },
    { id: 'AUD-05', timestamp: '2026-12-01 11:30:48', user: 'Nandini Kulkarni', module: 'Vendor Payments', action: 'Recorded Advance PAY/26-27/012', details: '₹85,000.00 to Siam & Bali DMC Holidays' },
  ];

  return {
    company,
    branches,
    numberSeries,
    gstConfig: DEFAULT_GST_CONFIG,
    tcsConfig: DEFAULT_TCS_CONFIG,
    paymentSettings: {
      defaultReceiptAccountId: '1002',
      defaultPaymentAccountId: '1002',
      upiId: 'wandernest.demo@hdfcbank',
      enablePaymentGateway: true,
    },
    chartOfAccounts: DEFAULT_CHART_OF_ACCOUNTS,
    bankAccounts,
    customers,
    vendors,
    employeesAgents,
    bookings,
    quotations,
    salesInvoices,
    purchaseBills,
    customerReceipts,
    vendorPayments,
    expenses,
    commissions,
    creditNotes,
    debitNotes,
    refunds,
    bankTransactions,
    travelDocuments,
    journalEntries,
    roleDefinitions,
    users,
    notifications,
    auditLogs,
    activeUserId: 'USR-01',
    activeBranchId: 'ALL',
    activeFinancialYear: '2026-27',
  };
}
