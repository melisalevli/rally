/** "X a week" / "Y a month" habits: a goal per calendar week (Monday..Sunday) or calendar month, done when `target` ticks (on different days) are in the period.
 *  Done = Completed on the day of the last needed tick. If the period ends first, it is Missed (counted on the period's last day). Nothing is stored for this: it is worked out from the ticks. */
export type Per='week'|'month'
const DAY=864e5
export const addD=(d:string,n:number)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10)
const dow=(d:string)=>(new Date(d+'T00:00:00Z').getUTCDay()+6)%7
/** the calendar week or month a date belongs to: [first day, last day] */
export const periodOf=(d:string,per:Per):[string,string]=>{
  if(per==='week'){const s=addD(d,-dow(d));return [s,addD(s,6)]}
  return [d.slice(0,8)+'01',new Date(Date.UTC(+d.slice(0,4),+d.slice(5,7),0)).toISOString().slice(0,10)]}
/** my ticks inside the period of `date`: how many, and the day the target was reached (null = not yet) */
export function progress(ticks:readonly string[],per:Per,target:number,date:string){
  const [s,e]=periodOf(date,per),inP=ticks.filter(x=>x>=s&&x<=e).sort()
  return {n:inP.length,cd:inP.length>=target?inP[target-1]:null as string|null,s,e}}
export const maxFor=(per:Per)=>per==='week'?7:31
export interface Inst{date:string;ok:boolean}
/** every period from `lo` on (the day the habit starts counting for me) up to today, until `hiEx` (exclusive; null = still running):
 *  completed ones count as done on the day of the last needed tick; a finished period without enough ticks counts as missed on its last day. */
export function instances(ticks:readonly string[],per:Per,target:number,lo:string,hiEx:string|null,today:string):Inst[]{
  const out:Inst[]=[];let [s,e]=periodOf(lo,per)
  for(let g=0;s<=today&&(hiEx===null||s<hiEx)&&g<2000;g++){
    const p=progress(ticks,per,target,s)
    if(p.cd)out.push({date:p.cd,ok:true})
    else if(e<today&&(hiEx===null||hiEx>e))out.push({date:e,ok:false}) // the period is over and I was in it to the end
    s=addD(e,1);e=periodOf(s,per)[1]}
  return out}
