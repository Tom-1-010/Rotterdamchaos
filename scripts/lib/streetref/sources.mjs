/* Bronconnectors. Elke bron levert genormaliseerde records {source,sourceId,lat,lon,heading,date,url,fileUrl,thumbUrl,license,author,width,height,pano}.
   Alleen rechtmatige, open-gelicentieerde bronnen; GEEN Google Street View. Zie docs/streetref.md voor voorwaarden per bron.
   Status in de cloudsandbox: commons + pdok-aerial + rotterdam3d bereikbaar; mapillary/kartaview/panoramax staan niet op de netwerk-allowlist (zie `streetref sources`). */
import {get} from './http.mjs';
const strip=h=>String(h||'').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/\s+/g,' ').trim();
const parseDate=s=>{const m=String(s||'').match(/(\d{4})-(\d{2})-(\d{2})/)||String(s||'').match(/(\d{4})-(\d{2})/)||String(s||'').match(/(\d{4})/);return m?[m[1],m[2]||'01',m[3]||'01'].join('-'):null;};
const rational=v=>{const s=String(v??'');const m=s.match(/^(-?[\d.]+)\/([\d.]+)$/);return m?+m[1]/+m[2]:Number.isFinite(+s)&&s!==''?+s:null;};
const bboxOf=(lat,lon,r)=>{const dl=r/111320,dn=r/(111320*Math.cos(lat*Math.PI/180));return {s:lat-dl,n:lat+dl,w:lon-dn,e:lon+dn};};

/* ---------- Wikimedia Commons ---------- */
const COMMONS='https://commons.wikimedia.org/w/api.php';
export function parseCommonsPage(p,geo){
  const ii=p.imageinfo?.[0];if(!ii||!/^image\/(jpeg|png)$/.test(ii.mime||''))return null;
  const em=ii.extmetadata||{},meta=Object.fromEntries((ii.metadata||[]).map(m=>[m.name,m.value]));
  const lic=em.LicenseShortName?.value||em.License?.value||'';
  let heading=rational(meta.GPSImgDirection)??rational(meta.GPSDestBearing);
  if(heading!=null)heading=((heading%360)+360)%360;
  const coord=p.coordinates?.[0]||{};
  return {source:'commons',sourceId:String(p.pageid),title:p.title,lat:geo?.lat??coord.lat,lon:geo?.lon??coord.lon,
    heading,headingSource:heading!=null?'exif':null,date:parseDate(em.DateTimeOriginal?.value)||parseDate(em.DateTime?.value)||parseDate(ii.timestamp),
    url:ii.descriptionurl,fileUrl:ii.url,thumbUrl:(ii.thumburl||ii.url).replace('//thumb.wikimedia.org/','//upload.wikimedia.org/'),license:lic,licenseUrl:em.LicenseUrl?.value||null,
    author:strip(em.Artist?.value)||ii.user||'onbekend',credit:strip(em.Credit?.value).slice(0,200),width:ii.width,height:ii.height,
    pano:/panorama|360°|equirect/i.test(`${p.title} ${em.Categories?.value||''}`)||ii.width/ii.height>2.4,
    camera:{focal35:rational(meta.FocalLengthIn35mmFilm),make:meta.Make||null}};
}
export const commons={
  name:'commons',
  async search({lat,lon,radius=200,limit=500}){
    const g=await get(`${COMMONS}?action=query&list=geosearch&gscoord=${lat}|${lon}&gsradius=${Math.min(10000,radius)}&gslimit=${Math.min(500,limit)}&gsnamespace=6&format=json&formatversion=2`);
    const hits=g.query?.geosearch||[];const out=[];
    for(let i=0;i<hits.length;i+=40){
      const ids=hits.slice(i,i+40).map(h=>h.pageid).join('|');
      const d=await get(`${COMMONS}?action=query&pageids=${ids}&prop=imageinfo|coordinates&iiprop=url|size|timestamp|user|mime|extmetadata|metadata&iiurlwidth=1280&iiextmetadatafilter=DateTimeOriginal|DateTime|Artist|Credit|LicenseShortName|LicenseUrl|Categories&format=json&formatversion=2`);
      for(const p of d.query?.pages||[]){const h=hits.find(x=>x.pageid===p.pageid);const r=parseCommonsPage(p,h);if(r)out.push(r);}
    }
    return out;
  },
  async probe(){const d=await get(`${COMMONS}?action=query&meta=siteinfo&format=json`,{cache:false,tries:3});return {ok:!!d.query,note:'MediaWiki API'};}
};

/* ---------- Mapillary (Graph API v4; token via MAPILLARY_TOKEN; beelden CC-BY-SA 4.0, gezichten/kentekens al vervaagd door Mapillary) ---------- */
export function parseMapillary(f){
  const [lon,lat]=f.geometry?.coordinates||[];if(lat==null)return null;
  const url=f.thumb_2048_url||f.thumb_1024_url;if(!url)return null;
  return {source:'mapillary',sourceId:String(f.id),lat,lon,heading:f.compass_angle!=null?((f.compass_angle%360)+360)%360:null,headingSource:'sensor',
    date:f.captured_at?new Date(f.captured_at).toISOString().slice(0,10):null,url:`https://www.mapillary.com/app/?pKey=${f.id}`,fileUrl:url,thumbUrl:f.thumb_1024_url||url,
    license:'CC-BY-SA 4.0',author:f.creator?.username||'onbekend',width:f.width||2048,height:f.height||1536,pano:!!f.is_pano};
}
export const mapillary={
  name:'mapillary',needsToken:'MAPILLARY_TOKEN',
  async search({lat,lon,radius=200,limit=500}){
    const tok=process.env.MAPILLARY_TOKEN;if(!tok)throw Object.assign(new Error('MAPILLARY_TOKEN ontbreekt (gratis client-token via mapillary.com/developer)'),{code:'needs_token'});
    const b=bboxOf(lat,lon,Math.min(radius,250));let url=`https://graph.mapillary.com/images?access_token=${tok}&bbox=${b.w},${b.s},${b.e},${b.n}&limit=${Math.min(2000,limit)}&fields=id,geometry,compass_angle,captured_at,is_pano,thumb_1024_url,thumb_2048_url,creator,width,height`;
    const out=[];for(let p=0;url&&p<10;p++){const d=await get(url,{cache:true});for(const f of d.data||[]){const r=parseMapillary(f);if(r)out.push(r);}url=d.paging?.next||null;}
    return out;
  }
};

