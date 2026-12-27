import styles from "./day.module.css";

function lines(n:number, path:(t:number)=>string) {
  return Array.from({length:n}, (_,i)=><path key={i} d={path(i/(n-1)).replace(/\d+\.\d+/g, v=>Number(v).toFixed(1))}/>);
}

export function BannerWaves(){
  return <svg className={styles.wave} viewBox="0 0 700 210" preserveAspectRatio="none" fill="none" aria-hidden>
    <defs>
      <linearGradient id="day-wave">
        <stop stopColor="currentColor" stopOpacity="0"/>
        <stop offset=".22" stopColor="currentColor" stopOpacity=".58"/>
        <stop offset=".52" stopColor="currentColor"/>
        <stop offset=".98" stopColor="currentColor" stopOpacity=".78"/>
      </linearGradient>
      <pattern id="day-dots" width="14" height="14" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r=".95" fill="currentColor" opacity=".3"/>
      </pattern>
    </defs>
    <rect x="165" width="535" height="210" fill="url(#day-dots)"/>
    <g strokeWidth=".8" stroke="url(#day-wave)" opacity=".21">
      {lines(32,t=>`M20 ${150+t*75} C225 ${150-190*t} 360 ${318-52*t} 503 ${135-50*t} S640 ${-18+153*t} 740 ${8+t*143}`)}
    </g>
    <g stroke="url(#day-wave)" opacity=".75">
      {lines(37,t=>`M5 ${230+45*t} C190 ${200-135*t} 263 ${8+130*t} 405 ${96+45*t} S555 ${236-264*t} 732 ${54-120*t}`)}
    </g>
    <g strokeWidth=".88" stroke="url(#day-wave)" opacity=".32">
      {lines(29,t=>`M169 ${263+45*t} C367 ${69-47*t} 402 ${320-141*t} 548 ${136+23*t} S684 ${51-63*t} 760 ${44-10*t}`)}
    </g>
  </svg>;
}

// Ordena oito intervalos de mesma duração. Cada ponto usa somente os registros
// que compõem o indicador. Não há projeções quando a série está vazia.
export function Distribution({id,slots,title}:{id:string;slots:number[];title:string}){
  const high=Math.max(...slots);
  if (!high) return null;
  const xy=slots.map((n,i)=>[i*96/(slots.length-1),37-31*n/high] as const);
  const path=xy.map(([x,y],i)=>i?`C${xy[i-1]![0]+5} ${xy[i-1]![1]} ${x-5} ${y} ${x} ${y}`:`M${x} ${y}`).join(" ");
  return <svg className={styles.spark} viewBox="-2 0 100 46" aria-hidden fill="none">
    <title>{title}</title>
    <defs><linearGradient id={"day-chart-"+id} x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".22"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
    </linearGradient></defs>
    <path d={path+" V46 H0 Z"} fill={"url(#day-chart-"+id+")"}/>
    <path d={path} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/>
  </svg>;
}

export function distribution(timestamps:number[], start:number,end:number) {
  const slots=Array<number>(8).fill(0);
  for(const point of timestamps){
    if(Number.isFinite(point) && point>=start && point<end) slots[Math.floor(8*(point-start)/(end-start))]!++;
  }
  return slots;
}
