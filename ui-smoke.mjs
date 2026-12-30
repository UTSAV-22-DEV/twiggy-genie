import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:900}});
 page.setDefaultTimeout(12000);
 const email=crypto.randomUUID()+'@example.invalid',password=crypto.randomUUID();
 await page.goto('http://127.0.0.1:3000/');
 await page.getByRole('link',{name:'privacy notice and terms'}).click();
 assert.ok(await page.locator('#privacy').evaluate(el=>el.open));
 await page.getByPlaceholder('Email').fill(email);
 await page.getByPlaceholder(/Password/).fill(password);
 await page.getByLabel('Delivery address').fill('Demo');
 await page.getByRole('button',{name:'Sign up',exact:true}).click();
 await page.getByText('Log out',{exact:true}).click();
 await page.getByText('Log in instead').click();
 await page.getByPlaceholder('Email').fill(email);
 await page.getByPlaceholder(/Password/).fill(password);
 await page.getByRole('button',{name:'Log in',exact:true}).click();
 await page.getByText('Edit profile',{exact:true}).click();
 await page.getByText('Delete account',{exact:true}).click();
 await page.getByLabel(/Current password/).fill(password);
 await page.getByLabel('Type DELETE to confirm').fill('DELETE');
 await page.getByRole('button',{name:'Permanently delete',exact:true}).click();
 await page.getByText('Create your account',{exact:true}).waitFor();
 await page.close();
 console.log('Signup, notice, logout, login and deletion passed');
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
