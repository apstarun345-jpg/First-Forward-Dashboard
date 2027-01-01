// v3.125.1107 — a pasted WhatsApp message without ":" after the labels fills name, mobile, pincode, ID and address (Agents Address + label window)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.addEventListener = () => {};
require('../config.js'); require('../util.js'); require('../addressBook.js');
const { parse, split } = globalThis.FF.addressBook;
const is = (text, want) => { const r = parse(text); for (const [k, v] of Object.entries(want)) assert.equal(r[k], v, `${k} of ${JSON.stringify(text.slice(0, 40))}: ${r[k]}`); };
test('labels without a colon', () => {
  is('Name Test Agent One \n\nMob 9000000001\n\nAdress..Sample Toll Plaza Testpur North District \n\nPIN code 700001\n\nId  100000001\n\nTag Requirment \nVC16 =10', { name: 'Test Agent One', mobile: '9000000001', pincode: '700001', id: '100000001', address: 'Sample Toll Plaza Testpur North District 700001' });
  is('Name. TEST AGENT TWO\n\nMob. 9000000002\n\nAdress.. Sample Road Near Post Office\n\nPIN code. 400001\n\nId.APS00001\n\nCourier Partner - Delhivery/Dtdc\nVC5 = 10', { name: 'TEST AGENT TWO', mobile: '9000000002', pincode: '400001', id: 'APS00001', address: 'Sample Road Near Post Office 400001' });
  is('Name - Test Agent Three\n\nMobile No. - 9000000003\n\nAddress - S/O Sample Name Tehsil Testpur\n\nJaipur Rajasthan - 302001\n\nVc-04-15 tag', { name: 'Test Agent Three', mobile: '9000000003', pincode: '302001', address: 'S/O Sample Name Tehsil Testpur, Jaipur Rajasthan - 302001' });
});
test('no labels at all, and with colons, as before', () => {
  is('TEST AGENT FOUR\n9000000004\nVillage Samplepur, post Testganj, District Sample (U.P.) 226001', { name: 'TEST AGENT FOUR', mobile: '9000000004', pincode: '226001' });
  is('PIN Code: 123001 , Name: Test Person, Mobile: 9000000005, Address: Ward 4, Rewari', { name: 'Test Person', mobile: '9000000005', pincode: '123001' });
});
test('a message with blank lines between its labels is one person; two "Name" lines are two', () => {
  assert.equal(split('Name Test Agent One \n\nMob 9000000001\n\nAdress..Sample Toll Plaza\n\nPIN code 700001').length, 1);
  assert.equal(split('Name Test Agent One\nMob 9000000001\nAdress Testpur\n\nName Test Person\nMob 9000000005\nAddress Rewari').length, 2);
});
