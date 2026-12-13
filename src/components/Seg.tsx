export function Seg<T extends string|number>({items,value,onPick}:{items:[T,string][];value:T;onPick:(v:T)=>void}){
  return <div className="seg" role="group">{items.map(([v,l])=><button key={String(v)} type="button" aria-pressed={value===v} onClick={()=>onPick(v)}>{l}</button>)}</div>
}
