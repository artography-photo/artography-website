(() => {
  'use strict';
  const lang = document.documentElement.lang === 'ko' ? 'ko' : 'en';
  const ko = lang === 'ko';
  const messages = {
    empty: ko ? '등록된 언론보도 자료가 아직 없습니다.' : 'Press coverage will appear here as it is published.',
    noResult: ko ? '선택한 조건에 해당하는 자료가 없습니다.' : 'No records match these filters.',
    error: ko ? '자료 목록을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.' : 'Unable to load press records. Please try again later.',
    news: ko ? '언론보도' : 'Press Coverage',
    release: ko ? '보도자료' : 'Press release',
    article: ko ? '원문 보기 ↗' : 'Read article ↗',
    pdf: ko ? 'PDF 보기 ↗' : 'View PDF ↗',
    count: ko ? '건' : ' items',
    all: ko ? '전체 연도' : 'All years'
  };
  const list = document.getElementById('press-list');
  const years = document.getElementById('press-year');
  const type = document.getElementById('press-type');
  const count = document.getElementById('press-count');
  if (!list || !years || !type) return;
  const dataUrl = document.body.dataset.pressData;
  let all = [];
  function externalLink(value) {
    if (typeof value !== 'string') return null;
    try { const u = new URL(value); return ['https:', 'http:'].includes(u.protocol) ? u.href : null; }
    catch { return null; }
  }
  function pdfLink(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    const url = externalLink(value);
    if (url) return url;
    if (value.startsWith('/') || value.includes('..') || value.includes('\\') || value.startsWith('//')) return null;
    return new URL(dataUrl.replace(/data\/press\.json(?:\?.*)?$/, '') + value, window.location.href).href;
  }
  const el = (tag, cls, value) => { const node=document.createElement(tag); if(cls)node.className=cls; if(value != null)node.textContent=value; return node; };
  function render() {
    const year=years.value, kind=type.value;
    const filtered=all.filter(x=>(year==='all'||(x.year||x.date.slice(0,4))===year)&&(kind==='all'||x.type===kind));
    count.textContent=String(filtered.length)+(ko?'건':' items');
    list.replaceChildren();
    if(!filtered.length){list.append(el('p','press-empty',all.length?messages.noResult:messages.empty));return;}
    for(const item of filtered){
      const row=el('article','press-item');
      const dateLabel=item.date || item.year;const time=el('time','',dateLabel);if(item.date)time.dateTime=item.date;row.append(time);
      const body=el('div');const kindLabel=el('span','press-kind',item.type==='release'?messages.release:messages.news);if(!ko){kindLabel.setAttribute('translate','no');kindLabel.classList.add('notranslate');}body.append(kindLabel);
      body.append(el('h2','',ko?(item.title_ko||item.title_en):(item.title_en||item.title_ko)));
      body.append(el('p','press-byline',[item.outlet, item.author].filter(Boolean).join(' · ')));
      const summary=ko?(item.summary_ko||item.summary_en):(item.summary_en||item.summary_ko);
      if(summary) body.append(el('p','',summary));
      const videoId=item.video_youtube_id;
      if(typeof videoId==='string' && /^[A-Za-z0-9_-]{11}$/.test(videoId)){
        const player=el('div','press-video');
        const play=el('button','press-video-play');play.type='button';
        play.setAttribute('aria-label',ko?'대구MBC 문화요 영상 재생':'Play Daegu MBC Munhwayo video');
        const thumb=el('img','press-video-thumbnail');
        thumb.src=`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        thumb.alt=ko?'방송 영상 미리보기':'Video preview';thumb.loading='lazy';
        const symbol=el('span','press-video-icon','▶');symbol.setAttribute('aria-hidden','true');
        play.append(thumb,symbol);
        play.addEventListener('click',()=>{
          const iframe=document.createElement('iframe');
          iframe.src=`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`;
          iframe.title=ko?'대구MBC 문화요 방송 영상':'Daegu MBC Munhwayo video';
          iframe.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
          iframe.allowFullscreen=true; iframe.referrerPolicy='strict-origin-when-cross-origin';
          player.replaceChildren(iframe);
        });
        player.append(play);body.append(player);
      }
      row.append(body);
      const links=el('div','press-links');
      const article=externalLink(item.url); const pdf=pdfLink(item.pdf);
      if(article){const a=el('a','',messages.article);a.href=article;a.target='_blank';a.rel='noopener noreferrer';links.append(a);}
      if(pdf){const a=el('a','',messages.pdf);a.href=pdf;a.target='_blank';a.rel='noopener noreferrer';links.append(a);}
      row.append(links);list.append(row);
    }
  }
  fetch(dataUrl,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();}).then(data=>{
    all=(Array.isArray(data.items)?data.items:[]).filter(x=>x&&( /^\d{4}-\d{2}-\d{2}$/.test(x.date) || (!x.date && /^\d{4}$/.test(x.year)) )&&['coverage','release'].includes(x.type)&&(x.title_ko||x.title_en));
    all.sort((a,b)=>Number(b.featured===true)-Number(a.featured===true)||(b.date||b.year+'-00-00').localeCompare(a.date||a.year+'-00-00'));
    const available=[...new Set(all.map(x=>x.year||x.date.slice(0,4)))].sort((a,b)=>b.localeCompare(a));
    for(const y of available){const option=el('option','',y);option.value=y;years.append(option);}
    years.addEventListener('change',render);type.addEventListener('change',render);render();
  }).catch(()=>{list.replaceChildren(el('p','press-empty',messages.error));});
})();
