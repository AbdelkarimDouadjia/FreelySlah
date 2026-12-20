import { useEffect, useRef, useState } from "react";
import { FiClock } from "react-icons/fi";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import { langInfo, N_, t } from "../../i18n";
import "./world-clock.css";

// These are clocks, not supported markets. Coordinates are rounded city centres.
const cities = [
  ["Africa/Algiers", N_("Algiers"), 36.75, 3.06],
  ["Europe/Paris", N_("Paris"), 48.86, 2.35],
  ["America/New_York", N_("New York"), 40.71, -74.01],
  ["Asia/Dubai", N_("Dubai"), 25.2, 55.27],
  ["Asia/Tokyo", N_("Tokyo"), 35.68, 139.69],
];
const radians = Math.PI / 180;
const point = (lat, lon) => {
  const scale = Math.cos(lat*radians);
  return [scale * Math.sin(lon*radians), Math.sin(lat*radians), scale * Math.cos(lon*radians)];
};
const points = cities.map(([, , lat, lon]) => point(lat,lon));
const lines = [
  ...Array.from({ length: 24 }, (_, i) =>
    Array.from({ length: 61 }, (_, j) => point(j*3-90, i*15))),
  ...Array.from({ length: 13 }, (_, i) =>
    Array.from({ length: 121 }, (_, j) => point((i-6)*12, j*3))),
];
const arc = (from, to) => Array.from({length:61},(_,i) => {
  const p = i/60;
  const v = from.map((c,j) => c*(1-p)+to[j]*p);
  const height = 1+.17*Math.sin(Math.PI*p);
  return v.map(c => c/Math.hypot(...v)*height);
});

function drawGlobe(canvas, view, instant) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const mid = canvas.width/2;
  const radius = mid*.83;
  const ax = Math.sin(view.yaw*radians), bx = Math.cos(view.yaw*radians);
  const ay = Math.sin(view.pitch*radians), by = Math.cos(view.pitch*radians);
  const project = ([x,y,z]) => {
    const n = z*bx + x*ax;
    const px = x*bx - z*ax;
    const py = y*by - n*ay;
    return [mid + px*radius, mid - py*radius, n*by + y*ay];
  };
  ctx.clearRect(0,0,canvas.width,canvas.height);
  // Light follows UTC as the visitor explores the day. The design is illustrative.
  const day = instant.getTime() / 86400000;
  const sun = point(-23.44*Math.cos((day - Date.UTC(2020,11,21)/86400000) * 2*Math.PI/365.2422),
    180 - (day % 1) * 360);
  const [sx,sy,sz] = project(sun);
  const light = ctx.createRadialGradient(sx,sy,0,sx,sy,radius * 1.7);
  light.addColorStop(0,"rgba(185,255,90," + (.085 + .07*sz) + ")");
  light.addColorStop(.58,"rgba(118,205,127,.025)");
  light.addColorStop(1,"rgba(2,18,14,.4)");
  ctx.beginPath();
  ctx.arc(mid,mid,radius,0,Math.PI*2);
  ctx.fillStyle = light;
  ctx.fill();
  ctx.lineWidth = mid/290;
  ctx.strokeStyle = "#b8d7bf66";
  ctx.beginPath();
  ctx.arc(mid,mid,radius,0,Math.PI*2);
  ctx.stroke();
  const path = vertices => {
    ctx.beginPath();
    let drawing = false;
    for (const v of vertices) {
      const [x,y,z] = project(v);
      if (z < 0) { drawing = false; continue; }
      if (!drawing) ctx.moveTo(x,y);
      else ctx.lineTo(x,y);
      drawing = true;
    }
    ctx.stroke();
  };
  lines.forEach(path);
  ctx.strokeStyle = "#c5fe78";
  ctx.lineWidth = mid/168;
  view.paths.forEach(path);
  for (const [i,v] of points.entries()) {
    const [x,y,z] = project(v);
    if (z < 0) continue;
    const active = i === view.selected;
    ctx.fillStyle = active ? "#ffae91" : "#c5fe78";
    ctx.beginPath();
    ctx.arc(x,y,mid*(active ? .039 : .022),0,Math.PI*2);
    ctx.fill();
    if (active) {
      ctx.strokeStyle = "#ffae91";
      ctx.beginPath();
      ctx.arc(x,y,mid*.075,0,Math.PI*2);
      ctx.stroke();
    }
  }
}

function timeAt(date, zone, weekday=false) {
  return new Intl.DateTimeFormat(langInfo().intl, {
    hour:"2-digit", minute:"2-digit", hourCycle:"h23", timeZone:zone,
    ...(weekday ? {weekday:"short"} : {}),
  }).format(date);
}

