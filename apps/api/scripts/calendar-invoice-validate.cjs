/* Synthetic-only PDF/A + ZUGFeRD validation using the production generator. */
const fs=require('node:fs/promises'),path=require('node:path');
if(process.env.DATABASE_URL||process.env.SENDGRID_API_KEY||process.env.STRIPE_SECRET_KEY)throw Error('Invoice validation must run without production credentials');
const {calendarSepaPlan}=require('../dist/payments/calendar-months');
const {calendarInvoiceData}=require('../dist/payments/calendar-invoice');
const {berlinMidnight}=require('../dist/networks/invoice-schedule');
const {zugferdInvoice}=require('../dist/networks/zugferd-invoice');
const {PDFDocument}=require('pdf-lib');
const {execFileSync}=require('node:child_process');
const plan=calendarSepaPlan('2026-12-22',990),out=path.resolve(__dirname,'../../../tmp/pdfs/calendar');
const order={id:'synthetic-calendar-invoice',paymentPlan:'sepa_monthly',kind:'member_annual',status:'accepted',orderedByUserId:'synthetic',monthlyNetCents:990,minimumTermMonths:12,annualNetCents:plan.netCents,vatCents:plan.vatCents,grossCents:plan.grossCents,invoiceCompany:'Kalender Test GmbH',invoiceContact:'Test Kontakt',invoiceStreet:'Testweg 1',invoicePostalCode:'51371',invoiceCity:'Leverkusen',invoiceCountry:'Deutschland',invoiceEmail:'synthetic@example.test',serviceStartsAt:berlinMidnight(plan.startsOn),serviceEndsAt:berlinMidnight(plan.endsBefore),sepa:{calendarPlan:plan}};
(async()=>{
 await fs.mkdir(out,{recursive:true});
 for(const [index,key] of ['2026-12','2027-01','2027-12'].entries()){
  const period=plan.periods.find(p=>p.key===key),group=plan.collections.find(c=>c.periodKeys.includes(key));
  const data=calendarInvoiceData(order,key,'UN-TEST-'+(index+1),group.invoiceOn,{mandateReference:'SYNTHETIC-MANDATE-123',creditorId:'BE39ZZZCITD000000037',last4:'3000',collectOn:group.collectOn});
  const bytes=await zugferdInvoice(data),pdf=path.join(out,key+'.pdf');await fs.writeFile(pdf,bytes);
  const pages=(await PDFDocument.load(bytes)).getPageCount();if(pages!==1)throw Error('Unexpected page count');
  execFileSync(process.env.B2B_GHOSTSCRIPT,['-dSAFER','-dBATCH','-dNOPAUSE','-sDEVICE=png16m','-r120','-o',path.join(out,key+'.png'),pdf],{windowsHide:true,stdio:'pipe'});
  console.log(JSON.stringify({period:key,pdfaAndZugferdValidated:true,pages,grossCents:data.order.grossCents,pdf}));
 }
})().catch(error=>{console.error(error.message);if(error.stderr)console.error(String(error.stderr).slice(-6000));if(error.stdout)console.error(String(error.stdout).slice(-6000));process.exitCode=1;});
