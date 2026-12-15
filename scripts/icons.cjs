// Renders the extension icons from the SVG sources (development only).
//   NODE_PATH=<playwright install> node scripts/icons.cjs
// - icons/icon128.png: Chrome Web Store icon guideline — 96 × 96 artwork
//   with 16 px of transparent padding per side.
// - icons/icon48.png: icons/icon.svg at full size (extensions page).
// - icons/icon16.png: icons/icon-16.svg, drawn on the pixel grid (toolbar).
// - store-assets/store-logo-300.png: README/brand use.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');
const {root}=require('../tests/launch.cjs');
const read=file=>fs.readFileSync(path.join(root,file),'utf8').replace(/ width="\d+" height="\d+"/,'');
const jobs=[
  // The squircle spans 8–120 in the 128 viewBox: crop to it so it fills 96 px.
  {svg:read('icons/icon.svg').replace('viewBox="0 0 128 128"','viewBox="8 8 112 112"'),size:128,art:96,out:'icons/icon128.png'},
  {svg:read('icons/icon.svg'),size:48,art:48,out:'icons/icon48.png'},
  {svg:read('icons/icon-16.svg'),size:16,art:16,out:'icons/icon16.png'},
  {svg:read('icons/icon.svg'),size:300,art:300,out:'store-assets/store-logo-300.png'}
];
(async()=>{
  const browser=await chromium.launch(process.env.IFOOD_PIP_EXECUTABLE?{executablePath:process.env.IFOOD_PIP_EXECUTABLE,args:process.getuid?.()===0?['--no-sandbox']:[]}:{channel:process.env.IFOOD_PIP_CHANNEL||'msedge'});
  try {
    for(const job of jobs) {
      const page=await browser.newPage({viewport:{width:job.size,height:job.size},deviceScaleFactor:1});
      const pad=(job.size-job.art)/2;
      await page.setContent(`<html><body style="margin:0;background:transparent"><div style="position:absolute;left:${pad}px;top:${pad}px;width:${job.art}px;height:${job.art}px">${job.svg.replace('<svg',`<svg width="${job.art}" height="${job.art}"`)}</div></body></html>`);
      await page.screenshot({path:path.join(root,job.out),omitBackground:true,clip:{x:0,y:0,width:job.size,height:job.size}});
      await page.close();console.log('wrote',job.out);
    }
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
