import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  typedRoutes: true,
  async headers() {
    const api=process.env.NEXT_PUBLIC_API_BASE_URL||process.env.NEXT_PUBLIC_API_URL||'https://portalapi-production-c9ea.up.railway.app';
    const origins=[api,process.env.NEXT_PUBLIC_VIDEO_SIGNAL_URL||'https://video.unternehmer-netzwerke.de'].flatMap(v=>{try{const u=new URL(v);return ['https:','wss:'].includes(u.protocol)?[u.origin,u.origin.replace(/^https:/,'wss:')]:[];}catch{return [];}});
    const policy=["default-src 'self'","base-uri 'self'","object-src 'none'","frame-ancestors 'none'","script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com"+(process.env.NODE_ENV==='development'?" 'unsafe-eval'":''),"style-src 'self' 'unsafe-inline'","img-src 'self' data: blob: https:","font-src 'self' data:","media-src 'self' blob: https:","worker-src 'self' blob:","connect-src 'self' "+origins.join(' ')+" https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://*.doubleclick.net","frame-src 'self' https://www.googletagmanager.com https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://checkout.stripe.com","form-action 'self' https://checkout.stripe.com","upgrade-insecure-requests"].join('; ');
    const videoHeaders=process.env.NEXT_PUBLIC_VIDEO_MEETINGS_ENABLED==="true"
      ? [{source:"/portal/netzwerk/:path*",headers:[{key:"Permissions-Policy",value:"camera=(self), microphone=(self), display-capture=(self), geolocation=()"}]}]
      : [];
    return [{ source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Content-Security-Policy", value: policy },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "X-Frame-Options", value: "DENY" }
    ] }, ...videoHeaders, ...["/portal/:path*", "/anmelden", "/registrieren", "/email-bestaetigen", "/konto-email-bestaetigen", "/zugang-uebernehmen", "/teilnahmestatus/:path*", "/entwurf-manus/:path*", "/entwurf-homepage/:path*", "/entwurf-kommunikation/:path*", "/entwurf-startseite/:path*", "/passwort-vergessen", "/passwort-zuruecksetzen", "/team-einladung"].map(source => ({source, headers:[{key:"X-Robots-Tag",value:"noindex, nofollow"}]}))];
  }
};

export default nextConfig;
