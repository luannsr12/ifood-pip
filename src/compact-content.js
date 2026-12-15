// Compact courier identity: first name and the second name's initial.
function courierName(text) {
  const words=text.trim().split(/\s+/).filter(Boolean);
  return words.length>1 ? words[0]+' '+Array.from(words[1])[0].toLocaleUpperCase()+'.' : words[0] || '';
}
module.exports={courierName};
