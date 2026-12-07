export function MarketingLogo({large=false}:{large?:boolean}) {
  return <img src="/images/optimized/unternehmer-netzwerke-480.webp" srcSet="/images/optimized/unternehmer-netzwerke-480.webp 480w, /images/optimized/unternehmer-netzwerke-960.webp 960w" sizes={large?"(max-width: 700px) 90vw, 400px":"220px"} alt="unternehmer-netzwerke.de" width="220" height="56" decoding="async"/>;
}
