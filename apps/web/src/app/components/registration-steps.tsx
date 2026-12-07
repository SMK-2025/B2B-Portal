import "./registration-steps.css";
export function RegistrationSteps({step,invited=false}:{step:number;invited?:boolean}){
 const current=Math.max(1,Math.min(3,step));
 const labels=invited?["Einladung","Zugang","Abschluss"]:["Unternehmen & Zugang","Netzwerke & Preis","Buchung"];
 return <nav className="registrationSteps" aria-label="Registrierung in drei Schritten"><p>Schritt {current} von 3</p><ol>{labels.map((label,index)=><li key={label} aria-current={index+1===current?"step":undefined} className={index+1<current?"completed":""}><span aria-hidden="true">{index+1<current?"✓":index+1}</span><b>{label}</b></li>)}</ol></nav>;
}
