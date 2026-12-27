type PackageRange = { startsOn:string;expiresOn:string;status:string;balance:number };

export function bookingRange(today:string, last:string, requested?:string, pack?:PackageRange|null) {
  const min=pack && pack.startsOn>today ? pack.startsOn : today;
  const max=pack && pack.expiresOn<last ? pack.expiresOn : last;
  const available=min<=max && (!pack || (pack.balance>0 && ["active","scheduled"].includes(pack.status)));
  return { min,max,available,day:requested && requested>=min && requested<=max ? requested : min };
}
