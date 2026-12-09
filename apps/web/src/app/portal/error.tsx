"use client";
import {useEffect} from 'react';import {getPortalSession,portalRequest} from '../lib/portal-api';
export default function PortalError({reset}:{error:Error&{digest?:string};reset:()=>void}){
 useEffect(()=>{const token=getPortalSession();if(token)void portalRequest('/operations/client-failure',{token,body:{}}).catch(()=>{});},[]);
 return <section style={{padding:32}}><h1>Diese Seite konnte nicht vollständig angezeigt werden.</h1><p>Bitte laden Sie die Ansicht erneut. Der technische Hinweis wurde, soweit die Verbindung verfügbar ist, an die Betriebsübersicht übermittelt.</p><button type="button" onClick={reset}>Erneut versuchen</button></section>;
}