// A 24-hour dial gives each city a visual time marker. The hand moves as time changes.
function dial(instant, zone) {
  const local = new Intl.DateTimeFormat("en-GB", {timeZone:zone, hourCycle:"h23",hour:"2-digit",minute:"2-digit"});
  const [hour, minute] = local.format(instant).split(":").map(Number);
  const turn = hour * 15 + minute/4;
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="currentColor">
      <circle cx="14" cy="14" r="11.5" strokeWidth="1.25" />
      <path d="M4.6 14a9.4 9.4 0 0 0 18.8 0Z" fill="currentColor" opacity=".26" stroke="none" />
      <g transform={"rotate("+turn+" 14 14)"}>
        <path d="M14 14V7" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="14" cy="4.4" r="2" fill="currentColor" stroke="none" />
      </g>
      <circle cx="14" cy="14" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function WorldClock() {
  const [now, setNow] = useState(() => new Date());
  const [selected, setSelected] = useState(0);
  const [ahead, setAhead] = useState(0);
  const instant = new Date(now.getTime() + ahead * 60000);
  const relative = ahead ? new Intl.NumberFormat(langInfo().intl, {
    style:"unit", unit:"hour", unitDisplay:"short", signDisplay:"always",
  }).format(ahead/60) : t("Now");
  const scope = useRef(null);
  const globe = useRef(null);
  const view = useRef({instant, yaw:-32,pitch:14,selected:0,paths:[]});
  const previous = useRef(null);

  useEffect(() => {
    let timer;
    function tick() {
      const instant = new Date();
      setNow(instant);
      timer = setTimeout(tick,60050-instant.getTime()%60000);
    }
    tick();
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    view.current.instant = new Date(now.getTime() + ahead * 60000);
    if (globe.current) drawGlobe(globe.current,view.current,view.current.instant);
  }, [now,ahead]);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    const planet = view.current;
    const draw = () => {
      if (globe.current) drawGlobe(globe.current,planet,planet.instant);
      previous.current = { yaw:planet.yaw, pitch:planet.pitch };
    };
    if (previous.current) Object.assign(planet, previous.current);
    const [, , pitch, longitude] = cities[selected];
    planet.selected = selected;
    planet.paths = points.filter((_,i) => i !== selected).map(v => arc(points[selected],v));
    const yaw = planet.yaw + (((longitude - planet.yaw + 180) % 360 + 360) % 360 - 180);
    mm.add({ all:"all", motion:MOTION_OK }, context => {
      if (context.conditions.motion) {
        gsap.to(planet, {
          yaw, pitch, duration:1.16, ease:"power3.inOut", onUpdate:draw,
          overwrite:true,
        });
      } else {
        Object.assign(planet, {yaw,pitch});
        draw();
      }
    });
    return () => mm.revert();
  }, {scope,dependencies:[selected],revertOnUpdate:true});

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      gsap.fromTo(".time-art", {rotation:-38,scale:.82}, {rotation:16,scale:1.04,ease:"none",
        scrollTrigger:{trigger:scope.current,start:"top bottom",end:"bottom top",scrub:.36}});
    });
    return () => mm.revert();
  }, {scope});

  return (
    <section className="gl" id="global" ref={scope} aria-labelledby="gl-title">
      <div className="gl-copy">
        <h2 id="gl-title">{t("Find a time to meet.")}</h2>
        <p>{t("Compare the time in your team’s cities. Remote projects can cross borders. Local visits and test payments in DZD are available in Algeria.")}</p>
        <div className="gl-facts" role="group" aria-label={t("Compare local times")}>
          {cities.map(([zone,name],i) =>
            <button type="button" className="clock" key={zone} aria-pressed={i===selected} onClick={() => setSelected(i)}>
              {dial(instant,zone)}
              <span>{t(name)}</span>
              <time dir="auto" dateTime={instant.toISOString()}>{timeAt(instant,zone,true)}</time>
            </button>
          )}
        </div>
        <div className="gl-planner">
          <div className="gl-time-header">
            <label htmlFor="meeting-offset">{t("Compare times")}</label>
            <b dir="auto">{relative}</b>
            <button type="button" disabled={!ahead} onClick={() => setAhead(0)}>{t("Reset to now")}</button>
          </div>
          <input type="range" min="0" max="1440" step="30" id="meeting-offset" value={ahead}
            aria-valuetext={relative + " · " + t(cities[selected][1]) + " " + timeAt(instant,cities[selected][0],true)}
            onChange={event => setAhead(Number(event.target.value))} />
        </div>
      </div>
      <figure className="gl-art">
        <canvas aria-hidden="true" className="time-art" width="1000" height="1000" ref={globe} />
        <figcaption aria-live="polite">
          <span><FiClock aria-hidden="true" />{t(cities[selected][1])}</span>
          <time dir="auto" dateTime={instant.toISOString()}>{timeAt(instant,cities[selected][0])}</time>
          <small>{new Intl.DateTimeFormat(langInfo().intl, {timeZone:cities[selected][0], weekday:"short", day:"numeric", month:"short"}).format(instant)}</small>
        </figcaption>
      </figure>
    </section>
  );
}
