import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
export const runtime = "nodejs";
export async function GET() {
  const symbol = await readFile(join(process.cwd(), "public/images/unternehmer-netzwerke-logo.png"));
  return new ImageResponse(<div style={{ width:"100%", height:"100%", display:"flex", alignItems:"center", justifyContent:"center", background:"#f7f8fa", color:"#17263c", fontFamily:"sans-serif" }}><div style={{display:"flex",flexDirection:"column",alignItems:"center"}}><img alt="unternehmer-netzwerke.de" src={`data:image/png;base64,${symbol.toString("base64")}`} width={1000} height={119}/><div style={{display:"flex",fontSize:32,marginTop:40,color:"#536780"}}>Partnerportal für Netzwerke</div></div></div>, { width:1200, height:630, headers:{"Cache-Control":"public, max-age=86400"} });
}
