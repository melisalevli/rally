import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import type {MouseEvent,KeyboardEvent,ReactNode} from 'react'
import {flushSync} from 'react-dom'
export interface CarItem{id:string;orb:ReactNode;name:string;sub:string}
const PLAY=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/></svg>
const ARL=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>
const ARR=<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
const STEP=164 // px between two neighbouring circles (150 wide + 14 gap)
const mod=(a:number,n:number)=>((a%n)+n)%n
function Item({it,a,on,open}:{it:CarItem;a:number;on:boolean;open:string}){
  return <div className={'car-o'+(on?' on':'')} role="option" aria-selected={on} data-a={a}>
    <span className="car-c">{it.orb}<button type="button" className="car-p" data-open={it.id} tabIndex={on?0:-1} aria-label={`${open}: ${it.name}`}>{PLAY}</button></span></div>
}
/** Rooms carousel. One number, the position x (in rooms, fractional), decides where every circle is, how big it is and which name is shown, and all of it is written in the same frame,
 *  so the picture and the text always change together. The centred room is large, the others smaller; swipe, drag, arrows or ← → keys; with 2+ rooms it loops. The play button opens the room. */
export function Carousel({items,label,prev,next,open}:{items:CarItem[];label:string;prev:string;next:string;open:string}){
  const N=items.length,tr=useRef<HTMLDivElement>(null),ready=useRef(false)
  const s=useRef({x:0,target:0,raf:0,moved:false,base:0}).current
  const [base,setBase]=useState(0)
  /** write position, size and fade of every circle from s.x */
  const paint=()=>{const t=tr.current;if(!t)return
    for(const el of Array.from(t.children) as HTMLElement[]){const d=+(el.dataset.a??0)-s.x,f=Math.max(0,1-Math.abs(d))
      el.style.transform=`translateX(${(d*STEP).toFixed(1)}px) scale(${(.62+.38*f).toFixed(3)})`;el.style.opacity=(.5+.5*f).toFixed(3)
      const p=el.querySelector<HTMLElement>('.car-p');if(p)p.style.opacity=String(Math.min(1,Math.max(0,(f-.6)*2.5)))}}
  const setPos=(x:number)=>{s.x=x;const b=Math.round(x);if(b!==s.base){s.base=b;flushSync(()=>setBase(b))} // the name changes in the same frame, when two circles are equally big
    paint()}
  const animate=()=>{cancelAnimationFrame(s.raf)
    if(matchMedia('(prefers-reduced-motion:reduce)').matches){setPos(s.target);return}
    let t0=-1 // time of the previous frame (taken from the frames themselves, never from another clock)
    const step=(now:number)=>{if(t0<0)t0=now;const dt=Math.max(0,Math.min(now-t0,50)),diff=s.target-s.x;t0=now
      if(Math.abs(diff)<.002){setPos(s.target);return}
      setPos(s.x+diff*(1-Math.exp(-dt/85)));s.raf=requestAnimationFrame(step)}
    s.raf=requestAnimationFrame(step)}
  const goTo=(a:number)=>{if(N<2)return;s.target=a;animate()}
  const goBy=(d:number)=>goTo(Math.round(s.target)+d)
  useLayoutEffect(paint) // newly mounted circles get their place before the first paint
  useEffect(()=>{ready.current=true},[])
  useEffect(()=>{ // the list changed (a room was added / removed): stay on the same room if it still exists
    const k=N?mod(Math.round(s.x),N):0;cancelAnimationFrame(s.raf);s.x=s.target=s.base=k;setBase(k)},[N])
  useEffect(()=>{const t=tr.current;if(!t||N<2)return
    let x0=0,p0=0,vx=0,lx=0,lt=0,down=false
    const move=(e:PointerEvent)=>{if(!down)return;const dx=e.clientX-x0
      if(!s.moved){if(Math.abs(dx)<=5)return;s.moved=true;t.classList.add('drag')}
      const dt=Math.max(1,e.timeStamp-lt);vx=.8*vx+.2*((e.clientX-lx)/dt);lx=e.clientX;lt=e.timeStamp // px per ms, smoothed
      setPos(p0-dx/STEP)}
    const up=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);t.classList.remove('drag')
      if(!down)return;down=false
      if(s.moved){const a=Math.round(p0);s.target=Math.max(a-2,Math.min(a+2,Math.round(s.x-vx*180/STEP)));animate()}}
    const dn=(e:PointerEvent)=>{if(e.pointerType==='mouse'&&e.button)return
      down=true;s.moved=false;x0=lx=e.clientX;lt=e.timeStamp;vx=0;p0=s.x;cancelAnimationFrame(s.raf)
      addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',up)}
    t.addEventListener('pointerdown',dn)
    return()=>{t.removeEventListener('pointerdown',dn);removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',up)}},[N])
  useEffect(()=>()=>cancelAnimationFrame(s.raf),[])
  const click=(e:MouseEvent)=>{if(s.moved){s.moved=false;return} // the click that ends a drag is not a tap
    const tg=e.target as HTMLElement,o=tg.closest<HTMLElement>('.car-o');if(!o)return
    const a=+(o.dataset.a??0),p=tg.closest<HTMLElement>('.car-p')
    if(p&&a===Math.round(s.x)){location.hash='room/'+p.dataset.open;return}
    goTo(a)}
  const key=(e:KeyboardEvent)=>{if(e.key==='ArrowLeft'){e.preventDefault();goBy(-1)}else if(e.key==='ArrowRight'){e.preventDefault();goBy(1)}}
  const offs=N>1?[-2,-1,0,1,2]:N?[0]:[],cur=items[N?mod(base,N):0]
  return <section className="card car" aria-label={label}><div className="lb" style={{textAlign:'center'}}>{label}</div>
    <div className="car-w"><button type="button" className="car-a" aria-label={prev} disabled={N<2} onClick={()=>goBy(-1)}>{ARL}</button>
      <div className="car-t car-x" ref={tr} tabIndex={0} role="listbox" aria-label={label} onClick={click} onKeyDown={key}>
        {offs.map(k=>{const a=base+k;return <Item key={a} it={items[mod(a,N)]} a={a} on={k===0} open={open}/>})}</div>
      <button type="button" className="car-a" aria-label={next} disabled={N<2} onClick={()=>goBy(1)}>{ARR}</button></div>
    <div className={'car-i'+(ready.current?' fi':'')} key={N?mod(base,N):0} aria-live="polite"><h3 className="car-n">{cur?.name}</h3><p className="car-s">{cur?.sub}</p></div></section>
}
