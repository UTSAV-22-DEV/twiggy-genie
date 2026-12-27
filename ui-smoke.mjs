import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true});
try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:900}});
  page.setDefaultTimeout(12000);
  await page.goto('http://127.0.0.1:3000/',{waitUntil:'domcontentloaded'});
  await page.getByText('Try as guest',{exact:false}).click();
  await page.getByText('Something spicy under ₹300',{exact:true}).click();
  await page.getByText('Yes, order',{exact:true}).click();
  await page.getByText(/Order placed ·/).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByText('Cancel order',{exact:true}).first().click();
  await page.getByText(/Latest order · CANCELLED/).waitFor();
  await page.close();
  console.log('Guest order and cancellation passed at width',width);
 }
}finally{await browser.close()}
