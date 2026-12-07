export type ContributionOffer={fixed?:boolean;minimumMonthlyNetCents:number;selectedMonthlyNetCents:number;version:string};
export function citySelectionMonthly(count:number){return count>=10?14900:Math.max(1,count)*990;}
