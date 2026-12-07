export function MarketingLogo({large=false}:{large?:boolean}) {
  return <img src="/images/optimized/unternehmer-netzwerke-480.webp" srcSet="/images/optimized/unternehmer-netzwerke-480.webp 480w, /images/optimized/unternehmer-netzwerke-960.webp 960w" sizes={large?"(max-width: 700px) 90vw, 400px":"280px"} alt="unternehmer-netzwerke.de" width="280" height="34" decoding="async"/>;
}
