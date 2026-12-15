// Shared browser launch for the optional Playwright suites.
// Defaults to Microsoft Edge. IFOOD_PIP_CHANNEL selects another installed
// channel (e.g. "chrome"); IFOOD_PIP_EXECUTABLE points to a Chromium binary.
// IFOOD_PIP_EXTENSION loads another unpacked copy (e.g. the extracted ZIP).
// Every run uses a temporary profile and synthetic responses only.
const {chromium}=require('playwright');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const extension=path.resolve(process.env.IFOOD_PIP_EXTENSION || root);
function launchOptions(extra={}) {
  const options={headless:false,viewport:null,...extra,
    args:['--disable-extensions-except='+extension,'--load-extension='+extension,...(extra.args||[])]};
  if(process.env.IFOOD_PIP_EXECUTABLE) {
    options.executablePath=process.env.IFOOD_PIP_EXECUTABLE;
    if(process.getuid?.()===0) options.args.push('--no-sandbox');
  } else options.channel=process.env.IFOOD_PIP_CHANNEL || 'msedge';
  return options;
}
const launch=(profile,extra)=>chromium.launchPersistentContext(profile,launchOptions(extra));
module.exports={launch,launchOptions,root};