/* ---------- KartaView (api.openstreetcam.org v2; beelden CC-BY-SA 4.0) ---------- */
export function parseKartaView(f){
  const lat=+f.lat,lon=+f.lng;if(!Number.isFinite(lat))return null;const url=f.imageLthUrl||f.imageProcUrl||f.imageThUrl;if(!url)return null;
  return {source:'kartaview',sourceId:String(f.id),lat,lon,heading:f.heading!=null&&f.heading!==''?(((+f.heading)%360)+360)%360:null,headingSource:'sensor',
    date:parseDate(f.shotDate||f.dateAdded),url:`https://kartaview.org/details/${f.sequenceId}/${f.sequenceIndex}`,fileUrl:f.imageProcUrl||url,thumbUrl:url,
    license:'CC-BY-SA 4.0',author:f.username||'onbekend',width:+f.width||2048,height:+f.height||1536,pano:f.projection==='EQUIRECTANGULAR'};
}
export const kartaview={
  name:'kartaview',
  async search({lat,lon,radius=200,limit=200}){
    const b=bboxOf(lat,lon,Math.min(radius,250));const out=[];
    for(let page=1;page<=5;page++){
      const d=await get(`https://api.openstreetcam.org/2.0/photo/?bbTopLeft=${b.n},${b.w}&bbBottomRight=${b.s},${b.e}&join=user&page=${page}&itemsPerPage=${Math.min(100,limit)}`);
      const items=d.result?.data||[];for(const f of items){const r=parseKartaView({...f,username:f.user?.username});if(r)out.push(r);}
      if(items.length<Math.min(100,limit))break;
    }
    return out;
  }
};

/* ---------- Panoramax (STAC API, federatie; licentie per foto, meestal CC-BY-SA 4.0 of CC0) ---------- */
export function parsePanoramax(f){
  const [lon,lat]=f.geometry?.coordinates||[];if(lat==null)return null;const p=f.properties||{},a=f.assets||{};
  const hd=a.hd?.href||a.sd?.href,th=a.sd?.href||a.thumb?.href||hd;if(!hd)return null;
  return {source:'panoramax',sourceId:String(f.id),lat,lon,heading:p['view:azimuth']!=null?(((+p['view:azimuth'])%360)+360)%360:null,headingSource:'sensor',
    date:parseDate(p.datetime),url:(f.links||[]).find(l=>l.rel==='self')?.href||hd,fileUrl:hd,thumbUrl:th,license:p.license||'',
    author:p['geovisio:producer']||p['geovisio:author']||'onbekend',width:p['pers:interior_orientation']?.sensor_array_dimensions?.[0]||p.width||2048,
    height:p['pers:interior_orientation']?.sensor_array_dimensions?.[1]||p.height||1536,pano:p['pers:interior_orientation']?.field_of_view>=300||p.type==='equirectangular'};
}
export const panoramax={
  name:'panoramax',
  async search({lat,lon,radius=200,limit=200}){
    const b=bboxOf(lat,lon,Math.min(radius,250));let url=`https://api.panoramax.xyz/api/search?bbox=${b.w},${b.s},${b.e},${b.n}&limit=${Math.min(200,limit)}`;
    const out=[];for(let p=0;url&&p<10;p++){const d=await get(url);for(const f of d.features||[]){const r=parsePanoramax(f);if(r)out.push(r);}url=(d.links||[]).find(l=>l.rel==='next')?.href||null;}
    return out;
  }
};

/* ---------- PDOK luchtfoto (Beeldmateriaal Nederland, open data; nadir) ---------- */
export const pdokAerial={
  name:'pdok-aerial',
  /** Haalt een loodrechte luchtfoto-tegel (RD-bbox) op. Geeft {buffer,bboxRD,url}. */
  async tile(bboxRD,{size=1024,layer='Actueel_orthoHR'}={}){
    const url=`https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?service=WMS&version=1.3.0&request=GetMap&layers=${layer}&styles=&crs=EPSG:28992&bbox=${bboxRD.join(',')}&width=${size}&height=${size}&format=image/jpeg`;
    return {buffer:await get(url,{as:'buffer'}),bboxRD,url,layer};
  }
};

/* ---------- 3D Rotterdam (gemeente Rotterdam, open data; getextureerd 3D-model — geen foto's) ---------- */
export const rotterdam3d={
  name:'rotterdam3d',
  async probe(){const d=await get('https://www.3drotterdam.nl/datasource-data/a6aee273-9406-41c4-a504-de2a59f7d514/tileset.json',{cache:false,tries:2});
    return {ok:!!d.root,note:`3D Tiles-tileset (geometricError ${d.geometricError}); wordt als geometrie/textuurreferentie van de legacy-wereld gebruikt, niet als foto-bron`};}
};
export const SOURCE_MAP={commons,mapillary,kartaview,panoramax};
