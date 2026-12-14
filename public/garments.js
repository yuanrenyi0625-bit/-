/* Original schematic drawings for demonstration only. No photographic content. */
function garmentArt(item) {
  const name = item.name, cat = item.category;
  const dye = /^#[a-f0-9]{6}$/i.test(item.hex) ? item.hex : '#ddcdb7';
  const check = /格/.test(name + item.pattern), stripe = /条纹/.test(name + item.pattern);
  const print = check || stripe ? '<path d="M0 3H12'+(check?'M3 0V12':'')+'" stroke="#736056" stroke-opacity=".34" fill="none"/>' : '';
  const shape = d => '<path fill="url(#fabric)" d="'+d+'"/>';
  const seam = d => '<path fill="none" d="'+d+'"/>';
  let body;
  if(cat==='下装' && /裙/.test(name)){
    const h=/短/.test(name)?130:178;
    body=shape('M59 38H141L165 '+h+'Q100 '+(h+12)+' 35 '+h+'Z')+
      seam('M57 48H143M100 49V'+(h+5)+'M75 49L63 '+(h+2)+'M125 49L137 '+(h+2));
  }else if(cat==='下装'){
    const w=/阔腿|宽松/.test(name)?32:46;
    body=shape('M58 16H142L'+(200-w)+' 181L108 185L100 77L92 185L'+w+' 181Z')+
      seam('M57 26H143M100 26V61L106 56V27M77 26Q74 42 55 44M123 26Q126 42 145 44');
  }else if(cat==='鞋履'){
    const h=/靴/.test(name)?44:87;
    body=shape('M34 '+h+'H83Q101 115 158 121Q185 125 178 146H25Q21 120 34 '+h+'Z')+
      seam('M25 137H179M92 92L80 103M103 100L92 110M114 108L105 117');
  }else if(cat==='配饰'){
    body=/帽/.test(name)?shape('M34 113Q39 44 97 53Q149 58 146 105L180 124Q160 135 120 116Z')+seam('M97 53Q119 66 120 116L146 105'):
      /围巾|领带/.test(name)?shape('M43 38L80 22L152 160L116 176Z M67 60L134 32L141 159L111 166L108 68L87 80Z'):
      /袜/.test(name)?shape('M91 24H140V143L74 178Q25 177 45 145L91 116Z')+seam('M91 39H140'):
      seam('M70 88Q70 8 100 16Q130 8 130 88')+shape('M49 76H151L173 161H27Z')+seam('M48 83L100 119L152 83');
  }else{
    const h=/大衣|风衣|长款|连衣裙/.test(name)?184:150;
    const sleeve=/马甲|背心|无袖/.test(name)?'L53 79':/短袖|T恤|Polo/i.test(name)?'L21 72L45 87L54 72':'L9 137L32 145L51 76';
    const side='M80 32L47 42'+sleeve+'L47 '+h+'H100V45Q83 45 80 32Z';
    body=shape(side)+'<g transform="translate(200) scale(-1 1)">'+shape(side)+'</g>'+
      seam('M78 34Q100 69 122 34M49 '+(h-7)+'H151');
    if(/衬衫|衬衣|Polo|外套|风衣|夹克|西装|大衣|开衫/i.test(name)){
      body+=shape('M78 26L100 45L77 64L65 38Z M122 26L100 45L123 64L135 38Z')+
        seam('M95 52V'+h)+[75,96,117,138].map(y=>'<circle cx="101" cy="'+y+'" r="2" fill="#aa947d"/>').join('');
    }
  }
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">'+
    '<defs><pattern id="fabric" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="'+dye+'"/>'+print+'</pattern></defs>'+
    '<g stroke="#503729" stroke-opacity=".44" stroke-width="1.35" stroke-linejoin="round">'+body+'</g></svg>');
}
const isPhoto = src => /^data:image\/(?:jpeg|webp|png);base64,/i.test(src||'');
