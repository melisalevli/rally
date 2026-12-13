import {useEffect,useRef,useState} from 'react'
import type {ReactNode} from 'react'
export interface CarItem{id:string;orb:ReactNode;name:string;sub:string}
const PLAY=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/></svg>
const ARL=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>
const ARR=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
/** Rooms carousel (ported from the prototype): the centred room is large, the others smaller; swipe, drag, arrows or ← → keys; with 2+ rooms it loops. The play button opens the room. */
export function Carousel({items,label,prev,next,open}:{items:CarItem[];label:string;prev:string;next:string;open:string}){
  const N=items.length,reps=N>1?3:1,tr=useRef<HTMLDivElement>(null),goRef=useRef<(i:number)=>void>(()=>{}),aiRef=useRef(0),carI=useRef(0),ready=useRef(false)
  const [active,setActive]=useState(0),[txt,setTxt]=useState(0)
  const all=Array.from({length:reps*N},(_,j)=>({it:items[j%N],cp:reps>1&&Math.floor(j/N)!==1}))
  useEffect(()=>{ready.current=true},[])
  useEffect(()=>{
    const t=tr.current;if(!t||!N)return
    const os=Array.from(t.querySelectorAll<HTMLElement>('.car-o')),loop=os.length>N,rm=matchMedia('(prefers-reduced-motion:reduce)').matches
    const ctr=(o:HTMLElement)=>o.offsetLeft+o.offsetWidth/2-t.clientWidth/2
    let ai=(loop?N:0)+Math.min(carI.current,N-1),down=false,tm2=0,tt=0,prog=false,raf=0,dn=false,x0=0,s0=0,mv=false
    const set=(i:number,imm:boolean)=>{ai=i;aiRef.current=i;carI.current=i%N;clearTimeout(tt);setActive(i);if(imm)setTxt(i%N);else tt=window.setTimeout(()=>setTxt(ai%N),110)}
    const go=(i:number)=>{i=Math.max(0,Math.min(os.length-1,i));prog=true;t.scrollTo({left:ctr(os[i]),behavior:rm?'auto':'smooth'});set(i,true)}
    const settle=()=>{if(!loop||down||t.classList.contains('drag')||(ai>=N&&ai<2*N))return // jump back to the middle copy so it never ends
      const k=(ai%N)+N;t.classList.add('nt');t.style.scrollSnapType='none';t.scrollLeft+=ctr(os[k])-ctr(os[ai]);set(k,true)
      requestAnimationFrame(()=>{t.style.scrollSnapType='';requestAnimationFrame(()=>t.classList.remove('nt'))})}
    set(ai,true);t.scrollLeft=ctr(os[ai]);goRef.current=go
    const onScroll=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{const c=t.scrollLeft+t.clientWidth/2;let b=0,d=1e9
      os.forEach((o,j)=>{const x=Math.abs(o.offsetLeft+o.offsetWidth/2-c);if(x<d){d=x;b=j}});if(!prog&&b!==ai)set(b,false)})
      clearTimeout(tm2);tm2=window.setTimeout(()=>{prog=false;settle()},160)}
    const onKey=(e:KeyboardEvent)=>{if(e.key==='ArrowLeft'){e.preventDefault();go(ai-1)}else if(e.key==='ArrowRight'){e.preventDefault();go(ai+1)}}
    const onDown=(e:PointerEvent)=>{down=true;prog=false;if(e.pointerType!=='mouse'||e.button)return;dn=true;mv=false;x0=e.clientX;s0=t.scrollLeft}
    const onMove=(e:PointerEvent)=>{if(!dn)return;const dx=e.clientX-x0;if(!mv&&Math.abs(dx)>5){mv=true;t.classList.add('drag');t.setPointerCapture(e.pointerId)}if(mv)t.scrollLeft=s0-dx}
    const end=()=>{down=false;if(dn){dn=false;if(mv){t.classList.remove('drag');go(ai)}}clearTimeout(tm2);tm2=window.setTimeout(()=>{prog=false;settle()},160)}
    const onClick=(e:MouseEvent)=>{if(mv){mv=false;return}
      const tg=e.target as HTMLElement,o=tg.closest<HTMLElement>('.car-o'),p=tg.closest<HTMLElement>('.car-p');if(!o)return
      if(p&&o.classList.contains('on')){location.hash='room/'+p.dataset.open;return}go(+(o.dataset.ci||0))}
    t.addEventListener('scroll',onScroll);t.addEventListener('keydown',onKey);t.addEventListener('pointerdown',onDown);t.addEventListener('pointermove',onMove)
    t.addEventListener('pointerup',end);t.addEventListener('pointercancel',end);t.addEventListener('click',onClick)
    return()=>{clearTimeout(tm2);clearTimeout(tt);cancelAnimationFrame(raf);t.removeEventListener('scroll',onScroll);t.removeEventListener('keydown',onKey);t.removeEventListener('pointerdown',onDown);t.removeEventListener('pointermove',onMove);t.removeEventListener('pointerup',end);t.removeEventListener('pointercancel',end);t.removeEventListener('click',onClick)}
  },[N])
  const cur=items[txt]||items[0]
  return <section className="card car" aria-label={label}><div className="lb" style={{textAlign:'center'}}>{label}</div>
    <div className="car-w"><button type="button" className="car-a" aria-label={prev} disabled={N<2} onClick={()=>goRef.current(aiRef.current-1)}>{ARL}</button>
      <div className="car-t" ref={tr} tabIndex={0} role="listbox" aria-label={label}><span className="car-sp"/>
        {all.map((x,j)=><div key={j} className={'car-o'+(j===active?' on':'')} role="option" aria-selected={j===active} aria-hidden={x.cp||undefined} data-ci={j}>
          <span className="car-c">{x.it.orb}<button type="button" className="car-p" data-open={x.it.id} tabIndex={j===active?0:-1} aria-label={`${open}: ${x.it.name}`}>{PLAY}</button></span></div>)}
        <span className="car-sp"/></div>
      <button type="button" className="car-a" aria-label={next} disabled={N<2} onClick={()=>goRef.current(aiRef.current+1)}>{ARR}</button></div>
    <div className={'car-i'+(ready.current?' fi':'')} key={txt} aria-live="polite"><h3 className="car-n">{cur?.name}</h3><p className="car-s">{cur?.sub}</p></div></section>
}
