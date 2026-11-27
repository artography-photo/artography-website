(() => {
  const grid = document.getElementById('ig-grid');
  const status = document.getElementById('ig-status');
  if (!grid || !status) return;
  const ko = document.documentElement.lang === 'ko';
  const root = new URL(grid.dataset.root, document.baseURI);
  const label = (en, kr) => ko ? kr : en;
  function element(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  }
  let posts = [], current = 0, opener = null, previousOverflow = '';
  const viewer = element('dialog','ig-viewer');
  viewer.setAttribute('aria-label', label('Artwork viewer','작품 감상'));
  const bar = element('div','ig-viewer-bar');
  const counter = element('span','ig-viewer-counter');
  function button(text, name, action) {
    const b = element('button','ig-viewer-button',text);
    b.type = 'button'; b.setAttribute('aria-label',name);
    b.addEventListener('click',action); return b;
  }
  const close = button('×',label('Close','닫기'),()=>viewer.close());
  bar.append(counter,close);
  const stage = element('div','ig-viewer-stage');
  const photo = element('img','ig-viewer-image');
  const prev = button('‹',label('Previous artwork','이전 작품'),()=>show(current-1));
  const next = button('›',label('Next artwork','다음 작품'),()=>show(current+1));
  stage.append(prev,photo,next);
  const info = element('div','ig-viewer-info');
  const creditLine = element('p','ig-viewer-credit');
  const original = element('a','ig-viewer-original',label('View on Instagram ↗','Instagram 원본 보기 ↗'));
  original.target='_blank'; original.rel='noopener noreferrer';
  const captionBox = element('details','ig-viewer-caption');
  const captionText = element('p');
  captionBox.append(element('summary','',label('Original caption','원본 캡션')),captionText);
  info.append(creditLine,original,captionBox);
  viewer.append(bar,stage,info); document.body.append(viewer);
  function show(index) {
    current = (index + posts.length) % posts.length;
    const post = posts[current];
    counter.textContent = `${String(current+1).padStart(2,'0')} / ${posts.length}`;
    photo.src = new URL(post.image,root).href;
    photo.alt = label(`Artwork ${current+1}`,`작품 ${current+1}`);
    const caption = typeof post.caption === 'string' ? post.caption : '';
    const credit = caption.match(/^\s*(?:photo(?:graph)?\s+by|photographer|artist|사진\s*작가|작가)\s*[:：]?\s*(@[A-Za-z0-9_.]{1,30})(?![A-Za-z0-9_.])/im);
    creditLine.textContent = credit ? credit[1] : '';
    creditLine.hidden = !credit;
    original.href = new URL(post.permalink).href;
    captionText.textContent = caption; captionBox.hidden = !caption.trim(); captionBox.open = false;
    info.scrollTop = 0;
  }
  function openViewer(index, link) {
    opener = link; show(index);
    viewer.showModal(); previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; close.focus();
  }
  viewer.addEventListener('close',()=>{
    document.body.style.overflow = previousOverflow;
    if (opener) opener.focus({preventScroll:true});
  });
  viewer.addEventListener('keydown',event=>{
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault(); show(current+(event.key==='ArrowLeft'?-1:1));
    }
  });
  let touch = null;
  stage.addEventListener('touchstart',event=>{
    touch = event.touches.length===1 ? {x:event.touches[0].clientX,y:event.touches[0].clientY} : null;
  },{passive:true});
  stage.addEventListener('touchcancel',()=>{touch=null;});
  stage.addEventListener('touchend',event=>{
    if (!touch) return;
    const t=event.changedTouches[0], dx=t.clientX-touch.x, dy=t.clientY-touch.y;
    touch=null;
    if (Math.abs(dx)>50 && Math.abs(dx)>Math.abs(dy)*1.5) show(current+(dx<0?1:-1));
  },{passive:true});
  function card(post, index) {
    if (typeof post.id !== 'string' || !/^\d+$/.test(post.id) || post.image !== `assets/images/instagram/${post.id}.webp`) throw Error('Invalid image');
    const url = new URL(post.permalink);
    if (url.protocol !== 'https:' || !['instagram.com','www.instagram.com'].includes(url.hostname)) throw Error('Invalid link');
    const article = element('article','ig-card');
    const link = element('a','ig-photo');
    link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer';
    const alt = label(`Instagram photograph ${index+1} — original post`, `인스타그램 사진 ${index+1} — 원본 게시물`);
    link.setAttribute('aria-label', alt);
    const img = element('img'); img.alt = alt; img.loading = 'lazy'; img.decoding = 'async';
    img.src = new URL(post.image, root).href;
    if (Number.isInteger(post.width) && Number.isInteger(post.height) && post.width>0 && post.height>0) { img.width=post.width; img.height=post.height; }
    link.setAttribute('aria-label',label(`View artwork ${index+1}`,`작품 ${index+1} 확대 감상`));
    link.setAttribute('aria-haspopup','dialog');
    link.addEventListener('click',event=>{
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault(); openViewer(index,link);
    });
    link.append(img); article.append(link);
    return article;
  }
  (async () => {
    try {
      const response = await fetch(new URL('data/instagram.json',root),{cache:'no-cache'});
      if (!response.ok) throw Error('Feed unavailable');
      const data = await response.json();
      if (data.schema_version !== 1 || !Array.isArray(data.posts) || !data.posts.length) throw Error('Invalid feed');
      const cards = data.posts.slice(0,15).map(card);
      posts = data.posts.slice(0,15);
      grid.replaceChildren(...cards);
      status.textContent = '';
      const more = element('a','ig-more',label('View more','더보기'));
      more.href = 'https://www.instagram.com/artography.mif/'; more.target = '_blank'; more.rel = 'noopener noreferrer';
      status.append(more);
    } catch {
      status.textContent = label('The feed is unavailable. Visit @artography.mif using the link above.','사진을 불러올 수 없습니다. 위의 @artography.mif 링크에서 확인하세요.');
    }
  })();
})();
